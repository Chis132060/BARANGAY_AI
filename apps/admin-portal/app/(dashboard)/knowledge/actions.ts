"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkUserPermission } from "../administration/rbac-actions";
import { checkOriginalName, inspectOriginalFile, isOriginalType, originalMime } from "@/lib/knowledge-original-file.mjs";

type Audience = "public" | "staff" | "admin";
type SourceType = "txt" | "md" | "manual" | "pdf" | "docx" | "html";
type Action = "canView" | "canCreate" | "canEdit" | "canApprove";
type DraftInput = { title: string; audience: Audience; sourceType: SourceType; text: string; description?: string; sourceReference?: string; category?: string; revisionOf?: string; autoPublishReviewed?: boolean };

async function authorizeActor(action: Action) {
  const session = createClient();
  const { data: { user }, error } = await session.auth.getUser();
  if (error || !user) {
    console.warn("Knowledge authorization denied", {stage:"session",code:error?.code ?? "no-user"});
    throw new Error("Document management permission required.");
  }
  if (!(await checkUserPermission(user.id, "documents", action))) {
    console.warn("Knowledge authorization denied", {stage:"module-permission"});
    throw new Error("Document management permission required.");
  }
  // The verified actor may read their own identity. Do not rely on the
  // service credential to establish the caller's role.
  const { data: account, error: accountError } = await session.from("users")
    .select("role:roles(name)").eq("id", user.id).maybeSingle();
  const role = Array.isArray(account?.role) ? account?.role[0] : account?.role;
  const name = (role as { name?: string } | null)?.name;
  if (accountError || !name || !["Super Admin", "Barangay Captain", "Secretary", "Staff"].includes(name)) {
    console.warn("Knowledge authorization denied", {stage:"database-role",code:accountError?.code ?? "not-authorized"});
    throw new Error("Document management permission required.");
  }
  return {session, user, canReadAdmin: ["Super Admin", "Barangay Captain"].includes(name)};
}
async function authorize(action: Action) {
  const actor = await authorizeActor(action);
  return {...actor, admin: createAdminClient()};
}

function validateId(id: string) {
  if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error("Invalid document ID.");
  }
}

const LEGACY_PUBLIC_IDS = new Set(["03673466-832c-432d-85d5-e0a17b7cc627","078ada85-2dce-49ff-8a05-f8491d04e9be","0cefd7dd-6e0e-48da-bba1-3f25c51e137b","0fb6aa02-44db-4eb0-9bdd-b7e0df8db9a8","26ed3e47-d75e-4786-bed5-417bd432a43d","2abcc93a-634c-551c-b37a-b7a6c4ea2e03","2b5c702e-57ad-4893-a054-4233fe2c2c52","3aed956e-0641-454a-bf0f-1ff4b358681e","453bd742-d45d-499e-99ff-86e83ce1cc66","45c02b3e-02b3-491d-a80e-e5feafb483ac","4a6ee5de-39f2-45c2-ae74-e4ca5e02058f","4f3830e1-80ff-412b-8a3c-a21992d0c29a","7382f247-ab45-5089-9d4f-2ae6ab2aba1c","88277fa9-a8f1-4537-9d8b-c95d29365a72","ca1c668c-67b4-4364-b2ca-ac5d0b26ff11","d1c4ab22-8bb9-4d91-8037-af8559ccdbbd","dd59950f-5128-4e0b-b794-d29c4c357fc4"]);
// Read-only recovery for 14 verified catalog references imported on 2026-12-16.
const IMPORTED_CATALOG_ACTIVE: Record<string,string> = {"dfb80b49-8ab8-4f66-9548-af6356409464":"814e49a63eed73691a30344e10c48efb708a838aabfb09d67cae41d4854f6682","b3b221d9-cad5-42d5-8ad7-adcc428f2081":"c82f6e4ad3d1f4daf8eed515bb7ac9025229393f8e9e9e63b4404f6130a84c65","fedc9482-6a36-4826-a443-0a2e7b49a0bf":"a789b4f2e9912689cdc8d48beeaca2957a4494e63f442ea8124adab44036ed13","7ac1053d-8e22-4372-8688-ccd7196812ef":"e4b0130cc08f48def041d60d63cf15bfc65dce6c98a6f47af8d2bc8df7ce208c","5394d13a-b998-4ce3-8d7a-4178b2e78f45":"3d2d554fb797d0eefeb9db04be1528b645a7ba3475324cd40d790dcf9c95a143","3c7b62b3-175f-45af-8d6f-958e26e55a4d":"1ecf27948f3cd0f531a1d6695f9aa0823719fd7bc859b3471482c024ecceb199","8a4847f2-810d-40b8-bf59-d47473e97295":"0b1643f9074cbec83965dbd64e66cf2285d24d948bcfa2cf2d83ad5d8981ee95","b15fd74a-4b15-47e2-93e6-6cb2593b38dd":"a479d84d93c11d0918ce97975ae0f2820ddce19ca4b6173a588c479c2e8b6be5","fc959bfd-4aeb-4165-83b6-7180cd3fa4bb":"48080f463145fe092c233c6cb3544ebf5f2ddb866c9b3cafb62e0a07a14a008c","213f9d4d-59b3-4aca-88e1-a4d62ed202df":"9f2146cfcf6f940f0af78fa02a9c05053fafd36b8d7ee084084446130d7f513c","337e9f6d-5039-4b89-a491-6cd2c692b765":"9a1747acac2e643216033581f7c689f12267a6e856750baac8a3e395e80cc6a4","a5bb7d0f-7ba1-446d-938e-914c1e5d5518":"bf9c2b71b714a6885c8e5713f5916c06ea008b9282b3ceab87fb4d9fe444fcc2","235366fc-b281-4750-984f-2ee8d722cafe":"40fa0a1227be4a3c2cb0cc2442cf2d731b3f3a275b5d62a4528594dd7b5210db","e13afe38-953e-4fc6-9cdf-8357d93c06bb":"a12b8083da5c64b07b5dfd50c4369bd50fdad6587e6aef72717a044e2a61799a"};
const LEGACY_FIELDS = "id,title,source_type,audience,status,created_at";
const MODERN_FIELDS = "id,title,source_type,audience,status,created_at,description,source_reference,revision_of,extracted_text";
type LegacyKnowledgeRow = {id:string;title:string;source_type:string;audience:Audience;status:string;created_at:string};
type KnowledgeRow = LegacyKnowledgeRow & {description:string|null;source_reference:string|null;revision_of:string|null;extracted_text:string|null;category?:string|null;file_url?:string|null};
type OriginalFileInfo = {filename:string;mime_type:string;size_bytes:number};
type IndexStatusRow = {doc_id:string;total_chunks:number;indexed_chunks:number;pending_jobs:number;failed_jobs:number;approved_chunks:number};
type ProcessingJobRow = {doc_id:string;state:string;error_code:string|null};

