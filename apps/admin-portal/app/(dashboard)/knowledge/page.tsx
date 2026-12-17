"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  Upload, FileText, CheckCircle, Clock, Archive,
  RefreshCw, Eye, AlertTriangle, BookOpen,
  BarChart2, X, Download, Printer, ExternalLink, FileCheck, FileX, Plus,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { resumeOriginalUpload, createOriginalFileUpload, finalizeOriginalFileUpload, listKnowledgeDocuments, openKnowledgeDocument, saveKnowledgeDraft, setKnowledgeDocumentStatus, retryKnowledgeIndex } from "./actions";

// ── Types ─────────────────────────────────────────────────────────────────────

interface OriginalFileMeta {
  filename: string;
  mime_type: string;
  size_bytes: number;
}

interface IndexStatus {
  total_chunks: number;
  indexed_chunks: number;
  pending_jobs: number;
  failed_jobs: number;
  approved_chunks: number;
}

interface KnowledgeDoc {
  id: string;
  title: string;
  source_type: string | null;
  audience: "public" | "staff" | "admin";
  status: "active" | "draft" | "archived";
  created_at: string;
  description?: string | null;
  source_reference?: string | null;
  category?: string | null;
  summary?: string;
  summary_source?: "stored_summary" | "extracted_summary" | "chunk_summary" | "none";
  original_available?: boolean;
  original_file?: OriginalFileMeta | null;
  chunk_count?: number;
  processing?: { state: string; error_code: string | null } | null;
  index?: IndexStatus | null;
}

interface ViewedDocument {
  id: string;
  title: string;
  source_type: string | null;
  audience: "public" | "staff" | "admin";
  status: "active" | "draft" | "archived";
  created_at: string;
  category: string;
  description: string | null;
  source_reference: string | null;
  summary: string;
  summary_source: "stored_summary" | "extracted_summary" | "chunk_summary" | "none";
  original_available: boolean;
  original_file: OriginalFileMeta | null;
  index: IndexStatus | null;
  processing: { state: string; error_code: string | null } | null;
}

interface AuditLog {
  id: string;
  query_text: string;
  response_text: string;
  model_used: string | null;
  latency_ms: number | null;
  flagged: boolean | null;
  flag_reason: string | null;
  created_at: string;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  active:   { label: "Active",    cls: "bg-green-100 text-green-700 border-green-200" },
  draft:    { label: "Draft",     cls: "bg-amber-100 text-amber-700 border-amber-200" },
  archived: { label: "Archived",  cls: "bg-gray-100 text-gray-500 border-gray-200"  },
};

const AUDIENCE_BADGE: Record<string, string> = {
  public: "bg-blue-50 text-blue-600",
  staff:  "bg-purple-50 text-purple-600",
  admin:  "bg-red-50 text-red-600",
};

// ── Component ─────────────────────────────────────────────────────────────────

const KNOWLEDGE_CATEGORIES = [
  ["local", "Butuan City & Barangay Policies", /butuan|tandang sora|ordinance|ordinansa|purok/i],
  ["family", "Women, Children & Family Protection", /9262|7610|9344|11313|11861|vawc|child|women|solo parent|family|trafficking/i],
  ["welfare", "Social Welfare & Assistance", /dswd|aics|4ps|11310|social welfare|assistance|ayuda/i],
  ["rights", "Senior Citizens & PWD Rights", /9994|7277|10754|senior|disabilit|pwd/i],
  ["health", "Health & Sanitation", /health|sanitation|kalusugan|medical|nutrition/i],
  ["environment", "Environment & Disaster Management", /9003|10121|environment|disaster|waste|flood|garbage/i],
  ["business", "Business, Employment & Livelihood", /business|employment|livelihood|11261|jobseek|labor/i],
  ["legal", "Criminal & Civil Laws", /criminal|civil code|penal code|theft|robbery|privacy|10173/i],
  ["governance", "Barangay Governance & Public Services", /7160|11032|governance|clearance|certificate|citizen.s charter|katarungang|barangay/i],
] as const;
function knowledgeCategory(title: string): string {
  return KNOWLEDGE_CATEGORIES.find(([, , pattern]) => pattern.test(title))?.[0] ?? "other";
}
function knowledgeCategoryLabel(key: string | null | undefined, title: string): string {
  const resolved = key || knowledgeCategory(title);
  return KNOWLEDGE_CATEGORIES.find(([k]) => k === resolved)?.[1] ?? "Other / General Reference";
}
function describeProcessingState(state: string): string {
  const labels: Record<string, string> = {
    queued: "Pending processing",
    processing: "Extracting text / OCR processing",
    indexing: "Generating embeddings / Indexing",
    review_required: "Review required",
    active: "Published",
    failed: "Failed",
  };
  return labels[state] ?? state.replaceAll("_", " ");
}
function describeIndexStatus(doc: { status: string; index?: IndexStatus | null; processing?: { state: string; error_code: string | null } | null }) {
  if (doc.processing && ["queued", "processing", "indexing"].includes(doc.processing.state)) {
    return { label: describeProcessingState(doc.processing.state), tone: "text-blue-700 bg-blue-50 border-blue-200" };
  }
  if (!doc.index) return { label: "Index status unknown", tone: "text-gray-600 bg-gray-100 border-gray-200" };
  if (doc.index.failed_jobs > 0) return { label: `${doc.index.indexed_chunks}/${doc.index.total_chunks} chunks indexed · Failed`, tone: "text-red-700 bg-red-50 border-red-200" };
  if (doc.index.pending_jobs > 0) return { label: `${doc.index.indexed_chunks}/${doc.index.total_chunks} chunks indexed · Indexing`, tone: "text-blue-700 bg-blue-50 border-blue-200" };
  if (doc.index.total_chunks === 0) return { label: "0/0 chunks · No stored text", tone: "text-gray-600 bg-gray-100 border-gray-200" };
  if (doc.index.indexed_chunks < doc.index.total_chunks) {
    return { label: `${doc.index.indexed_chunks}/${doc.index.total_chunks} chunks indexed · Index needed`, tone: "text-amber-800 bg-amber-50 border-amber-200" };
  }
  return { label: `${doc.index.indexed_chunks}/${doc.index.total_chunks} chunks indexed · Indexed`, tone: "text-green-700 bg-green-50 border-green-200" };
}

const UPLOAD_PIPELINE_STEPS = [
  { key: "uploading", label: "1. Uploading" },
  { key: "verifying", label: "2. Verifying file" },
  { key: "extracting", label: "3. Extracting text" },
  { key: "ocr", label: "4. Performing OCR if required" },
  { key: "summary", label: "5. Generating summary" },
  { key: "chunking", label: "6. Creating chunks" },
  { key: "embedding", label: "7. Generating embeddings" },
  { key: "indexing", label: "8. Indexing" },
  { key: "ready", label: "9. Ready for review or publication" },
] as const;

