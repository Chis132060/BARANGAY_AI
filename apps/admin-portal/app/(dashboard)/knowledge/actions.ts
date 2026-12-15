"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkUserPermission } from "../administration/rbac-actions";

type Audience = "public" | "staff" | "admin";
type SourceType = "txt" | "md" | "manual" | "pdf" | "docx";
type Action = "canView" | "canCreate" | "canEdit" | "canApprove";
type DraftInput = { title: string; audience: Audience; sourceType: SourceType; text: string; revisionOf?: string };

async function authorize(action: Action) {
  const session = createClient();
  const { data: { user }, error } = await session.auth.getUser();
  if (error || !user || !(await checkUserPermission(user.id, "documents", action))) {
    throw new Error("Document management permission required.");
  }
  const admin = createAdminClient();
  const { data: account, error: accountError } = await admin.from("users")
    .select("role:roles(name)").eq("id", user.id).maybeSingle();
  const role = Array.isArray(account?.role) ? account?.role[0] : account?.role;
  const name = (role as { name?: string } | null)?.name;
  if (accountError || !name || !["Super Admin", "Barangay Captain", "Secretary", "Staff"].includes(name)) {
    throw new Error("Document management permission required.");
  }
  return { admin, session, user, canReadAdmin: ["Super Admin", "Barangay Captain"].includes(name) };
}

function validateId(id: string) {
  if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error("Invalid document ID.");
  }
}

async function readDoc(access: Awaited<ReturnType<typeof authorize>>, id: string) {
  validateId(id);
  const { data, error } = await access.admin.from("knowledge_docs")
    .select("id,title,source_type,audience,status,created_at").eq("id", id).maybeSingle();
  if (error || !data || (data.audience === "admin" && !access.canReadAdmin)) {
    throw new Error("Document not found or not permitted.");
  }
  return data;
}

export async function listKnowledgeDocuments() {
  const access = await authorize("canView");
  let query = access.admin.from("knowledge_docs")
    .select("id,title,source_type,audience,status,created_at")
    .order("created_at", { ascending: false });
  if (!access.canReadAdmin) query = query.in("audience", ["public", "staff"]);
  const { data, error } = await query;
  if (error) throw new Error("Knowledge documents could not be loaded.");
  return data ?? [];
}

export async function viewKnowledgeDocument(id: string) {
  const access = await authorize("canView");
  const doc = await readDoc(access, id);
  const chunks: Array<{ chunk_index: number; content: string }> = [];
  for (let offset = 0; ; offset += 200) {
    const { data, error } = await access.admin.from("knowledge_chunks")
      .select("chunk_index,content").eq("doc_id", id).order("chunk_index", { ascending: true })
      .range(offset, offset + 199);
    if (error) throw new Error("The indexed document text could not be loaded.");
    chunks.push(...(data ?? []));
    if (!data || data.length < 200) break;
    if (chunks.length > 2000) throw new Error("Document is too large for the in-app editor.");
  }
  // Original files are not stored by the legacy uploader. Reconstruct indexed
  // text, removing exact overlapping chunk boundaries where possible.
  let text = "";
  for (const chunk of chunks) {
    const next = chunk.content;
    if (!text) { text = next; continue; }
    let overlap = Math.min(220, text.length, next.length);
    while (overlap >= 16 && !text.endsWith(next.slice(0, overlap))) overlap--;
    text += overlap >= 16 ? next.slice(overlap) : "\n\n" + next;
  }
  return { ...doc, text, chunkCount: chunks.length };
}

export async function saveKnowledgeDraft(input: DraftInput) {
  const access = await authorize("canCreate");
  if (!input || typeof input.title !== "string" || typeof input.text !== "string" ||
      !["public", "staff", "admin"].includes(input.audience) ||
      !["txt", "md", "manual", "pdf", "docx"].includes(input.sourceType)) {
    throw new Error("Invalid document details.");
  }
  const title = input.title.trim();
  const text = input.text.trim();
  if (!title || title.length > 180 || !text || text.length > 150000) {
    throw new Error("Provide a title (up to 180 characters) and readable text (up to 150,000 characters).");
  }
  if (input.audience === "admin" && !access.canReadAdmin) throw new Error("Admin-only audience requires elevated permissions.");
  if (input.revisionOf) {
    await authorize("canEdit");
    await readDoc(access, input.revisionOf);
  }
  const base = (process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/+$/, "");
  if (!base || (process.env.NODE_ENV === "production" && !base.startsWith("https://"))) {
    throw new Error("Knowledge indexing service is not configured.");
  }
  const { data: { session } } = await access.session.auth.getSession();
  if (!session?.access_token) throw new Error("Sign in again to upload a document.");
  const { data: doc, error } = await access.admin.from("knowledge_docs").insert({
    title, source_type: input.sourceType, audience: input.audience, status: "draft",
    uploaded_by: access.user.id,
  }).select("id").single();
  if (error || !doc) throw new Error("Could not create the draft document.");
  try {
    const response = await fetch(base + "/api/v1/ingest", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
      body: JSON.stringify({ doc_id: doc.id, text, metadata: {
        title, source_type: input.sourceType, audience: input.audience,
        ...(input.revisionOf ? { revision_of: input.revisionOf } : {}),
      } }),
      signal: AbortSignal.timeout(45000),
      cache: "no-store",
    });
    if (!response.ok) throw new Error("Indexing service rejected the request.");
    const result = await response.json();
    if (!Number.isInteger(result.chunks_created) || result.chunks_created < 1) {
      throw new Error("No indexed text was returned.");
    }
    return { id: doc.id, chunksCreated: result.chunks_created as number };
  } catch (error) {
    // Keep the new draft private. Never overwrite or archive the previous
    // published revision on a failed ingestion. Do not claim embeddings exist.
    console.error("Knowledge draft indexing failed", { docId: doc.id, error });
    throw new Error("Indexing failed. The new document remains a private draft; the previous version is unchanged.");
  }
}

export async function setKnowledgeDocumentStatus(id: string, status: "active" | "archived", reviewed: boolean) {
  const access = await authorize("canApprove");
  const doc = await readDoc(access, id);
  if (status !== "active" && status !== "archived") throw new Error("Invalid document status.");
  if (status === "active" && reviewed !== true) throw new Error("Review the original document before activation.");
  if (status === "active") {
    const { count, error } = await access.admin.from("knowledge_chunks")
      .select("id", { count: "exact", head: true }).eq("doc_id", id);
    if (error || !count) throw new Error("This draft has no indexed text. Upload a corrected revision first.");
    // The database's reviewed chunk publication columns are required. Never
    // silently fall back to an unfiltered legacy retrieval implementation.
    const { error: publishError } = await access.admin.from("knowledge_chunks")
      .update({ publication_status: "approved", audience: doc.audience === "public" ? "public" : "staff" })
      .eq("doc_id", id);
    if (publishError) throw new Error("The knowledge publication schema is not ready. The document was not activated.");
  } else {
    // Hide the parent before updating its chunks; retrieval must also check
    // parent status. Archive is safe even if the legacy schema is present.
    const { error } = await access.admin.from("knowledge_docs").update({ status: "archived" }).eq("id", id);
    if (error) throw new Error("Could not archive document.");
    const { error: chunkError } = await access.admin.from("knowledge_chunks")
      .update({ publication_status: "archived" }).eq("doc_id", id);
    if (chunkError) console.warn("Archived parent; chunk publication update unavailable.");
    return;
  }
  const { error } = await access.admin.from("knowledge_docs").update({ status }).eq("id", id);
  if (error) throw new Error("Could not activate document.");
}