function resolveSourceReference(sourceRef: string | null | undefined, fileUrl?: string | null): string | null {
  if (typeof sourceRef === "string" && sourceRef.trim()) return sourceRef.trim();
  if (typeof fileUrl === "string" && /^https?:\/\//i.test(fileUrl.trim())) return fileUrl.trim();
  return null;
}

function buildDocumentSummary(description: string | null | undefined, text: string | null | undefined): {
  summary: string;
  summary_source: "stored_summary" | "extracted_summary" | "chunk_summary" | "none";
} {
  const stored = typeof description === "string" ? description.trim() : "";
  if (stored) return { summary: stored, summary_source: "stored_summary" };
  const raw = typeof text === "string" ? text.trim() : "";
  if (!raw) return { summary: "", summary_source: "none" };
  if (raw.length <= 1600) return { summary: raw, summary_source: "chunk_summary" };
  const cutoff = raw.slice(0, 1600);
  const para = cutoff.lastIndexOf("\n\n");
  const sentence = cutoff.lastIndexOf(". ");
  const cut = para > 900 ? para : sentence > 900 ? sentence + 1 : 1600;
  return { summary: cutoff.slice(0, cut).trim() + "…", summary_source: "extracted_summary" };
}
function missingKnowledgeSchema(error: {code?: string; message?: string} | null) {
  return !!error && ["42703", "PGRST204"].includes(error.code || "") &&
    /description|source_reference|revision_of|extracted_text/.test(error.message || "");
}
function missingIndexRpc(error: {code?: string; message?: string} | null) {
  return !!error && ["42883", "PGRST202"].includes(error.code || "") &&
    (error.message || "").includes("knowledge_index_status");
}
async function requireKnowledgeMigration(access: Awaited<ReturnType<typeof authorize>>) {
  const { error } = await access.admin.from("knowledge_docs").select("id,description,source_reference,revision_of,extracted_text").limit(0);
  if (error) throw new Error("Knowledge schema is not ready for changes.");
  const result = await access.admin.rpc("knowledge_index_status", {p_doc_ids: []});
  if (result.error) throw new Error("Knowledge indexing is not ready for changes.");
}
async function readDoc(access: Awaited<ReturnType<typeof authorize>>, id: string, allowLegacy = false) {
  validateId(id);
  const result = await access.admin.from("knowledge_docs")
    .select(MODERN_FIELDS).eq("id", id).maybeSingle();
  let data = result.data as unknown as KnowledgeRow | null;
  let error = result.error;
  if (allowLegacy && missingKnowledgeSchema(error)) {
    const legacy = await access.admin.from("knowledge_docs").select(LEGACY_FIELDS).eq("id", id).maybeSingle();
    error = legacy.error;
    data = legacy.data ? {...(legacy.data as LegacyKnowledgeRow), description:null, source_reference:null, revision_of:null, extracted_text:null} : null;
  }
  if (error || !data || !["public", "staff", "admin"].includes(data.audience) || (data.audience === "admin" && !access.canReadAdmin)) {
    throw new Error("Document not found or not permitted.");
  }
  return data;
}

export async function listKnowledgeDocuments() {
  const actor = await authorizeActor("canView");
  // Legacy metadata is already covered by staff-only RLS. Select this route
  // only for the specific missing-column error, not a failed permission check.
  const schemaProbe = await actor.session.from("knowledge_docs").select("id,description,source_reference,revision_of,extracted_text").limit(0);
  if (missingKnowledgeSchema(schemaProbe.error)) {
    let query = actor.session.from("knowledge_docs").select(LEGACY_FIELDS).order("created_at", {ascending:false});
    if (!actor.canReadAdmin) query = query.in("audience", ["public","staff"]);
    const legacy = await query;
    if (legacy.error) throw new Error("Knowledge documents could not be loaded.");
    const documents = ((legacy.data ?? []) as unknown as LegacyKnowledgeRow[])
      .filter(doc => ["public","staff","admin"].includes(doc.audience) && (doc.audience !== "admin" || actor.canReadAdmin))
      .map(doc => ({...doc,description:null,source_reference:null,revision_of:null,summary:"",summary_source:"none" as const,original_available:false,original_file:null,index:null,processing:null}));
    return {migrationReady:false,documents};
  }
  const access = {...actor,admin:createAdminClient()};
  const readList = (fields: string) => {
    let query = access.admin.from("knowledge_docs").select(fields).order("created_at", { ascending: false });
    if (!access.canReadAdmin) query = query.in("audience", ["public", "staff"]);
    return query;
  };
  let modern = await readList(LEGACY_FIELDS + ",description,source_reference,revision_of,category,file_url");
  if (modern.error && ["42703","PGRST204"].includes(modern.error.code)) {
    modern = await readList(LEGACY_FIELDS + ",description,source_reference,revision_of,file_url");
  }
  if (modern.error && ["42703","PGRST204"].includes(modern.error.code)) {
    modern = await readList(LEGACY_FIELDS + ",description,source_reference,revision_of");
  }
  let docs = ((modern.data ?? []) as unknown as Omit<KnowledgeRow,"extracted_text">[]).map(doc => ({...doc,extracted_text:null}));
  let migrationReady = true;
  if (modern.error) {
    if (!missingKnowledgeSchema(modern.error)) throw new Error("Knowledge documents could not be loaded.");
    const legacy = await readList(LEGACY_FIELDS);
    if (legacy.error) throw new Error("Knowledge documents could not be loaded.");
    docs = ((legacy.data ?? []) as unknown as LegacyKnowledgeRow[]).map(doc => ({...doc,description:null,source_reference:null,revision_of:null,extracted_text:null}));
    migrationReady = false;
  }
  // Never infer publication or index readiness from legacy active status.
  docs = docs.filter(doc => ["public", "staff", "admin"].includes(doc.audience) && (doc.audience !== "admin" || access.canReadAdmin));
  const states: IndexStatusRow[] = [];
  const jobs: ProcessingJobRow[] = [];
  const originals = new Map<string, OriginalFileInfo>();
  const chunkSummaries = new Map<string, string>();
  if (migrationReady && docs.length > 0) {
    const docIdBatches: string[][] = [];
    for (let i = 0; i < docs.length; i += 50) docIdBatches.push(docs.slice(i, i + 50).map(d => d.id));
    const missingDescIds = docs.filter(d => !d.description || !d.description.trim()).map(d => d.id);
    const missingDescBatches: string[][] = [];
    for (let i = 0; i < missingDescIds.length; i += 50) missingDescBatches.push(missingDescIds.slice(i, i + 50));

    // Fetch index status, processing jobs, original file availability, and lightweight
    // first-chunk summary previews concurrently so opening View is instant without blocking.
    const [indexResults, jobResults, originalResults, summaryResults] = await Promise.all([
      Promise.all(docIdBatches.map(ids => access.admin.rpc("knowledge_index_status", { p_doc_ids: ids }))),
      Promise.all(docIdBatches.map(ids => access.admin.from("knowledge_processing_jobs").select("doc_id,state,error_code").in("doc_id", ids))),
      Promise.all(docIdBatches.map(ids => access.admin.from("knowledge_original_files").select("doc_id,original_filename,mime_type,size_bytes").in("doc_id", ids))),
      Promise.all(missingDescBatches.map(ids => access.admin.from("knowledge_chunks").select("doc_id,chunk_index,content").eq("chunk_index", 0).in("doc_id", ids))),
    ]);

    for (const { data: status, error: statusError } of indexResults) {
      if (statusError) {
        if (!missingIndexRpc(statusError)) throw new Error("Index status unavailable.");
        migrationReady = false;
        break;
      }
      states.push(...((status ?? []) as IndexStatusRow[]));
    }
    for (const { data, error } of jobResults) {
      if (error) {
        if (["42P01", "PGRST205"].includes(error.code)) break;
        throw new Error("Processing status unavailable.");
      }
      jobs.push(...((data ?? []) as ProcessingJobRow[]));
    }
    for (const { data, error } of originalResults) {
      if (error) {
        if (["42P01", "PGRST205"].includes(error.code)) break;
        throw new Error("Original file status unavailable.");
      }
      for (const row of (data ?? []) as Array<{doc_id:string;original_filename:string;mime_type:string;size_bytes:number}>) {
        originals.set(row.doc_id, {
          filename: row.original_filename || "original",
          mime_type: row.mime_type || "application/octet-stream",
          size_bytes: Number(row.size_bytes) || 0,
        });
      }
    }
    for (const { data, error } of summaryResults) {
      if (error) continue;
      for (const row of (data ?? []) as Array<{doc_id:string;chunk_index:number;content:string}>) {
        if (row.doc_id && typeof row.content === "string" && !chunkSummaries.has(String(row.doc_id))) {
          chunkSummaries.set(String(row.doc_id), row.content);
        }
      }
    }
  } else if (migrationReady) {
    const { error: statusError } = await access.admin.rpc("knowledge_index_status", { p_doc_ids: [] });
    if (statusError) {
      if (!missingIndexRpc(statusError)) throw new Error("Index status unavailable.");
      migrationReady = false;
    }
  }
  const stateMap = new Map(states.map(s => [s.doc_id, s]));
  const jobMap = new Map(jobs.map(j => [j.doc_id, j]));
  // Do not return extracted_text, reviewer identity or internal job leases.
  return {
    migrationReady,
    documents: docs.map(({ extracted_text: _text, file_url, ...doc }) => {
      const originalFile = originals.get(doc.id) ?? null;
      const resolvedSource = resolveSourceReference(doc.source_reference, file_url);
      const { summary, summary_source } = buildDocumentSummary(doc.description, chunkSummaries.get(doc.id));
      return {
        ...doc,
        source_reference: resolvedSource,
        summary,
        summary_source,
        original_available: Boolean(originalFile),
        original_file: originalFile,
        index: migrationReady ? stateMap.get(doc.id) ?? null : null,
        processing: jobMap.get(doc.id) ?? null,
      };
    }),
  };
}

export async function viewKnowledgeDocument(id: string) {
  validateId(id);
  const actor = await authorizeActor("canView");
  const probe = await actor.session.from("knowledge_docs").select("id,description,source_reference,revision_of,extracted_text").limit(0);
  let doc: KnowledgeRow;
  let access: Awaited<ReturnType<typeof authorize>>;
  if (missingKnowledgeSchema(probe.error)) {
    const legacy = await actor.session.from("knowledge_docs").select(LEGACY_FIELDS + ",file_url").eq("id",id).maybeSingle();
    const row = legacy.data as unknown as (LegacyKnowledgeRow & {file_url?:string|null}) | null;
    if (legacy.error || !row || !["public","staff","admin"].includes(row.audience) || (row.audience === "admin" && !actor.canReadAdmin)) {
      console.warn("Knowledge view denied", {stage:"legacy-metadata",code:legacy.error?.code?.match(/^[A-Z0-9_]{1,20}$/)?.[0] ?? "not-found"});
      throw new Error("Document not found or not permitted.");
    }
    doc = {...row,description:null,source_reference:null,revision_of:null,extracted_text:null};
    // Staff authorization has already succeeded. Read only an active public
    // document whose current catalog reference exactly matches its imported hash.
    if (Object.hasOwn(IMPORTED_CATALOG_ACTIVE,id)) {
      if (doc.audience !== "public" || doc.status !== "active" || !row.file_url) throw new Error("Document not found or not permitted.");
      const {data:source,error} = await actor.session.from("verified_legal_sources")
        .select("title,summary,source_url,status,verified_at").eq("title",doc.title)
        .eq("source_url",row.file_url).eq("status","Published").not("verified_at","is",null).maybeSingle();
      if (error || !source || source.title !== doc.title || source.source_url !== row.file_url ||
          source.status !== "Published" || !source.verified_at || typeof source.summary !== "string") throw new Error("The indexed document text could not be loaded.");
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(source.summary))),b=>b.toString(16).padStart(2,"0")).join("");
      if (hash !== IMPORTED_CATALOG_ACTIVE[id]) throw new Error("The indexed document text could not be loaded.");
      return assembleKnowledgeDocument({...doc,source_reference:source.source_url},[{chunk_index:0,content:source.summary}]);
    }
    // Bounded compatibility only for frozen public references. The reader
    // independently verifies the authenticated user and the current document.
    if (doc.audience === "public" && doc.status === "active" && LEGACY_PUBLIC_IDS.has(id)) {
      const {data:{session}} = await actor.session.auth.getSession();
      const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
      const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (!session?.access_token || !base || !anon) throw new Error("Document management permission required.");
      const response = await fetch(base + "/functions/v1/knowledge-legacy-reader", {
        method:"POST", headers:{"Content-Type":"application/json",apikey:anon,Authorization:"Bearer "+session.access_token},
        body:JSON.stringify({id}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(30000),
      });
      if (!response.ok) throw new Error("The indexed document text could not be loaded.");
      const payload = await response.json();
      const recovered = payload?.chunks;
      if (!Array.isArray(recovered) || recovered.length < 1 || recovered.length > 5 ||
          recovered.some(c=>!Number.isInteger(c?.chunk_index)||typeof c?.content!=="string")) throw new Error("The indexed document text could not be loaded.");
      return assembleKnowledgeDocument(doc,recovered);
    }
    access = {...actor,admin:createAdminClient()};
    const chunks: Array<{ chunk_index: number; content: string }> = [];
    for (let offset = 0; ; offset += 200) {
      const { data, error } = await access.admin.from("knowledge_chunks")
        .select("chunk_index,content").eq("doc_id", id).order("chunk_index", { ascending: true })
        .range(offset, offset + 199);
      if (error) {
        console.warn("Knowledge view failed", {stage:"stored-text",code:error.code?.match(/^[A-Z0-9_]{1,20}$/)?.[0] ?? "unknown"});
        throw new Error("The indexed document text could not be loaded.");
      }
      chunks.push(...(data ?? []));
      if (!data || data.length < 200) break;
      if (chunks.length > 2000) throw new Error("Document is too large for the in-app editor.");
    }
    return assembleKnowledgeDocument(doc, chunks, { originalFile: null, index: null, processing: null });
  } else {
    access = {...actor,admin:createAdminClient()};
    // Fetch document metadata, original file availability, index status, processing state,
    // and bounded preview chunks concurrently instead of sequentially.
    const [docResult, originalResult, indexResult, processingResult, chunkResult] = await Promise.all([
      (async () => {
        let res = await access.admin.from("knowledge_docs").select(MODERN_FIELDS + ",category,file_url").eq("id", id).maybeSingle();
        if (res.error && ["42703", "PGRST204"].includes(res.error.code)) {
          res = await access.admin.from("knowledge_docs").select(MODERN_FIELDS + ",file_url").eq("id", id).maybeSingle();
        }
        if (res.error && ["42703", "PGRST204"].includes(res.error.code)) {
          res = await access.admin.from("knowledge_docs").select(MODERN_FIELDS).eq("id", id).maybeSingle();
        }
        return res;
      })(),
      access.admin.from("knowledge_original_files").select("doc_id,original_filename,mime_type,size_bytes").eq("doc_id", id).maybeSingle(),
      access.admin.rpc("knowledge_index_status", { p_doc_ids: [id] }),
      access.admin.from("knowledge_processing_jobs").select("doc_id,state,error_code").eq("doc_id", id).maybeSingle(),
      access.admin.from("knowledge_chunks").select("chunk_index,content").eq("doc_id", id).order("chunk_index", { ascending: true }).range(0, 19),
    ]);
    const row = docResult.data as unknown as KnowledgeRow | null;
    if (docResult.error || !row || !["public", "staff", "admin"].includes(row.audience) || (row.audience === "admin" && !access.canReadAdmin)) {
      throw new Error("Document not found or not permitted.");
    }
    doc = { ...row, source_reference: resolveSourceReference(row.source_reference, row.file_url) };
    const originalFile: OriginalFileInfo | null = !originalResult.error && originalResult.data
      ? {
          filename: (originalResult.data as {original_filename?:string}).original_filename || "original",
          mime_type: (originalResult.data as {mime_type?:string}).mime_type || "application/octet-stream",
          size_bytes: Number((originalResult.data as {size_bytes?:number}).size_bytes) || 0,
        }
      : null;
    const indexRow: IndexStatusRow | null = !indexResult.error && Array.isArray(indexResult.data) && indexResult.data[0]
      ? (indexResult.data[0] as IndexStatusRow)
      : null;
    const processingRow: ProcessingJobRow | null = !processingResult.error && processingResult.data
      ? (processingResult.data as ProcessingJobRow)
      : null;
    if (chunkResult.error && !doc.extracted_text) {
      console.warn("Knowledge view failed", {stage:"stored-text",code:chunkResult.error.code?.match(/^[A-Z0-9_]{1,20}$/)?.[0] ?? "unknown"});
      throw new Error("The indexed document text could not be loaded.");
    }
    const chunks = (chunkResult.data ?? []) as Array<{ chunk_index: number; content: string }>;
    return assembleKnowledgeDocument(doc, chunks, { originalFile, index: indexRow, processing: processingRow });
  }
}