type UploadStageKey = (typeof UPLOAD_PIPELINE_STEPS)[number]["key"] | "idle";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function suggestTitleFromFilename(filename: string): string {
  return filename
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export default function KnowledgePage() {
  const supabase = useMemo(() => createClient(), []);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [audienceFilter, setAudienceFilter] = useState("all");
  const [indexFilter, setIndexFilter] = useState("all");
  const [originalFilter, setOriginalFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [showUpload, setShowUpload] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [uploadStage, setUploadStage] = useState<UploadStageKey>("idle");
  const [activeUploadDocId, setActiveUploadDocId] = useState<string | null>(null);
  const [docs, setDocs] = useState<KnowledgeDoc[]>([]);
  const [migrationReady, setMigrationReady] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [activeTab, setActiveTab] = useState<"docs" | "audit">("docs");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [uploadSuccess, setUploadSuccess] = useState("");
  const [refreshing, setRefreshing] = useState(true);
  const [listError, setListError] = useState("");
  const [fileReading, setFileReading] = useState(false);
  const [viewing, setViewing] = useState<ViewedDocument | null>(null);
  const [viewLoading, setViewLoading] = useState(false);
  const [viewError, setViewError] = useState("");
  const [showOriginalPdf, setShowOriginalPdf] = useState(false);
  const [printingPdf, setPrintingPdf] = useState(false);
  const [viewerNotice, setViewerNotice] = useState("");
  const [statusBusy, setStatusBusy] = useState<string | null>(null);
  const summaryCacheRef = useRef<Map<string, ViewedDocument>>(new Map());
  const activeViewRequestRef = useRef(0);
  const inFlightViewsRef = useRef<Map<string, ReturnType<typeof openKnowledgeDocument>>>(new Map());
  const printFrameRef = useRef<HTMLIFrameElement | null>(null);
  const [auditLoading, setAuditLoading] = useState(true);
  const [auditError, setAuditError] = useState("");
  const [auditLastUpdated, setAuditLastUpdated] = useState<Date | null>(null);
  const [auditReviewOnly, setAuditReviewOnly] = useState(false);
  const [auditDraft, setAuditDraft] = useState(false);
  const [auditDraftVerified, setAuditDraftVerified] = useState(false);
  const auditInFlight = useRef(false);

  // Upload form state
  const [title, setTitle] = useState("");
  const [description,setDescription] = useState("");
  const [sourceReference,setSourceReference] = useState("");
  const [docCategory, setDocCategory] = useState<string>("other");
  const [autoPublishReviewed,setAutoPublishReviewed] = useState(false);
  const [audience, setAudience] = useState<"public" | "staff" | "admin">("public");
  const [sourceType, setSourceType] = useState<"txt" | "md" | "manual" | "pdf" | "docx" | "html">("pdf");
  const [textContent, setTextContent] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const [originalFile, setOriginalFile] = useState<File | null>(null);

  // ── Data loading ─────────────────────────────────────────────────────────

  const loadDocs = useCallback(async () => {
    setRefreshing(true);
    setListError("");
    try {
      const result = await listKnowledgeDocuments();
      const loaded = result.documents as KnowledgeDoc[];
      setDocs(loaded);
      setMigrationReady(result.migrationReady);
      // Warm client summary cache from lightweight list metadata so View opens instantly.
      for (const doc of loaded) {
        if (doc.summary) {
          summaryCacheRef.current.set(doc.id, {
            id: doc.id,
            title: doc.title,
            source_type: doc.source_type ?? null,
            audience: doc.audience,
            status: doc.status,
            created_at: doc.created_at,
            category: doc.category || knowledgeCategory(doc.title),
            description: doc.description ?? null,
            source_reference: doc.source_reference ?? null,
            summary: doc.summary,
            summary_source: doc.summary_source ?? "chunk_summary",
            original_available: Boolean(doc.original_available),
            original_file: doc.original_file ?? null,
            index: doc.index ?? null,
            processing: doc.processing ?? null,
          });
        }
      }
    } catch {
      setMigrationReady(false);
      setDocs([]);
      setListError("Knowledge documents could not be loaded. Check document permissions and server configuration, then retry.");
    } finally { setRefreshing(false); }
  }, []);

  const loadAuditLogs = useCallback(async () => {
    if (auditInFlight.current) return;
    auditInFlight.current = true;
    setAuditLoading(true);
    try {
      const { data, error } = await supabase.from("ai_audit_logs")
        .select("id,query_text,response_text,model_used,latency_ms,flagged,flag_reason,created_at")
        .order("created_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: false }).limit(50);
      if (error) throw error;
      setAuditLogs(data ?? []);
      setAuditLastUpdated(new Date());
      setAuditError("");
    } catch { setAuditError("Refresh failed. Previously loaded records may be stale."); }
    finally { auditInFlight.current = false; setAuditLoading(false); }
  }, [supabase]);

  useEffect(() => {
    loadDocs();
    loadAuditLogs();
  }, [loadDocs, loadAuditLogs]);
  const processingPending=docs.some(d=>d.processing && ["queued","processing","indexing"].includes(d.processing.state));
  useEffect(()=>{if(!processingPending || activeTab!=="docs") return; const timer=window.setInterval(()=>{void loadDocs();},6000); return ()=>window.clearInterval(timer);},[processingPending,activeTab,loadDocs]);

  // Poll only when the audit tab is visible. No new database grants.
  useEffect(() => {
    if (activeTab !== "audit") return;
    const refreshVisible = () => { if (document.visibilityState === "visible") void loadAuditLogs(); };
    refreshVisible();
    const timer = window.setInterval(refreshVisible, 15000);
    document.addEventListener("visibilitychange", refreshVisible);
    window.addEventListener("focus", refreshVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshVisible);
      window.removeEventListener("focus", refreshVisible);
    };
  }, [activeTab, loadAuditLogs]);

  // ── Upload flow ───────────────────────────────────────────────────────────

  const selectUploadFile = async (file: File | undefined) => {
    if (!file) return;
    setOriginalFile(null);
    setFileReading(true);
    setUploadError("");
    setUploadStage("idle");
    try {
      if (file.size === 0) throw new Error("The file is empty.");
      if (file.size > 10 * 1024 * 1024) throw new Error("Files must be 10 MB or smaller.");
      const ext = file.name.split(".").pop()?.toLowerCase();
      // The server extracts from immutable stored bytes. Do not reject scanned
      // PDFs or require a remote browser worker just to select a file.
      if (ext === "pdf" || ext === "docx") {
        const bytes = new Uint8Array(await file.slice(0,5).arrayBuffer());
        if (ext === "pdf" && String.fromCharCode(...bytes) !== "%PDF-") throw new Error("This file is not a valid PDF.");
        if (ext === "docx" && (bytes[0] !== 0x50 || bytes[1] !== 0x4b)) throw new Error("This file is not a valid DOCX archive.");
      } else if (ext !== "txt" && ext !== "md" && ext !== "html") {
        throw new Error("Choose PDF, DOCX, TXT, Markdown, or official HTML.");
      }
      setTextContent("");
      setOriginalFile(file);
      const suggested = suggestTitleFromFilename(file.name);
      if (!title.trim() && suggested) setTitle(suggested);
      setDocCategory(knowledgeCategory(title.trim() || suggested || file.name));
      setSourceType(ext as "txt" | "md" | "pdf" | "docx" | "html");
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Could not read this file.");
      if (fileRef.current) fileRef.current.value = "";
    } finally { setFileReading(false); }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    await selectUploadFile(e.target.files?.[0]);
  };

  const clearForm = () => {
    setOriginalFile(null);
    setTitle(""); setDescription(""); setSourceReference(""); setDocCategory("other"); setTextContent(""); setSourceType("pdf"); setAudience("public");
    setAutoPublishReviewed(false);
    setAuditDraft(false); setAuditDraftVerified(false);
    setUploadStage("idle"); setActiveUploadDocId(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  const hasUnsavedUpload = Boolean(
    originalFile || title.trim() || description.trim() || sourceReference.trim() || textContent.trim()
  );

  const requestCloseUploadModal = useCallback(() => {
    if (uploading) {
      if (!window.confirm("An upload is currently in progress. Closing now will interrupt the upload before it finishes. Close anyway?")) return;
    } else if (hasUnsavedUpload) {
      if (!window.confirm("You have unsaved knowledge document details. Discard them and close this dialog?")) return;
    }
    setShowUpload(false);
    setDragActive(false);
    if (!uploading) {
      setUploadError("");
      setUploadStage("idle");
    }
  }, [uploading, hasUnsavedUpload]);

  const openUploadModal = () => {
    setUploadError("");
    setUploadSuccess("");
    setUploadStage("idle");
    setShowUpload(true);
  };

  // Lock background page scroll while either modal is open, and support Escape key for upload modal.
  useEffect(() => {
    if (!showUpload && !viewing) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prevOverflow; };
  }, [showUpload, viewing]);

  useEffect(() => {
    if (!showUpload) return;
    const focusTimer = window.setTimeout(() => titleInputRef.current?.focus(), 0);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") requestCloseUploadModal();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showUpload, requestCloseUploadModal]);

  // Start with a blank, human-authored FAQ. Never copy a resident message, response, or audit ID into knowledge.
  const beginAuditDraft = () => {
    if (uploading || fileReading) return;
    if ((title.trim() || textContent.trim() || description.trim() || sourceReference.trim()) && !window.confirm("Discard the unsaved document and start a verified FAQ draft?")) return;
    clearForm();
    setSourceType("manual"); setAudience("staff");
    setAuditDraft(true); setUploadError(""); setUploadSuccess("");
    setActiveTab("docs");
    setShowUpload(true);
  };

  const closeViewer = useCallback(() => {
    activeViewRequestRef.current += 1;
    setViewing(null);
    setViewLoading(false);
    setViewError("");
    setShowOriginalPdf(false);
    setPrintingPdf(false);
    setViewerNotice("");
    if (printFrameRef.current) {
      printFrameRef.current.remove();
      printFrameRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!viewing) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeViewer();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewing, closeViewer]);

  const openDocument = async (doc: KnowledgeDoc) => {
    const requestId = ++activeViewRequestRef.current;
    setUploadError(""); setUploadSuccess(""); setViewError(""); setViewerNotice("");
    setShowOriginalPdf(false);
    setPrintingPdf(false);

    // Open modal immediately using cached summary or list metadata — zero blocking delay.
    const cached = summaryCacheRef.current.get(doc.id);
    const immediate: ViewedDocument = cached ? {
      ...cached,
      status: doc.status,
      index: doc.index ?? cached.index,
      processing: doc.processing ?? cached.processing,
      original_available: doc.original_available ?? cached.original_available,
      original_file: doc.original_file ?? cached.original_file,
    } : {
      id: doc.id,
      title: doc.title,
      source_type: doc.source_type ?? null,
      audience: doc.audience,
      status: doc.status,
      created_at: doc.created_at,
      category: doc.category || knowledgeCategory(doc.title),
      description: doc.description ?? null,
      source_reference: doc.source_reference ?? null,
      summary: doc.summary ?? "",
      summary_source: doc.summary_source ?? "none",
      original_available: Boolean(doc.original_available),
      original_file: doc.original_file ?? null,
      index: doc.index ?? null,
      processing: doc.processing ?? null,
    };

    setViewing(immediate);

    // If a stored summary is already cached/loaded, do not block or refetch unnecessarily.
    if (immediate.summary) {
      setViewLoading(false);
      return;
    }

    // Deduplicate concurrent fetches for the same document and ignore stale responses on close.
    setViewLoading(true);
    try {
      let pending = inFlightViewsRef.current.get(doc.id);
      if (!pending) {
        pending = openKnowledgeDocument(doc.id);
        inFlightViewsRef.current.set(doc.id, pending);
      }
      const result = await pending;
      inFlightViewsRef.current.delete(doc.id);
      if (activeViewRequestRef.current !== requestId) return;
      if (!result.ok) {
        setViewError(result.error);
        return;
      }
      const loaded = result.document;
      const resolved: ViewedDocument = {
        id: loaded.id,
        title: loaded.title,
        source_type: loaded.source_type ?? null,
        audience: loaded.audience as "public" | "staff" | "admin",
        status: loaded.status as "active" | "draft" | "archived",
        created_at: loaded.created_at,
        category: loaded.category || knowledgeCategory(loaded.title),
        description: loaded.description ?? null,
        source_reference: loaded.source_reference ?? null,
        summary: loaded.summary || loaded.text || "",
        summary_source: loaded.summary_source ?? (loaded.description ? "stored_summary" : "chunk_summary"),
        original_available: Boolean(loaded.original_available),
        original_file: loaded.original_file ?? null,
        index: loaded.index ?? doc.index ?? null,
        processing: loaded.processing ?? doc.processing ?? null,
      };
      summaryCacheRef.current.set(doc.id, resolved);
      setViewing(resolved);
    } catch (error) {
      inFlightViewsRef.current.delete(doc.id);
      if (activeViewRequestRef.current !== requestId) return;
      setViewError(error instanceof Error ? error.message : "Could not load document summary.");
    } finally {
      if (activeViewRequestRef.current === requestId) setViewLoading(false);
    }
  };

  const printOriginalPdf = (doc: ViewedDocument) => {
    if (!doc.original_available || doc.original_file?.mime_type !== "application/pdf") return;
    setViewerNotice("");
    setPrintingPdf(true);
    const pdfUrl = "/api/documents/knowledge-original?id=" + encodeURIComponent(doc.id);
    if (printFrameRef.current) {
      printFrameRef.current.remove();
      printFrameRef.current = null;
    }
    const frame = document.createElement("iframe");
    frame.style.position = "fixed";
    frame.style.width = "0";
    frame.style.height = "0";
    frame.style.border = "0";
    frame.style.visibility = "hidden";
    frame.title = "Print original PDF";
    frame.src = pdfUrl;
    const timeout = window.setTimeout(() => {
      setPrintingPdf(false);
      window.open(pdfUrl, "_blank", "noopener,noreferrer");
      setViewerNotice("Opened original PDF in a new tab so you can print or save it cleanly.");
    }, 8000);
    frame.onload = () => {
      window.clearTimeout(timeout);
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      } catch {
        window.open(pdfUrl, "_blank", "noopener,noreferrer");
        setViewerNotice("Opened original PDF in a new tab for native browser printing.");
      } finally {
        setPrintingPdf(false);
      }
    };
    frame.onerror = () => {
      window.clearTimeout(timeout);
      setPrintingPdf(false);
      setViewerNotice("Could not load the original PDF for printing. Try opening or downloading it directly.");
    };
    printFrameRef.current = frame;
    document.body.appendChild(frame);
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!migrationReady) return;
    setUploadError(""); setUploadSuccess("");
    if (auditDraft && (!sourceReference.trim() || !auditDraftVerified)) {
      setUploadError("Add an official source and confirm that the FAQ is verified and contains no resident personal information.");
      return;
    }
    if (!title.trim() || (!originalFile && !textContent.trim())) {
      setUploadError("Please provide a title and document content.");
      return;
    }
    setUploading(true);
    setUploadStage("uploading");
    try {
      const resolvedCategory = docCategory !== "other" ? docCategory : knowledgeCategory(title);
      const input = { title, audience, sourceType: originalFile ? sourceType : "manual" as const, text: textContent, description, sourceReference, category: resolvedCategory, autoPublishReviewed: !auditDraft && autoPublishReviewed };
      let result: Awaited<ReturnType<typeof saveKnowledgeDraft>> | Awaited<ReturnType<typeof finalizeOriginalFileUpload>>;
      if (originalFile) {
        setUploadStage("verifying");
        const sha256=async (bytes:ArrayBuffer)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join("");
        const digest=await sha256(await originalFile.arrayBuffer());
        const owner=(await supabase.auth.getUser()).data.user;
        if(!owner) throw new Error("Sign in again to upload.");
        const key="knowledge-upload:"+await sha256(new TextEncoder().encode(JSON.stringify([owner.id,input,originalFile.name,digest])).buffer);
        // Only the opaque draft ID survives reload. Never persist bytes, review
        // credentials or a signed upload token in browser storage.
        let pending:string|null=null;
        try { pending=sessionStorage.getItem(key); } catch { /* storage disabled */ }
        const previous=pending ? await resumeOriginalUpload(pending,input,originalFile.name,digest) : null;
        if(previous?.state==="active"){
          setUploadStage("ready");
          result={id:pending!,chunksCreated:0,publication:"active"};
        } else if(previous?.state==="stored"){
          setUploadStage("extracting");
          result=await finalizeOriginalFileUpload(pending!,textContent,originalFile.name,input.autoPublishReviewed,digest);
        } else {
          setUploadStage("uploading");
          const draft=previous ?? await createOriginalFileUpload(input,originalFile.name);
          try { sessionStorage.setItem(key,draft.id); } catch { /* storage disabled */ }
          const {error} = await supabase.storage.from("knowledge-originals").uploadToSignedUrl(draft.path,draft.token,originalFile,{contentType:draft.mime});
          if(error) throw new Error("Upload interrupted. Retry with the same file and details to resume.");
          setUploadStage("extracting");
          result = await finalizeOriginalFileUpload(draft.id,textContent,originalFile.name,input.autoPublishReviewed,digest);
        }
        try { sessionStorage.removeItem(key); } catch { /* storage disabled */ }
        setActiveUploadDocId(result.id);
        setUploadStage(result.publication === "active" ? "ready" : result.publication === "processing" ? "extracting" : "ready");
      } else {
        setUploadStage("chunking");
        result = await saveKnowledgeDraft(input);
        setActiveUploadDocId(result.id);
        setUploadStage(result.publication === "pending_index" ? "indexing" : "ready");
      }
      setUploadSuccess(result.publication==="active" ? "Verified upload activated — available to Ate Sora's resident knowledge search." :
        result.publication==="processing" ? "Original stored and queued for background extraction, OCR, summary, and indexing. You may safely close this modal while processing continues in the background." :
        result.publication==="pending_index" ? "Source review saved. Indexing is incomplete; re-indexing will retry automatic activation." :
        `Stored — ${result.chunksCreated} text chunks. Approval or source review is still required.`);
      clearForm();
      if (result.publication !== "processing") {
        setShowUpload(false);
      }
    } catch (error) {
      setUploadStage("idle");
      setUploadError(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setUploading(false);
      void loadDocs();
    }
  };

  const updateStatus = async (docId: string, status: "active" | "archived") => {
    if (!migrationReady) return;
    const reviewed = status === "active" && window.confirm(
      "Have you verified the original source and jurisdiction? This is Barangay Tandang Sora (Poblacion), Butuan City — NOT Quezon City. Do not activate an unverified policy or general web article. For legal guidance, publish a reviewed official source in Documents > Ate Sora Sources."
    );
    if (status === "active" && !reviewed) return;
    setStatusBusy(docId); setUploadError(""); setUploadSuccess("");
    try {
      await setKnowledgeDocumentStatus(docId, status, reviewed);
      summaryCacheRef.current.delete(docId);
      setUploadSuccess(status === "active" ? "Document activated." : "Document archived.");
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Could not update status.");
    } finally { setStatusBusy(null); void loadDocs(); }
  };

  const retryIndex = async (id: string) => {
    if (!migrationReady) return;
    setStatusBusy(id); setUploadError(""); setUploadSuccess("");
    try {
      const result = await retryKnowledgeIndex(id);
      summaryCacheRef.current.delete(id);
      const idx = result.index;
      if (idx && idx.total_chunks > 0 && idx.indexed_chunks === idx.total_chunks && idx.failed_jobs === 0 && idx.pending_jobs === 0) {
        setUploadSuccess(result.publication === "active"
          ? `Indexed ${idx.indexed_chunks}/${idx.total_chunks} chunks and verified active.`
          : `Indexed ${idx.indexed_chunks}/${idx.total_chunks} chunks successfully.`);
      } else if (idx) {
        setUploadError(`Indexing incomplete (${idx.indexed_chunks}/${idx.total_chunks} chunks indexed${idx.failed_jobs ? `, ${idx.failed_jobs} failed` : ""}${idx.pending_jobs ? `, ${idx.pending_jobs} pending` : ""}).${result.lastError ? ` Reason: ${result.lastError}` : ""}`);
      } else {
        setUploadSuccess(result.publication === "active" ? "Document active. Check the actual index status." : "Indexing batch attempted. Check the updated progress; retry if work remains.");
      }
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Indexing retry failed.");
    } finally { setStatusBusy(null); void loadDocs(); }
  };

  // ── Stats & Filtering ─────────────────────────────────────────────────────

  const filteredDocs = useMemo(() => docs.filter(doc => {
    const matchesCategory = categoryFilter === "all" || (doc.category ? doc.category === categoryFilter : knowledgeCategory(doc.title) === categoryFilter);
    const matchesStatus = statusFilter === "all" || doc.status === statusFilter;
    const normalizedType = doc.source_type || "legacy";
    const matchesType = typeFilter === "all" || normalizedType === typeFilter;
    const matchesAudience = audienceFilter === "all" || doc.audience === audienceFilter;
    const isIndexed = Boolean(doc.index && doc.index.total_chunks > 0 && doc.index.indexed_chunks === doc.index.total_chunks && !doc.index.failed_jobs && !doc.index.pending_jobs);
    const isPending = Boolean((doc.processing && ["queued", "processing", "indexing"].includes(doc.processing.state)) || (doc.index?.pending_jobs ?? 0) > 0);
    const isFailed = Boolean((doc.index?.failed_jobs ?? 0) > 0 || doc.processing?.state === "failed");
    const needsDocReview = Boolean(doc.status === "draft" || doc.processing?.state === "review_required" || (doc.status === "active" && doc.index && doc.index.approved_chunks < doc.index.total_chunks));
    const matchesIndex =
      indexFilter === "all" ? true :
      indexFilter === "indexed" ? isIndexed :
      indexFilter === "index_needed" ? Boolean(doc.index && doc.index.indexed_chunks < doc.index.total_chunks && !isPending && !isFailed) :
      indexFilter === "pending" ? isPending :
      indexFilter === "failed" ? isFailed :
      indexFilter === "review_required" ? needsDocReview : true;
    const matchesOriginal =
      originalFilter === "all" ? true :
      originalFilter === "available" ? Boolean(doc.original_available) :
      !doc.original_available;
    const q = search.trim().toLowerCase();
    const matchesSearch = !q || `${doc.title} ${doc.source_type ?? ""} ${doc.audience} ${doc.source_reference ?? ""} ${knowledgeCategoryLabel(doc.category, doc.title)}`.toLowerCase().includes(q);
    return matchesCategory && matchesStatus && matchesType && matchesAudience && matchesIndex && matchesOriginal && matchesSearch;
  }), [docs, search, statusFilter, categoryFilter, typeFilter, audienceFilter, indexFilter, originalFilter]);
  const pageCount = Math.max(1, Math.ceil(filteredDocs.length / 20));
  const currentPage = Math.min(page, pageCount);
  const visibleDocs = filteredDocs.slice((currentPage - 1) * 20, currentPage * 20);
  const measuredAudits = auditLogs.filter(l => typeof l.latency_ms === "number" && Number.isFinite(l.latency_ms) && l.latency_ms > 0);
  const needsReview = (l: AuditLog) => l.flagged === true || /fallback|unknown-provider|audit-recovery/i.test(l.model_used ?? "") || /^(?:AGENT|BACKEND)_AUDIT_RECOVERY$/.test(l.query_text);
  const reviewCount = auditLogs.filter(needsReview).length;
  const displayedAuditLogs = auditReviewOnly ? auditLogs.filter(needsReview) : auditLogs;
  const isPrivateAuditCategory = (query: string) => /^(?:POLICY_QUERY:|SERVICE_FAQ:|SERVICE_INFO$|VERIFIED_RESIDENT_CONCERN$|VERIFIED_WELFARE_GUIDANCE$|RESIDENT_CHAT_MEMORY_RECALL$|LOCAL_FORM_NAVIGATION$|OFFLINE_FALLBACK$|(?:AGENT|BACKEND)_AUDIT_RECOVERY$)/.test(query);
  const pht = (value: string | Date) => (typeof value === "string" ? new Date(value) : value).toLocaleString("en-PH", { timeZone: "Asia/Manila" });
  const stats = {
    total: docs.length,
    existing: docs.filter(d => !d.original_available && (d.source_type === "manual" || !d.source_type)).length,
    additional: docs.filter(d => Boolean(d.original_available) || (Boolean(d.source_type) && d.source_type !== "manual")).length,
    originalsAvailable: docs.filter(d => Boolean(d.original_available)).length,
    active: docs.filter((d) => d.status === "active").length,
    indexed: docs.filter(d=>d.index && d.index.total_chunks>0 && d.index.indexed_chunks===d.index.total_chunks && !d.index.failed_jobs && !d.index.pending_jobs).length,
    pending: docs.filter(d => (d.processing && ["queued","processing","indexing"].includes(d.processing.state)) || (d.index?.pending_jobs ?? 0) > 0).length,
    indexUnknown: docs.filter(d=>!d.index).length,
    failed: docs.filter(d=>(d.index?.failed_jobs??0)>0 || d.processing?.state==="failed").length,
    review: docs.filter(d=>d.status==="draft" || d.processing?.state==="review_required" || (d.status==="active" && d.index && d.index.approved_chunks<d.index.total_chunks)).length,
    flagged: auditLogs.filter((l) => l.flagged).length,
    avgLatency: measuredAudits.length
      ? Math.round(measuredAudits.reduce((a, l) => a + (l.latency_ms ?? 0), 0) / measuredAudits.length)
      : null,
  };

  const activeUploadDoc = activeUploadDocId ? docs.find(d => d.id === activeUploadDocId) ?? null : null;
  const effectiveUploadStage: UploadStageKey = activeUploadDoc?.processing
    ? (activeUploadDoc.processing.state === "queued" ? "verifying"
      : activeUploadDoc.processing.state === "processing" ? "extracting"
      : activeUploadDoc.processing.state === "indexing" ? "indexing"
      : activeUploadDoc.processing.state === "active" || activeUploadDoc.processing.state === "review_required" ? "ready"
      : uploadStage)
    : uploadStage;

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50 p-6 space-y-6">

      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-blue-600" />
            Knowledge Management
          </h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Upload and manage AI knowledge documents · Monitor audit logs
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => { loadDocs(); loadAuditLogs(); }}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-50 transition-all shadow-sm"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={openUploadModal}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-xl text-sm font-semibold text-white transition-all shadow-sm"
          >
            <Plus className="h-4 w-4" />
            Add Knowledge Document
          </button>
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: "Total Knowledge Docs", value: listError || refreshing ? "—" : stats.total, sub: listError || refreshing ? "" : `${stats.existing} existing · ${stats.additional} additional`, icon: FileText, color: "text-blue-600 bg-blue-50" },
          { label: "Original Files Available", value: listError || refreshing ? "—" : stats.originalsAvailable, sub: "", icon: FileCheck, color: "text-emerald-600 bg-emerald-50" },
          { label: "Indexed Documents", value: listError || refreshing ? "—" : stats.indexed, sub: stats.indexUnknown ? `${stats.indexUnknown} status unknown` : "", icon: BookOpen, color: "text-green-600 bg-green-50" },
          { label: "Pending Processing", value: listError || refreshing ? "—" : stats.pending, sub: "", icon: Clock, color: "text-blue-600 bg-blue-50" },
          { label: "Review Required", value: listError || refreshing ? "—" : stats.review, sub: "", icon: AlertTriangle, color: "text-amber-600 bg-amber-50" },
          { label: "Published Documents", value: listError || refreshing ? "—" : stats.active, sub: "", icon: CheckCircle, color: "text-green-600 bg-green-50" },
          { label: "Failed Documents", value: listError || refreshing ? "—" : stats.failed, sub: "", icon: AlertTriangle, color: "text-red-600 bg-red-50" },
          { label: "Flagged Audits (50)", value: auditError || (auditLoading && !auditLastUpdated) ? "—" : stats.flagged, sub: "", icon: AlertTriangle, color: "text-red-600 bg-red-50" },
          { label: "Avg AI Latency", value: auditError || stats.avgLatency === null ? "—" : `${stats.avgLatency}ms`, sub: "", icon: BarChart2, color: "text-purple-600 bg-purple-50" },
        ].map(({ label, value, sub, icon: Icon, color }) => (
          <div key={label} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-3.5 flex items-center gap-3">
            <div className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${color}`}>
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] text-gray-500 truncate">{label}</p>
              <p className="text-lg font-bold text-gray-900 leading-tight">{value}</p>
              {sub && <p className="text-[10px] text-gray-400 truncate">{sub}</p>}
            </div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-2">
        {(["docs", "audit"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-5 py-2 rounded-xl text-sm font-semibold transition-all ${
              activeTab === tab
                ? "bg-blue-600 text-white shadow-md"
                : "bg-white text-gray-500 border border-gray-200 hover:bg-gray-50"
            }`}
          >
            {tab === "docs" ? "Documents" : "AI Audit Logs"}
          </button>
        ))}
      </div>

      {/* Global action feedback banners */}
      {!showUpload && uploadError && (
        <div role="alert" className="flex items-center justify-between gap-2 text-xs text-red-700 bg-red-50 rounded-xl px-4 py-3 border border-red-200">
          <span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 shrink-0" /> {uploadError}</span>
          <button type="button" onClick={() => setUploadError("")} aria-label="Dismiss error"><X className="h-4 w-4" /></button>
        </div>
      )}
      {!showUpload && uploadSuccess && (
        <div role="status" className="flex items-center justify-between gap-2 text-xs text-green-800 bg-green-50 rounded-xl px-4 py-3 border border-green-200">
          <span className="flex items-center gap-2"><CheckCircle className="h-4 w-4 shrink-0" /> {uploadSuccess}</span>
          <button type="button" onClick={() => setUploadSuccess("")} aria-label="Dismiss message"><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* ── DOCS TAB ───────────────────────────────────────────────────────── */}
      {activeTab === "docs" && (
        <div className="space-y-4">

          {/* Documents list */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-gray-800">Knowledge Documents ({listError || (refreshing && !docs.length) ? "—" : docs.length})</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <input aria-label="Search knowledge documents" value={search} onChange={e => {setSearch(e.target.value); setPage(1);}} placeholder="Search document title, law number, source, category…" className="min-w-[200px] flex-1 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm"/>
              <select aria-label="Filter by category" value={categoryFilter} onChange={e => {setCategoryFilter(e.target.value); setPage(1);}} className="max-w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm">
                <option value="all">All categories</option>
                {KNOWLEDGE_CATEGORIES.map(([key,label])=><option key={key} value={key}>{label}</option>)}
                <option value="other">Other / unclassified</option>
              </select>
              <select aria-label="Filter by status" value={statusFilter} onChange={e => {setStatusFilter(e.target.value); setPage(1);}} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm">
                <option value="all">All publication statuses</option>
                <option value="active">Published (Active)</option>
                <option value="draft">Draft</option>
                <option value="archived">Archived</option>
              </select>
              <select aria-label="Filter by document type" value={typeFilter} onChange={e => {setTypeFilter(e.target.value); setPage(1);}} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm">
                <option value="all">All types</option>
                <option value="pdf">PDF</option>
                <option value="docx">DOCX</option>
                <option value="txt">TXT</option>
                <option value="md">Markdown</option>
                <option value="html">Official HTML</option>
                <option value="manual">Manual</option>
                <option value="legacy">Legacy</option>
              </select>
              <select aria-label="Filter by audience" value={audienceFilter} onChange={e => {setAudienceFilter(e.target.value); setPage(1);}} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm">
                <option value="all">All audiences</option>
                <option value="public">Public</option>
                <option value="staff">Staff</option>
                <option value="admin">Admin</option>
              </select>
              <select aria-label="Filter by indexing status" value={indexFilter} onChange={e => {setIndexFilter(e.target.value); setPage(1);}} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm">
                <option value="all">All indexing states</option>
                <option value="indexed">Indexed</option>
                <option value="index_needed">Index needed</option>
                <option value="pending">Pending processing</option>
                <option value="review_required">Review required</option>
                <option value="failed">Failed</option>
              </select>
              <select aria-label="Filter by original availability" value={originalFilter} onChange={e => {setOriginalFilter(e.target.value); setPage(1);}} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm">
                <option value="all">Original: All</option>
                <option value="available">Original available</option>
                <option value="unavailable">Original unavailable</option>
              </select>
            </div>
            {!refreshing && !listError && <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-gray-600"><span>{filteredDocs.length} matching documents · Page {currentPage} of {pageCount}</span><div className="flex gap-2"><button type="button" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)} className="rounded-lg border px-3 py-1 disabled:opacity-40">Previous</button><button type="button" disabled={currentPage===pageCount} onClick={()=>setPage(currentPage+1)} className="rounded-lg border px-3 py-1 disabled:opacity-40">Next</button></div></div>}
            {!refreshing && !listError && docs.length > 0 && !filteredDocs.length && <p className="rounded-xl border bg-white p-6 text-sm text-gray-500">No matching documents.</p>}
            {!refreshing && !listError && !migrationReady && <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Existing public legacy references can be opened through a read-only recovery reader. Editing and indexing require the database upgrade. Index status is unverified; uploads, revisions, re-indexing and publication are paused until the database upgrade is complete.</div>}
            {listError ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{listError} <button type="button" onClick={loadDocs} className="font-bold underline">Retry</button></div> : refreshing && docs.length === 0 ? (
              <div role="status" aria-busy="true" className="space-y-3"><span className="text-sm text-gray-500">Loading knowledge documents…</span>{Array.from({length:5},(_,i)=><div key={i} className="h-20 rounded-2xl bg-gray-200 motion-safe:animate-pulse" />)}</div>
            ) : docs.length === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-gray-200 p-10 text-center text-gray-400">
                <BookOpen className="h-8 w-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm">No documents yet. Upload your first knowledge document.</p>
              </div>
            ) : (
              visibleDocs.map((doc) => {
                const badge = STATUS_BADGE[doc.status] ?? STATUS_BADGE.draft;
                return (
                  <div
                    key={doc.id}
                    className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex flex-col sm:flex-row items-start justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="h-9 w-9 bg-blue-50 rounded-xl flex items-center justify-center shrink-0">
                        <FileText className="h-4 w-4 text-blue-600" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-800 truncate">{doc.title}</p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${AUDIENCE_BADGE[doc.audience]}`}>
                            {doc.audience}
                          </span>
                          <span className="text-[10px] text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full font-medium">
                            {knowledgeCategoryLabel(doc.category, doc.title)}
                          </span>
                          <span className="text-[10px] text-gray-400 uppercase font-medium">
                            {doc.source_type || "legacy"}
                          </span>
                          {doc.original_available ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <FileCheck className="h-2.5 w-2.5" />
                              {doc.original_file?.mime_type === "application/pdf" ? "Original PDF available" : "Original file available"}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                              <FileX className="h-2.5 w-2.5" />
                              Original document unavailable
                            </span>
                          )}
                          <span className="text-[10px] text-gray-400">
                            {new Date(doc.created_at).toLocaleDateString()}
                          </span>
                        </div>
                        {doc.processing && <div role="status" className="mt-2 text-xs text-blue-700">Processing: {describeProcessingState(doc.processing.state)}{doc.processing.error_code ? " · "+doc.processing.error_code.replaceAll("_"," ").toLowerCase() : ""}</div>}
                        {doc.index && <div className="mt-2 text-xs text-gray-600" role="status">
                          {doc.index.indexed_chunks}/{doc.index.total_chunks} chunks indexed
                          {doc.index.failed_jobs > 0 ? " · Failed — retry" : doc.index.pending_jobs > 0 ? " · Pending / processing" : doc.index.indexed_chunks < doc.index.total_chunks ? " · Index needed" : doc.index.total_chunks === 0 ? " · No stored text" : " · Indexed"}
                          {doc.status === "active" && doc.index.approved_chunks < doc.index.total_chunks && " · Review required"}
                        </div>}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button type="button" disabled={uploading} onClick={() => openDocument(doc)}
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 px-2.5 py-2 text-xs font-medium text-gray-700 disabled:opacity-50" title="View summarized preview and original document">
                        <Eye className="h-3.5 w-3.5" /> View
                      </button>
                      <button type="button" disabled={!migrationReady || statusBusy !== null || !doc.index?.total_chunks} onClick={()=>retryIndex(doc.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-200 p-2 text-xs disabled:opacity-50">
                        <RefreshCw className={`h-3.5 w-3.5 ${statusBusy===doc.id?"animate-spin":""}`} /> Re-index
                      </button>
                      {doc.status === "active" && !!doc.index && doc.index.approved_chunks < doc.index.total_chunks && <button type="button" disabled={!migrationReady || statusBusy!==null} onClick={()=>updateStatus(doc.id,"active")} className="rounded-lg border p-2 text-xs">Review &amp; Activate</button>}
                      {doc.status === "active" ? (
                        <button
                          disabled={!migrationReady || statusBusy !== null}
                          onClick={() => updateStatus(doc.id, "archived")}
                          title="Archive"
                          className="h-8 w-8 rounded-lg bg-gray-50 hover:bg-gray-100 text-gray-500 flex items-center justify-center transition-all border border-gray-200"
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!migrationReady || statusBusy !== null}
                          onClick={() => updateStatus(doc.id, "active")}
                          title={doc.status === "draft" ? "Approve & Publish" : "Reactivate"}
                          className="inline-flex items-center gap-1 rounded-lg bg-green-50 hover:bg-green-100 text-green-700 px-2.5 py-2 text-xs font-medium transition-all border border-green-200 disabled:opacity-50"
                        >
                          <CheckCircle className="h-3.5 w-3.5" />
                          {doc.status === "draft" ? "Approve & Publish" : "Reactivate"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ── AUDIT LOG TAB ─────────────────────────────────────────────────── */}
      {activeTab === "audit" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-gray-800">AI Audit Logs — Latest 50 saved interactions</h2>
              <p className="mt-1 text-xs text-gray-500" role="status">{auditLoading ? "Refreshing…" : auditLastUpdated ? "Last refreshed: " + pht(auditLastUpdated) + " PHT" : "Not yet refreshed"} · Updates every 15 seconds while visible</p>
            </div>
            <button type="button" onClick={()=>void loadAuditLogs()} disabled={auditLoading} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium disabled:opacity-50"><RefreshCw className="mr-1 inline h-3 w-3"/> Refresh logs</button>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" aria-pressed={!auditReviewOnly} onClick={()=>setAuditReviewOnly(false)} className="rounded-lg border px-3 py-2 text-xs font-medium">All saved ({auditLogs.length})</button>
              <button type="button" aria-pressed={auditReviewOnly} onClick={()=>setAuditReviewOnly(true)} className="rounded-lg border px-3 py-2 text-xs font-medium">Needs review ({reviewCount})</button>
            </div>
            <p className="text-xs text-gray-500">Use flagged or fallback responses to identify knowledge gaps. Review and anonymize recurring questions before publishing approved FAQ answers. Chat logs are not training data and are never automatically published. Only successfully persisted audit records appear here. Some questions are saved as privacy-protected categories; public ordinance questions and verified form navigation may be shown directly. Local offline and emergency guidance are intentionally not audited as ordinary conversations.</p>
            <p className="text-xs text-gray-500">Latest saved interaction: {auditLogs[0]?.created_at ? pht(auditLogs[0].created_at) + " PHT" : "None recorded"} · Latency measured for {measuredAudits.length} of {auditLogs.length} records.</p>
          </div>
          {auditError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{auditError}</p>}
          {auditLoading && auditLogs.length === 0 ? <div role="status" className="space-y-3"><p>Loading AI audit logs…</p>{Array.from({length: 4}, (_, i) => <div key={i} className="h-20 rounded-xl bg-gray-200 motion-safe:animate-pulse" />)}</div> : auditLogs.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-gray-200 p-10 text-center text-gray-400">
              <Eye className="h-8 w-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm">No audit logs yet. They appear after residents chat with the AI.</p>
            </div>
          ) : displayedAuditLogs.length === 0 ? (
            <p className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-500">No saved interactions match this review filter.</p>
          ) : (
            displayedAuditLogs.map((log) => (
              <div
                key={log.id}
                className={`bg-white rounded-2xl border shadow-sm p-4 space-y-2 ${
                  log.flagged ? "border-red-200 bg-red-50/30" : "border-gray-100"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {log.flagged && (
                      <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 bg-red-100 text-red-700 text-[10px] font-bold rounded-full border border-red-200">
                        <AlertTriangle className="h-2.5 w-2.5" /> FLAGGED
                      </span>
                    )}
                    <p className="text-xs font-semibold text-gray-700 truncate">
                      {isPrivateAuditCategory(log.query_text) ? "Privacy-protected category: " : "Q: "}{log.query_text}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[10px] text-gray-400">
                    <Clock className="h-3 w-3" />
                    {typeof log.latency_ms === "number" && log.latency_ms > 0 ? `${log.latency_ms}ms` : "Not measured"}
                    <span>{log.created_at ? pht(log.created_at) + " PHT" : "Unknown time"}</span>
                  </div>
                </div>
                <p className="text-xs text-gray-500">Source / model: {log.model_used || "Unknown"}</p>
                <details className="text-xs text-gray-600">
                  <summary className="cursor-pointer font-medium">View full saved question and answer</summary>
                  <p className="mt-2 whitespace-pre-wrap break-words">{isPrivateAuditCategory(log.query_text) ? "Privacy-protected category: " : "Q: "}{log.query_text}</p>
                  <p className="mt-2 whitespace-pre-wrap break-words">A: {log.response_text}</p>
                </details>
                <button type="button" onClick={beginAuditDraft} disabled={uploading || fileReading || !!auditError} className="rounded-lg border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700 disabled:opacity-50">Create verified FAQ draft</button>
                {log.flagged && log.flag_reason && (
                  <p className="text-[10px] text-red-600 font-medium bg-red-100 px-2 py-1 rounded-lg flex items-center gap-1">
                    <AlertTriangle className="h-3 w-3 shrink-0" />
                    <span>{log.flag_reason}</span>
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}
      {viewing && (() => {
        const badge = STATUS_BADGE[viewing.status] ?? STATUS_BADGE.draft;
        const indexMeta = describeIndexStatus(viewing);
        const hasOriginalPdf = Boolean(viewing.original_available && viewing.original_file?.mime_type === "application/pdf");
        const hasAnyOriginal = Boolean(viewing.original_available && viewing.original_file);
        const originalUrl = "/api/documents/knowledge-original?id=" + encodeURIComponent(viewing.id);
        const downloadUrl = originalUrl + "&download=1";
        return (
          <div role="dialog" aria-modal="true" aria-label={viewing.title} className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-5" onClick={closeViewer}>
            <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-white shadow-2xl overflow-hidden" onClick={event => event.stopPropagation()}>
              {/* Modal Header */}
              <div className="flex items-start justify-between gap-4 border-b border-gray-100 px-6 py-4">
                <div className="min-w-0 space-y-1.5">
                  <h2 className="text-lg font-bold text-gray-900 leading-snug">{viewing.title}</h2>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${badge.cls}`}>{badge.label}</span>
                    <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${AUDIENCE_BADGE[viewing.audience]}`}>{viewing.audience}</span>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-700">{knowledgeCategoryLabel(viewing.category, viewing.title)}</span>
                    <span className="text-[11px] uppercase font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{viewing.source_type || "legacy"}</span>
                    <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${indexMeta.tone}`}>{indexMeta.label}</span>
                    {viewing.status === "active" && viewing.index && viewing.index.approved_chunks < viewing.index.total_chunks && (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">Review required</span>
                    )}
                    {hasOriginalPdf ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <FileCheck className="h-3 w-3" /> Original PDF available
                      </span>
                    ) : hasAnyOriginal ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <FileCheck className="h-3 w-3" /> Original file available ({viewing.original_file?.filename})
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                        <FileX className="h-3 w-3" /> Original document unavailable
                      </span>
                    )}
                  </div>
                </div>
                <button type="button" autoFocus aria-label="Close document" onClick={closeViewer} className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-800">
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="flex-1 overflow-auto px-6 py-4 space-y-4">
                {viewing.source_reference && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                    <span className="font-semibold text-slate-700">Official Source:</span>
                    {/^https?:\/\//i.test(viewing.source_reference) ? (
                      <a href={viewing.source_reference} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-blue-700 hover:underline break-all">
                        {viewing.source_reference} <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ) : (
                      <span className="break-all">{viewing.source_reference}</span>
                    )}
                  </div>
                )}

                {!hasAnyOriginal && (
                  <div role="status" className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">Original document unavailable</p>
                      <p className="mt-0.5 text-amber-900">
                        This legacy record currently contains summarized knowledge text only. The official original PDF has not been attached yet and is queued for source recovery. Original PDF viewing, printing, and downloading are disabled until the verified source file is linked.
                      </p>
                    </div>
                  </div>
                )}

                {showOriginalPdf && hasOriginalPdf ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-blue-50 border border-blue-200 px-3.5 py-2 text-xs text-blue-900">
                      <span className="font-medium">Viewing Original Official PDF — {viewing.original_file?.filename}</span>
                      <div className="flex items-center gap-3">
                        <a href={originalUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline">
                          <ExternalLink className="h-3.5 w-3.5" /> Full screen
                        </a>
                        <button type="button" onClick={() => setShowOriginalPdf(false)} className="font-semibold text-blue-700 hover:underline">
                          Back to summary
                        </button>
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-100 overflow-hidden h-[58vh] min-h-[420px]">
                      <iframe
                        title={`Original PDF: ${viewing.title}`}
                        src={originalUrl}
                        className="h-full w-full border-0 bg-white"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span className="font-medium text-slate-700">
                        Summarized Knowledge Preview — stored summary for fast reference (not the original official document)
                      </span>
                      {viewing.index && (
                        <span className="text-slate-500">
                          {viewing.index.total_chunks} stored {viewing.index.total_chunks === 1 ? "chunk" : "chunks"} · {viewing.index.indexed_chunks} searchable
                        </span>
                      )}
                    </div>
                    <div className="rounded-xl bg-slate-100 p-3 sm:p-6">
                      <article className="mx-auto min-h-[320px] max-w-[794px] rounded-sm bg-white p-6 text-slate-900 shadow-sm sm:p-10">
                        <p className="border-b border-slate-200 pb-3 text-xs font-semibold uppercase tracking-widest text-slate-500">
                          Barangay Knowledge Summary · {knowledgeCategoryLabel(viewing.category, viewing.title)}
                        </p>
                        <h3 className="mt-5 text-xl font-semibold leading-tight text-slate-900">{viewing.title}</h3>
                        {viewLoading && !viewing.summary ? (
                          <div role="status" aria-busy="true" className="mt-6 space-y-3">
                            <p className="text-xs text-slate-500">Loading stored summary…</p>
                            <div className="h-4 w-5/6 rounded bg-slate-200 motion-safe:animate-pulse" />
                            <div className="h-4 w-full rounded bg-slate-200 motion-safe:animate-pulse" />
                            <div className="h-4 w-4/6 rounded bg-slate-200 motion-safe:animate-pulse" />
                          </div>
                        ) : viewError && !viewing.summary ? (
                          <div role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 space-y-2">
                            <p>{viewError}</p>
                            <button type="button" onClick={() => { summaryCacheRef.current.delete(viewing.id); const match = docs.find(d => d.id === viewing.id); if (match) void openDocument(match); }} className="font-semibold underline">
                              Retry loading summary
                            </button>
                          </div>
                        ) : (
                          <div className="mt-6 whitespace-pre-wrap break-words font-serif text-base leading-relaxed text-slate-800">
                            {viewing.summary || "No stored summary is available for this document yet."}
                          </div>
                        )}
                      </article>
                    </div>
                  </div>
                )}

                {viewerNotice && (
                  <p role="status" className="text-xs text-blue-700 bg-blue-50 border border-blue-200 rounded-xl px-3 py-2">
                    {viewerNotice}
                  </p>
                )}
              </div>

              {/* Modal Footer — Read-only Original PDF & Summary Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 bg-gray-50/70 px-6 py-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!hasOriginalPdf}
                    onClick={() => setShowOriginalPdf(v => !v)}
                    title={hasOriginalPdf ? "View the actual original official PDF document" : "Original PDF unavailable for this record"}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-gray-200 disabled:text-gray-400 px-4 py-2 text-sm font-medium text-white transition-colors"
                  >
                    <Eye className="h-4 w-4" />
                    {showOriginalPdf ? "View Summary" : "View Original PDF"}
                  </button>
                  <button
                    type="button"
                    disabled={!hasOriginalPdf || printingPdf}
                    onClick={() => printOriginalPdf(viewing)}
                    title={hasOriginalPdf ? "Print the complete original PDF document" : "Original PDF unavailable — cannot print reconstructed text as original"}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-45 px-4 py-2 text-sm font-medium text-gray-700 transition-colors"
                  >
                    <Printer className="h-4 w-4" />
                    {printingPdf ? "Preparing PDF…" : "Print PDF"}
                  </button>
                  {hasAnyOriginal ? (
                    <a
                      href={downloadUrl}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 px-4 py-2 text-sm font-medium text-gray-700 transition-colors"
                    >
                      <Download className="h-4 w-4" />
                      {hasOriginalPdf ? "Download Original PDF" : "Download Original File"}
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      title="Original document unavailable"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-100 px-4 py-2 text-sm font-medium text-gray-400 cursor-not-allowed"
                    >
                      <Download className="h-4 w-4" />
                      Download Original PDF
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={closeViewer}
                  className="rounded-lg border border-gray-300 bg-white hover:bg-gray-50 px-4 py-2 text-sm font-medium text-gray-700"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── ADD KNOWLEDGE DOCUMENT MODAL ───────────────────────────────────── */}
      {showUpload && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-knowledge-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-5"
          onClick={requestCloseUploadModal}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white shadow-2xl overflow-hidden"
            onClick={event => event.stopPropagation()}
          >
            {/* Sticky Modal Header */}
            <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Upload className="h-4 w-4" />
                </div>
                <div>
                  <h2 id="add-knowledge-modal-title" className="text-base font-bold text-gray-900">
                    {auditDraft ? "Create Verified FAQ Draft" : "Add Knowledge Document"}
                  </h2>
                  <p className="text-xs text-gray-500">
                    Upload an official document (.pdf, .docx, .txt, .md) or enter verified text
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close Add Knowledge Document modal"
                onClick={requestCloseUploadModal}
                className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable Modal Form Body */}
            <form id="add-knowledge-form" onSubmit={handleUpload} className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
              {auditDraft && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-3.5 text-xs text-blue-900 space-y-2">
                  <p>Write a general question and a verified answer using an official barangay or city source. No resident conversation or AI answer is copied. This remains a draft until indexing and separate approval.</p>
                  <label className="flex items-start gap-2">
                    <input type="checkbox" checked={auditDraftVerified} onChange={e => setAuditDraftVerified(e.target.checked)} className="mt-0.5" />
                    I verified the official source and removed names, contact details, IDs, addresses and other private resident information.
                  </label>
                  <button type="button" onClick={clearForm} className="font-bold underline">Cancel FAQ draft</button>
                  {!migrationReady && <p>Saving is unavailable until the knowledge database upgrade is complete.</p>}
                </div>
              )}

              {/* Drag-and-drop File Upload Area */}
              <div>
                <label className="text-xs font-semibold text-gray-700 mb-1.5 block">
                  Document File (PDF, DOCX, TXT, MD)
                </label>
                <div
                  onDragOver={e => { e.preventDefault(); if (!uploading && !fileReading) setDragActive(true); }}
                  onDragLeave={e => { e.preventDefault(); setDragActive(false); }}
                  onDrop={e => {
                    e.preventDefault();
                    setDragActive(false);
                    if (!uploading && !fileReading) void selectUploadFile(e.dataTransfer.files?.[0]);
                  }}
                  className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
                    dragActive ? "border-blue-500 bg-blue-50" : "border-gray-200 bg-gray-50/60 hover:border-blue-300"
                  }`}
                >
                  <Upload className="h-6 w-6 mx-auto text-blue-500 mb-1.5" />
                  <p className="text-xs font-medium text-gray-700">
                    Drag and drop a verified source file here, or choose from your computer
                  </p>
                  <p className="text-[11px] text-gray-400 mt-0.5">
                    Supports PDF, DOCX, TXT, MD, or official HTML (max 10 MB)
                  </p>
                  <div className="mt-3">
                    <input
                      ref={fileRef}
                      type="file"
                      accept=".txt,.md,.pdf,.docx,.html"
                      disabled={fileReading || uploading}
                      onChange={handleFileChange}
                      aria-label="Upload knowledge document file"
                      className="text-xs text-gray-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-blue-600 file:text-white file:font-semibold file:text-xs hover:file:bg-blue-700"
                    />
                  </div>
                </div>
                {fileReading && <p role="status" className="mt-2 text-xs text-blue-600">Validating selected file…</p>}
                {originalFile && (
                  <div role="status" className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileCheck className="h-4 w-4 text-blue-600 shrink-0" />
                      <span className="font-semibold truncate">{originalFile.name}</span>
                      <span className="text-blue-700 shrink-0">({formatFileSize(originalFile.size)} · {sourceType.toUpperCase()})</span>
                    </div>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => { setOriginalFile(null); if (fileRef.current) fileRef.current.value = ""; }}
                      className="text-xs font-semibold text-blue-700 hover:underline disabled:opacity-40"
                    >
                      Remove file
                    </button>
                  </div>
                )}
                {originalFile && (
                  <p className="mt-1 text-[11px] text-gray-500">
                    Original file bytes will be preserved. The server will extract text, run OCR if required, generate a summary, and index it — manual text input is not required.
                  </p>
                )}
              </div>

              {/* Document Title */}
              <div>
                <label htmlFor="knowledge-title" className="text-xs font-semibold text-gray-700 mb-1 block">Document Title *</label>
                <input
                  ref={titleInputRef}
                  id="knowledge-title"
                  value={title}
                  onChange={e => {
                    const next = e.target.value;
                    setTitle(next);
                    if (docCategory === "other") {
                      const detected = knowledgeCategory(next);
                      if (detected !== "other") setDocCategory(detected);
                    }
                  }}
                  placeholder="e.g. RA 9994 — Expanded Senior Citizens Act"
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Category, Audience, Type */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="knowledge-category" className="text-xs font-semibold text-gray-700 mb-1 block">Document Category</label>
                  <select
                    id="knowledge-category"
                    value={docCategory}
                    onChange={e => setDocCategory(e.target.value)}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                  >
                    {KNOWLEDGE_CATEGORIES.map(([key, label]) => (
                      <option key={key} value={key}>{label}</option>
                    ))}
                    <option value="other">Other / General Reference</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="knowledge-audience" className="text-xs font-semibold text-gray-700 mb-1 block">Audience</label>
                  <select
                    id="knowledge-audience"
                    value={audience}
                    onChange={e => setAudience(e.target.value as "public" | "staff" | "admin")}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                  >
                    <option value="public">Public</option>
                    <option value="staff">Staff</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="knowledge-type" className="text-xs font-semibold text-gray-700 mb-1 block">Document Type</label>
                  <select
                    id="knowledge-type"
                    value={sourceType}
                    disabled={Boolean(originalFile)}
                    onChange={e => setSourceType(e.target.value as "txt" | "md" | "manual" | "pdf" | "docx" | "html")}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-gray-100"
                  >
                    <option value="pdf">PDF</option>
                    <option value="docx">Word (.docx)</option>
                    <option value="txt">Plain Text (.txt)</option>
                    <option value="md">Markdown (.md)</option>
                    <option value="manual">Manual Entry</option>
                    <option value="html">Official HTML</option>
                  </select>
                </div>
              </div>

              {/* Source URL / Reference */}
              <div>
                <label htmlFor="knowledge-source" className="text-xs font-semibold text-gray-700 block mb-1">Source URL or Reference</label>
                <input
                  id="knowledge-source"
                  value={sourceReference}
                  onChange={event => setSourceReference(event.target.value)}
                  maxLength={1000}
                  placeholder="https://officialgazette.gov.ph/... or official issuance reference"
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Description / Summary */}
              <div>
                <label htmlFor="knowledge-description" className="text-xs font-semibold text-gray-700 block mb-1">Description / Stored Summary (optional)</label>
                <textarea
                  id="knowledge-description"
                  value={description}
                  onChange={event => setDescription(event.target.value)}
                  maxLength={2000}
                  rows={2}
                  placeholder="Short readable summary for instant preview (auto-generated during ingestion if left blank)"
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Optional Manual Text Input */}
              {!originalFile && (
                <div>
                  <label htmlFor="knowledge-manual-text" className="text-xs font-semibold text-gray-700 mb-1 block">
                    Manual Text Content (optional when uploading a file)
                  </label>
                  <textarea
                    id="knowledge-manual-text"
                    value={textContent}
                    onChange={e => setTextContent(e.target.value)}
                    rows={5}
                    placeholder="Paste verified barangay policy or FAQ text when no file is uploaded..."
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                  />
                </div>
              )}

              {/* Source Verification Confirmation */}
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                Authorized approvers (Super Admin / Barangay Captain) who enter a Source Reference and check the confirmation below will auto-publish verified local Barangay or official government documents once extraction and Gemini indexing finish cleanly. Regular Staff uploads, scanned/warning PDFs, and incomplete indexes remain protected as Draft until approved.
              </div>
              {!auditDraft && audience === "public" && (
                <label className="flex items-start gap-2 rounded-xl border border-gray-200 p-3 text-xs text-gray-700">
                  <input type="checkbox" checked={autoPublishReviewed} onChange={e => setAutoPublishReviewed(e.target.checked)} className="mt-0.5" />
                  I verified the official source, jurisdiction, accuracy and public-release permission; no private resident information is included. Auto-publish to Active after clean extraction and indexing (requires Approve permission and a Source Reference).
                </label>
              )}

              {/* Actual Backend Processing Status Pipeline (no fake percentages) */}
              {(uploading || effectiveUploadStage !== "idle") && (
                <div role="status" className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-blue-900">Actual Processing Status</p>
                    {!uploading && activeUploadDocId && (
                      <span className="text-[11px] text-blue-700">Running in background — safe to close modal</span>
                    )}
                  </div>
                  <ol className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[11px]">
                    {UPLOAD_PIPELINE_STEPS.map((step, idx) => {
                      const activeIdx = UPLOAD_PIPELINE_STEPS.findIndex(s => s.key === effectiveUploadStage);
                      const isDone = activeIdx > idx || (effectiveUploadStage === "ready" && idx === UPLOAD_PIPELINE_STEPS.length - 1);
                      const isCurrent = activeIdx === idx && effectiveUploadStage !== "ready";
                      return (
                        <li
                          key={step.key}
                          className={`rounded-lg px-2 py-1 border ${
                            isDone
                              ? "bg-green-50 border-green-200 text-green-800 font-medium"
                              : isCurrent
                              ? "bg-blue-100 border-blue-300 text-blue-900 font-semibold"
                              : "bg-white border-gray-200 text-gray-400"
                          }`}
                        >
                          {step.label}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}

              {uploadError && (
                <div role="alert" className="flex items-center gap-2 text-xs text-red-600 bg-red-50 rounded-xl px-3 py-2 border border-red-200">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  {uploadError}
                </div>
              )}
              {uploadSuccess && (
                <div role="status" className="flex items-center gap-2 text-xs text-green-700 bg-green-50 rounded-xl px-3 py-2 border border-green-200">
                  <CheckCircle className="h-3.5 w-3.5 shrink-0" />
                  {uploadSuccess}
                </div>
              )}
            </form>

            {/* Sticky Modal Footer */}
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-gray-100 bg-gray-50/80 px-6 py-3.5">
              <button
                type="button"
                onClick={requestCloseUploadModal}
                className="rounded-xl border border-gray-300 bg-white hover:bg-gray-50 px-4 py-2 text-sm font-medium text-gray-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="add-knowledge-form"
                disabled={!migrationReady || uploading || fileReading || refreshing || (auditDraft && (!auditDraftVerified || !sourceReference.trim()))}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition-all shadow-sm inline-flex items-center justify-center gap-2"
              >
                {uploading ? (
                  <><RefreshCw className="h-4 w-4 animate-spin" /> Processing…</>
                ) : (
                  <><Upload className="h-4 w-4" /> {"Upload, Verify & Index"}</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