function assembleKnowledgeDocument(
  doc: KnowledgeRow,
  chunks: Array<{chunk_index:number;content:string}>,
  meta?: { originalFile: OriginalFileInfo | null; index: IndexStatusRow | null; processing: ProcessingJobRow | null }
) {
  // Original files are not stored by the legacy uploader. Reconstruct indexed
  // text only when extracted_text is absent, removing exact overlapping boundaries.
  let text = typeof doc.extracted_text === "string" && doc.extracted_text.trim() ? doc.extracted_text : "";
  const reconstructed = !(typeof doc.extracted_text === "string" && doc.extracted_text.trim());
  if (reconstructed) {
    for (const chunk of chunks) {
      const next = chunk.content;
      if (!text) { text = next; continue; }
      let overlap = Math.min(220, text.length, next.length);
      while (overlap >= 16 && !text.endsWith(next.slice(0, overlap))) overlap--;
      text += overlap >= 16 ? next.slice(overlap) : "\n\n" + next;
    }
  }
  const { summary, summary_source } = buildDocumentSummary(doc.description, text);
  const originalFile = meta?.originalFile ?? null;
  return {
    ...doc,
    source_reference: resolveSourceReference(doc.source_reference, doc.file_url),
    text,
    summary,
    summary_source,
    reconstructed,
    chunkCount: meta?.index?.total_chunks ?? chunks.length,
    original_available: Boolean(originalFile),
    original_file: originalFile,
    index: meta?.index ?? null,
    processing: meta?.processing ?? null,
  };
}

export async function openKnowledgeDocument(id: string) {
  try {
    return {ok:true as const, document:await viewKnowledgeDocument(id)};
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const safe = ["Invalid document ID.","Document management permission required.","Document not found or not permitted.","The indexed document text could not be loaded.","Document is too large for the in-app editor."].includes(message)
      ? message : "The server could not access stored knowledge. Contact the system administrator.";
    return {ok:false as const,error:safe};
  }
}

// A verified upload is a single action for an authorized approver. Exact matches
// to the published catalog do not require a second source review. A new source
// requires the approver's explicit public-release attestation during upload.
async function prepareUploadPublication(access: Awaited<ReturnType<typeof authorize>>, input: DraftInput, title: string, text: string, sourceReference: string) {
  if (input.audience !== "public" || input.revisionOf || !sourceReference) return null;
  if (!(await checkUserPermission(access.user.id, "documents", "canApprove"))) return null;
  const {data: matches,error} = await access.admin.from("verified_legal_sources")
    .select("id,title,summary,source_url,status,verified_at").eq("title",title)
    .eq("source_url",sourceReference).eq("status","Published").not("verified_at","is",null).limit(2);
  const norm = (v:string) => v.trim().replace(/\s+/g," ");
  const source = !error && matches?.length===1 && typeof matches[0].summary==="string" &&
    norm(matches[0].summary)===norm(text) && /^https:\/\/[^/:?#]+\.gov\.ph(?:\/|$)/i.test(sourceReference) ? matches[0] : null;
  if (!source && input.autoPublishReviewed !== true) return null;
  return { mode: source ? "catalog_match" : "authorized_upload_review", reviewer:access.user.id, source:sourceReference, ...(source ? {sourceId:source.id}: {}) };
}

// Persist the request on server-managed, immutable draft chunks. Re-indexing
// cannot approve a document unless every stored chunk has the same request.
async function rememberUploadPublication(access: Awaited<ReturnType<typeof authorize>>, id:string, approval:{mode:string;reviewer:string;source:string;sourceId?:string}) {
  const doc=await readDoc(access,id);
  if(doc.status!=="draft" || doc.audience!=="public" || doc.revision_of || doc.source_reference!==approval.source) return false;
  const {data:chunks,error}=await access.admin.from("knowledge_chunks").select("id,metadata,publication_status,content").eq("doc_id",id);
  if(error || !chunks?.length || chunks.some(c=>c.publication_status!=="draft")) return false;
  // The catalog RPCs re-check exact linked summaries at read time, including
  // source revocation. Do not link a partial chunk to a whole summary.
  if(approval.mode==="catalog_match" && (!approval.sourceId || chunks.length!==1 ||
    !doc.extracted_text || chunks[0].content.trim().replace(/\s+/g," ")!==doc.extracted_text.trim().replace(/\s+/g," "))) return false;
  for(const chunk of chunks) {
    const {error:updateError}=await access.admin.from("knowledge_chunks").update({
      metadata:{...(chunk.metadata??{}),title:doc.title,source_url:approval.source,auto_publish_review:approval,...(approval.mode==="catalog_match"?{verified_legal_source_id:approval.sourceId}:{})}
    }).eq("id",chunk.id).eq("doc_id",id).eq("publication_status","draft");
    if(updateError) return false;
  }
  return true;
}
async function tryReviewedUploadPublication(access: Awaited<ReturnType<typeof authorize>>, id:string):Promise<"active"|"pending_index"|"review_required"> {
  const doc=await readDoc(access,id);
  if(doc.status==="active") return "active";
  if(doc.status!=="draft" || doc.audience!=="public" || doc.revision_of || !doc.source_reference ||
    !(await checkUserPermission(access.user.id,"documents","canApprove"))) return "review_required";
  const {data:chunks,error}=await access.admin.from("knowledge_chunks").select("metadata,publication_status").eq("doc_id",id);
  if(error || !chunks?.length) return "review_required";
  const approval=chunks[0].metadata?.auto_publish_review;
  if(!approval || !["catalog_match","authorized_upload_review"].includes(approval.mode) ||
     typeof approval.reviewer!=="string" || approval.source!==doc.source_reference ||
     chunks.some(c=>c.publication_status!=="draft" || JSON.stringify(c.metadata?.auto_publish_review)!==JSON.stringify(approval))) return "review_required";
  // Check that the original reviewing actor still has approval permission.
  if(!(await checkUserPermission(approval.reviewer,"documents","canApprove"))) return "review_required";
  if(approval.mode==="catalog_match") {
    const {data:rows,error:sourceError}=await access.admin.from("verified_legal_sources")
      .select("id,summary").eq("title",doc.title).eq("source_url",doc.source_reference).eq("status","Published").not("verified_at","is",null).limit(2);
    const norm=(s:string)=>s.trim().replace(/\s+/g," ");
    if(sourceError || rows?.length!==1 || rows[0].id!==approval.sourceId || typeof rows[0].summary!=="string" || !doc.extracted_text || norm(rows[0].summary)!==norm(doc.extracted_text)) return "review_required";
  }
  // The DB transaction verifies actual compatible embeddings and keyword
  // indexing. Never fake indexing or skip the existing publication gate.
  const {error:publishError}=await access.admin.rpc("set_knowledge_publication",{p_doc_id:id,p_status:"active"});
  if(!publishError) return "active";
  return publishError.message.includes("Indexing is incomplete")?"pending_index":"review_required";
}

export async function createOriginalFileUpload(input: DraftInput, filename:string) {
  const access = await authorize("canCreate");
  await requireKnowledgeMigration(access);
  if (!input || !isOriginalType(input.sourceType) || !["public","staff","admin"].includes(input.audience) ||
      typeof input.title !== "string" || !input.title.trim() || input.title.length > 180 ||
      typeof input.text !== "string" || input.text.length > 150000 ||
      input.audience === "admin" && !access.canReadAdmin) throw new Error("Invalid original file draft.");
  checkOriginalName(input.sourceType,filename);
  if(input.sourceType==="html" && !/^https:\/\/(?:[a-z0-9-]+\.)+gov\.ph(?:\/|$)/i.test(input.sourceReference?.trim()||"")) throw new Error("HTML originals require an official HTTPS government source URL.");
  if(input.revisionOf) { await authorize("canEdit"); await readDoc(access,input.revisionOf); }
  const VALID_CATEGORIES = new Set(["local","family","welfare","rights","health","environment","business","legal","governance","other"]);
  const category = typeof input.category === "string" && VALID_CATEGORIES.has(input.category) ? input.category : null;
  let docInsert = await access.admin.from("knowledge_docs").insert({
    title:input.title.trim(),source_type:input.sourceType,audience:input.audience,status:"draft",original_required:true,
    uploaded_by:access.user.id,description:input.description?.trim().slice(0,2000)||null,
    source_reference:input.sourceReference?.trim().slice(0,1000)||null,revision_of:input.revisionOf||null,
    ...(category ? { category } : {}),
  }).select("id").single();
  if (docInsert.error && ["42703", "PGRST204"].includes(docInsert.error.code || "") && category) {
    docInsert = await access.admin.from("knowledge_docs").insert({
      title:input.title.trim(),source_type:input.sourceType,audience:input.audience,status:"draft",original_required:true,
      uploaded_by:access.user.id,description:input.description?.trim().slice(0,2000)||null,
      source_reference:input.sourceReference?.trim().slice(0,1000)||null,revision_of:input.revisionOf||null,
    }).select("id").single();
  }
  const {data:doc,error} = docInsert;
  if(error || !doc) throw new Error("Could not create document draft.");
  const {data,error:storageError}=await access.admin.storage.from("knowledge-originals").createSignedUploadUrl(doc.id+"/original."+input.sourceType,{upsert:false});
  if(storageError || !data) throw new Error("Original file storage is unavailable. Draft remains unpublished.");
  return {id:doc.id,path:data.path,token:data.token,mime:originalMime(input.sourceType)};
}

export async function resumeOriginalUpload(id:string,input:DraftInput,filename:string,expectedHash:string) {
  const access=await authorize("canCreate");
  const doc=await readDoc(access,id);
  if(!isOriginalType(doc.source_type) || doc.source_type!==input.sourceType || doc.title!==input.title.trim() ||
     doc.audience!==input.audience || doc.revision_of!==(input.revisionOf||null) ||
     doc.source_reference!==(input.sourceReference?.trim().slice(0,1000)||null) ||
     doc.description!==(input.description?.trim().slice(0,2000)||null)) throw new Error("Upload details changed.");
  checkOriginalName(doc.source_type,filename);
  if(!/^[0-9a-f]{64}$/.test(expectedHash)) throw new Error("Invalid upload checksum.");
  const owner=await access.admin.from("knowledge_docs").select("uploaded_by,original_required").eq("id",id).single();
  if(owner.error || !owner.data?.original_required || owner.data.uploaded_by!==access.user.id) throw new Error("Upload not permitted.");
  const file=await access.admin.storage.from("knowledge-originals").download(id+"/original."+doc.source_type);
  if(file.data){
    const actual=inspectOriginalFile(doc.source_type,new Uint8Array(await file.data.arrayBuffer()));
    if(actual.sha256!==expectedHash) throw new Error("Stored original differs from selected file.");
    if(doc.status==="active") return {state:"active" as const};
    if(doc.status!=="draft") throw new Error("Draft no longer available.");
    return {state:"stored" as const};
  }
  if(doc.status!=="draft") throw new Error("Draft no longer available.");
  const {data,error}=await access.admin.storage.from("knowledge-originals").createSignedUploadUrl(id+"/original."+doc.source_type,{upsert:false});
  if(error || !data) throw new Error("Unable to renew private upload.");
  return {state:"upload" as const,id,path:data.path,token:data.token,mime:originalMime(doc.source_type)};
}

export async function finalizeOriginalFileUpload(id:string,text:string,filename:string,autoPublishReviewed=false,expectedHash?:string) {
  const access=await authorize("canCreate");
  const doc=await readDoc(access,id);
  const {data:owner,error:ownerError}=await access.admin.from("knowledge_docs").select("uploaded_by").eq("id",id).single();
  if(ownerError || owner?.uploaded_by!==access.user.id || doc.status!=="draft" || !isOriginalType(doc.source_type))
    throw new Error("Original file draft not permitted.");
  checkOriginalName(doc.source_type,filename);
  if(typeof text!=="string" || text.length>150000) throw new Error("Invalid submitted text.");
  const {data:file,error}=await access.admin.storage.from("knowledge-originals").download(id+"/original."+doc.source_type);
  if(error || !file) throw new Error("Original file upload is missing.");
  const bytes=new Uint8Array(await file.arrayBuffer());
  const {sha256:digest,text:decoded}=inspectOriginalFile(doc.source_type,bytes);
  if(expectedHash!==undefined && expectedHash!==digest) throw new Error("Original file integrity mismatch.");
  if(decoded!==null && text.trim() && decoded.trim()!==text.trim()) throw new Error("Submitted text differs from the original file.");
  const base=(process.env.API_BASE_URL||process.env.NEXT_PUBLIC_API_BASE_URL||"").replace(/\/+$/,"");
  if(!base || (process.env.NODE_ENV==="production" && !base.startsWith("https://"))) throw new Error("Indexing service is not configured.");
  const {data:{session}}=await access.session.auth.getSession();
  if(!session?.access_token) throw new Error("Sign in again.");
  const response=await fetch(base+"/api/v1/ingest/original/queue",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},
    body:JSON.stringify({doc_id:id,original_sha256:digest,reviewed:autoPublishReviewed===true,filename}),
    signal:AbortSignal.timeout(15000),cache:"no-store",redirect:"error"});
  if(!response.ok) throw new Error("Original stored, but processing could not be queued. Draft remains unpublished.");
  const result=await response.json();
  if(!["queued","processing","indexing","review_required","active","failed"].includes(result.status)) throw new Error("Processing state could not be confirmed.");
  return {id,chunksCreated:0,publication:result.status==="active"?"active" as const:result.status==="review_required"||result.status==="failed"?"review_required" as const:"processing" as const};

}

export async function readOriginalKnowledgeFile(id: string) {
  const access = await authorize("canView");
  const doc=await readDoc(access,id,true);
  if(!isOriginalType(doc.source_type)) return null;
  const {data:expected,error:metadataError}=await access.admin.from("knowledge_original_files").select("sha256,size_bytes,original_filename,mime_type").eq("doc_id",id).maybeSingle();
  if(metadataError || !expected) return null;
  const {data,error}=await access.admin.storage.from("knowledge-originals").download(id+"/original."+doc.source_type);
  if(error||!data) return null;
  const bytes=new Uint8Array(await data.arrayBuffer());
  const actual=inspectOriginalFile(doc.source_type,bytes);
  if(expected.sha256!==actual.sha256 || expected.size_bytes!==actual.size || expected.mime_type!==actual.mime)
    throw new Error("Stored original file failed integrity verification.");
  return {file:data,sha256:actual.sha256,mime:actual.mime,filename:checkOriginalName(doc.source_type,expected.original_filename)};
}

export async function saveKnowledgeDraft(input: DraftInput) {
  const access = await authorize("canCreate");
  await requireKnowledgeMigration(access);
  if (!input || typeof input.title !== "string" || typeof input.text !== "string" ||
      !["public", "staff", "admin"].includes(input.audience) ||
      !["txt", "md", "manual", "pdf", "docx"].includes(input.sourceType)) {
    throw new Error("Invalid document details.");
  }
  const title = input.title.trim();
  const text = input.text.trim();
  const description = typeof input.description === "string" ? input.description.trim() : "";
  const sourceReference = typeof input.sourceReference === "string" ? input.sourceReference.trim() : "";
  if (description.length > 2000 || sourceReference.length > 1000) throw new Error("Description or source reference exceeds the limit.");
  if (!title || title.length > 180 || !text || text.length > 150000) {
    throw new Error("Provide a title (up to 180 characters) and readable text (up to 150,000 characters).");
  }
  if (input.audience === "admin" && !access.canReadAdmin) throw new Error("Admin-only audience requires elevated permissions.");
  if (input.revisionOf) {
    await authorize("canEdit");
    await readDoc(access, input.revisionOf);
  }
  const uploadApproval=await prepareUploadPublication(access,input,title,text,sourceReference);
  const base = (process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/+$/, "");
  if (!base || (process.env.NODE_ENV === "production" && !base.startsWith("https://"))) {
    throw new Error("Knowledge indexing service is not configured.");
  }
  const { data: { session } } = await access.session.auth.getSession();
  if (!session?.access_token) throw new Error("Sign in again to upload a document.");
  const VALID_CATEGORIES = new Set(["local","family","welfare","rights","health","environment","business","legal","governance","other"]);
  const category = typeof input.category === "string" && VALID_CATEGORIES.has(input.category) ? input.category : null;
  let draftInsert = await access.admin.from("knowledge_docs").insert({
    title, source_type: input.sourceType, audience: input.audience, status: "draft",
    uploaded_by: access.user.id, description: description || null, source_reference: sourceReference || null,
    revision_of: input.revisionOf || null,
    ...(category ? { category } : {}),
  }).select("id").single();
  if (draftInsert.error && ["42703", "PGRST204"].includes(draftInsert.error.code || "") && category) {
    draftInsert = await access.admin.from("knowledge_docs").insert({
      title, source_type: input.sourceType, audience: input.audience, status: "draft",
      uploaded_by: access.user.id, description: description || null, source_reference: sourceReference || null,
      revision_of: input.revisionOf || null,
    }).select("id").single();
  }
  const { data: doc, error } = draftInsert;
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
    let publication: "active"|"pending_index"|"review_required" = "review_required";
    if(uploadApproval) {
      try { if(await rememberUploadPublication(access,doc.id,uploadApproval)) publication=await tryReviewedUploadPublication(access,doc.id); }
      catch { console.warn("Automatic publication could not be confirmed; review the stored document."); }
    }
    return { id: doc.id, chunksCreated: result.chunks_created as number, publication };
  } catch (error) {
    // Keep the new draft private. Never overwrite or archive the previous
    // published revision on a failed ingestion. Do not claim embeddings exist.
    console.error("Knowledge draft indexing failed", { docId: doc.id, type: error instanceof Error ? error.name : "unknown" });
    throw new Error("Indexing failed. The new document remains a private draft; the previous version is unchanged.");
  }
}

export async function setKnowledgeDocumentStatus(id: string, status: "active" | "archived", reviewed: boolean) {
  const access = await authorize("canApprove");
  await requireKnowledgeMigration(access);
  const doc = await readDoc(access, id);
  // A revision may not archive an admin-only original unless the approver can see it.
  if (doc.revision_of) await readDoc(access, doc.revision_of);
  if (status !== "active" && status !== "archived") throw new Error("Invalid document status.");
  if (status === "active" && reviewed !== true) throw new Error("Review the original document before activation.");
  const { error } = await access.admin.rpc("set_knowledge_publication", {p_doc_id:id,p_status:status});
  if (error) {
    if (error.message.includes("Indexing is incomplete")) throw new Error("Indexing is incomplete. Retry indexing before activation.");
    if (error.message.includes("active")) throw new Error("Another revision is active. Review the revision history before restoring.");
    throw new Error("Could not change publication status. No partial publication change was made.");
  }
}

export async function retryKnowledgeIndex(id: string) {
  const access = await authorize("canEdit");
  await requireKnowledgeMigration(access);
  await readDoc(access,id);
  const base = (process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/+$/, "");
  if (!base || (process.env.NODE_ENV === "production" && !base.startsWith("https://"))) throw new Error("Knowledge indexing service is not configured.");
  const {data:{session}} = await access.session.auth.getSession();
  if (!session?.access_token) throw new Error("Sign in again to retry indexing.");
  const response = await fetch(base + "/api/v1/ingest/" + id + "/retry", {
    method:"POST",headers:{Authorization:"Bearer "+session.access_token},signal:AbortSignal.timeout(45000),cache:"no-store",
  });
  if (!response.ok) throw new Error("Indexing retry was not accepted. Check the service or upload the missing text as a new draft.");
  let retryPayload: { indexed_chunks?: number; total_chunks?: number; pending_jobs?: number; failed_jobs?: number; provider?: string; last_error?: string | null } = {};
  try { retryPayload = await response.json(); } catch { /* legacy API response */ }
  const { data: statusRows } = await access.admin.rpc("knowledge_index_status", { p_doc_ids: [id] });
  const index = Array.isArray(statusRows) && statusRows[0] ? (statusRows[0] as IndexStatusRow) : null;
  let publication: "active"|"pending_index"|"review_required"="review_required";
  try { publication=await tryReviewedUploadPublication(access,id); } catch { console.warn("Retry publication could not be confirmed."); }
  return { success: true, publication, index, provider: retryPayload.provider ?? null, lastError: retryPayload.last_error ?? null };
}
