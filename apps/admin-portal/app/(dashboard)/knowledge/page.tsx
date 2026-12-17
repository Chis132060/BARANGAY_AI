"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  Upload, FileText, CheckCircle, Clock, Archive,
  Trash2, RefreshCw, Eye, AlertTriangle, BookOpen,
  BarChart2, X, Pencil, Download,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { createKnowledgeWord } from "./word-export";
import { resumeOriginalUpload, createOriginalFileUpload, finalizeOriginalFileUpload, listKnowledgeDocuments, viewKnowledgeDocument, openKnowledgeDocument, saveKnowledgeDraft, setKnowledgeDocumentStatus, retryKnowledgeIndex } from "./actions";

// ── Types ─────────────────────────────────────────────────────────────────────

interface KnowledgeDoc {
  id: string;
  title: string;
  source_type: string;
  audience: "public" | "staff" | "admin";
  status: "active" | "draft" | "archived";
  created_at: string;
  category?: string|null;
  chunk_count?: number;
  processing?: {state:string;error_code:string|null} | null;
  index?: {total_chunks:number;indexed_chunks:number;pending_jobs:number;failed_jobs:number;approved_chunks:number} | null;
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

export default function KnowledgePage() {
  const supabase = useMemo(() => createClient(), []);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [showUpload, setShowUpload] = useState(false);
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
  const [revisionOf, setRevisionOf] = useState<string | undefined>();
  const [viewing, setViewing] = useState<Awaited<ReturnType<typeof viewKnowledgeDocument>> | null>(null);
  const [openingDoc, setOpeningDoc] = useState<string | null>(null);
  const [exportError, setExportError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [statusBusy, setStatusBusy] = useState<string | null>(null);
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
  const [autoPublishReviewed,setAutoPublishReviewed] = useState(false);
  const [audience, setAudience] = useState<"public" | "staff" | "admin">("public");
  const [sourceType, setSourceType] = useState<"txt" | "md" | "manual" | "pdf" | "docx" | "html">("txt");
  const [textContent, setTextContent] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const [originalFile, setOriginalFile] = useState<File | null>(null);

  // ── Data loading ─────────────────────────────────────────────────────────

  const loadDocs = useCallback(async () => {
    setRefreshing(true);
    setListError("");
    try {
      const result = await listKnowledgeDocuments();
      setDocs(result.documents as KnowledgeDoc[]);
      setMigrationReady(result.migrationReady);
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
  useEffect(()=>{if(!processingPending || activeTab!=="docs") return; const timer=window.setInterval(()=>{void loadDocs();},15000); return ()=>window.clearInterval(timer);},[processingPending,activeTab,loadDocs]);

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

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOriginalFile(null);
    setFileReading(true);
    setUploadError("");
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
      if (!title) setTitle(file.name.replace(/\.[^.]+$/, ""));
      setSourceType(ext as "txt" | "md" | "pdf" | "docx" | "html");
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Could not read this file.");
      if (fileRef.current) fileRef.current.value = "";
    } finally { setFileReading(false); }
  };

  const clearForm = () => {
    setOriginalFile(null);
    setTitle(""); setDescription(""); setSourceReference(""); setTextContent(""); setSourceType("txt"); setAudience("public");
    setRevisionOf(undefined); setAutoPublishReviewed(false);
    setAuditDraft(false); setAuditDraftVerified(false);
    if (fileRef.current) fileRef.current.value = "";
  };

  // Start with a blank, human-authored FAQ. Never copy a resident message, response, or audit ID into knowledge.
  const beginAuditDraft = () => {
    if (uploading || fileReading || openingDoc !== null) return;
    if ((title.trim() || textContent.trim() || description.trim() || sourceReference.trim()) && !window.confirm("Discard the unsaved document and start a verified FAQ draft?")) return;
    clearForm();
    setSourceType("manual"); setAudience("staff");
    setAuditDraft(true); setUploadError(""); setUploadSuccess("");
    setActiveTab("docs");
    setShowUpload(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openDocument = async (id: string, edit: boolean) => {
    if (edit && !migrationReady) return;
    setOpeningDoc(id); setUploadError(""); setUploadSuccess(""); setExportError("");
    try {
      const result = await openKnowledgeDocument(id);
      if (!result.ok) { setUploadError(result.error); return; }
      const doc = result.document;
      if (!edit) { setViewing(doc); return; }
      setAuditDraft(false); setAuditDraftVerified(false);
      setShowUpload(true);
      setRevisionOf(doc.id);
      setTitle(doc.title);
      setDescription(doc.description || "");
      setSourceReference(doc.source_reference || "");
      setAudience(doc.audience as "public" | "staff" | "admin");
      setSourceType("manual");
      setOriginalFile(null);
      setTextContent(doc.text);
      if (fileRef.current) fileRef.current.value = "";
      setViewing(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Could not open document.");
    } finally { setOpeningDoc(null); }
  };

  const downloadWord = async () => {
    if (!viewing?.text || exporting) return;
    setExportError(""); setExporting(true);
    try {
      const data = await createKnowledgeWord(viewing);
      const url = URL.createObjectURL(new Blob([data], {type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"}));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = (viewing.title.replace(/[^\p{L}\p{N} ._-]/gu,"_").slice(0,100) || "knowledge") + ".docx";
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setExportError("The Word copy could not be generated. Please retry."); }
    finally { setExporting(false); }
  };

  const printDocument = () => {
    if (!viewing?.text) return;
    const popup = window.open("", "_blank", "width=900,height=800");
    if (!popup) { setExportError("Allow pop-ups to open the printable document."); return; }
    popup.opener = null;
    const d = popup.document;
    d.title = viewing.title;
    const style = d.createElement("style");
    style.textContent = "@page{size:A4;margin:20mm}body{margin:32px auto;max-width:760px;padding:24px;color:#172033;font:16px/1.65 Georgia,serif}h1{font:700 24px/1.3 Arial,sans-serif}p.notice{font:12px/1.5 Arial,sans-serif;color:#475569;border-bottom:1px solid #cbd5e1;padding-bottom:12px}article{white-space:pre-wrap;overflow-wrap:anywhere}button{font:14px Arial;padding:10px;margin-bottom:16px}@media print{body{margin:0;padding:0;max-width:none}button{display:none}}";
    d.head.appendChild(style);
    const button = d.createElement("button"); button.textContent = "Print / Save as PDF"; button.addEventListener("click",()=>popup.print());
    const title = d.createElement("h1"); title.textContent = viewing.title;
    const notice = d.createElement("p"); notice.className="notice"; notice.textContent = viewing.reconstructed ? "Reconstructed stored knowledge text — not the original signed or uploaded document." : "Saved extracted knowledge text — not the original uploaded document.";
    const content = d.createElement("article"); content.textContent = viewing.text;
    d.body.replaceChildren(button,title,notice,content);
    if (viewing.source_reference) { const source = d.createElement("p"); source.textContent = "Source: " + viewing.source_reference; d.body.appendChild(source); }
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
    try {
      const input = { title, audience, sourceType: originalFile ? sourceType : "manual" as const, text: textContent, revisionOf, description, sourceReference, autoPublishReviewed: !auditDraft && autoPublishReviewed };
      let result: Awaited<ReturnType<typeof saveKnowledgeDraft>> | Awaited<ReturnType<typeof finalizeOriginalFileUpload>>;
      if (originalFile) {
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
          result={id:pending!,chunksCreated:0,publication:"active"};
        } else if(previous?.state==="stored"){
          result=await finalizeOriginalFileUpload(pending!,textContent,originalFile.name,input.autoPublishReviewed,digest);
        } else {
          const draft=previous ?? await createOriginalFileUpload(input,originalFile.name);
          try { sessionStorage.setItem(key,draft.id); } catch { /* storage disabled */ }
          const {error} = await supabase.storage.from("knowledge-originals").uploadToSignedUrl(draft.path,draft.token,originalFile,{contentType:draft.mime});
          if(error) throw new Error("Upload interrupted. Retry with the same file and details to resume.");
          result = await finalizeOriginalFileUpload(draft.id,textContent,originalFile.name,input.autoPublishReviewed,digest);
        }
        try { sessionStorage.removeItem(key); } catch { /* storage disabled */ }
      } else {
        result = await saveKnowledgeDraft(input);
      }
      setUploadSuccess(result.publication==="active" ? "Verified upload activated — available to Ate Sora's resident knowledge search." :
        result.publication==="processing" ? "Original stored and queued for background extraction and indexing. You may leave this page." :
        result.publication==="pending_index" ? "Source review saved. Indexing is incomplete; re-indexing will retry automatic activation." :
        `Stored — ${result.chunksCreated} text chunks. Approval or source review is still required.` +
        (revisionOf ? " The original remains unchanged until the indexed revision is approved." : ""));
      clearForm();
    } catch (error) {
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
      setUploadSuccess(status === "active" ? "Document activated." : "Document archived.");
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Could not update status.");
    } finally { setStatusBusy(null); void loadDocs(); }
  };

  const retryIndex = async (id: string) => {
    if (!migrationReady) return;
    setStatusBusy(id); setUploadError(""); setUploadSuccess("");
    try {
      const result=await retryKnowledgeIndex(id);
      setUploadSuccess(result.publication==="active"?"Document active. Check the actual index status.":"Indexing batch attempted. Check the updated progress; retry if work remains.");
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Indexing retry failed.");
    } finally { setStatusBusy(null); void loadDocs(); }
  };

  // ── Stats ─────────────────────────────────────────────────────────────────

  const filteredDocs = useMemo(() => docs.filter(doc => (categoryFilter === "all" || (doc.category ? doc.category === categoryFilter : knowledgeCategory(doc.title) === categoryFilter)) && (statusFilter === "all" || doc.status === statusFilter) && `${doc.title} ${doc.source_type} ${doc.audience}`.toLowerCase().includes(search.trim().toLowerCase())), [docs, search, statusFilter, categoryFilter]);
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
    active: docs.filter((d) => d.status === "active").length,
    indexed: docs.filter(d=>d.index && d.index.total_chunks>0 && d.index.indexed_chunks===d.index.total_chunks && !d.index.failed_jobs && !d.index.pending_jobs).length,
    indexUnknown: docs.filter(d=>!d.index).length,
    failed: docs.filter(d=>(d.index?.failed_jobs??0)>0).length,
    review: docs.filter(d=>d.status==="draft" || (d.status==="active" && d.index && d.index.approved_chunks<d.index.total_chunks)).length,
    flagged: auditLogs.filter((l) => l.flagged).length,
    avgLatency: measuredAudits.length
      ? Math.round(measuredAudits.reduce((a, l) => a + (l.latency_ms ?? 0), 0) / measuredAudits.length)
      : null,
  };

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50 p-6 space-y-6">

      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-blue-600" />
            Knowledge Management
          </h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Upload and manage AI knowledge documents · Monitor audit logs
          </p>
        </div>
        <button
          onClick={() => { loadDocs(); loadAuditLogs(); }}
          className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-50 transition-all shadow-sm"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Total Docs", value: listError || refreshing ? "—" : stats.total, icon: FileText, color: "text-blue-600 bg-blue-50" },
          { label: "Active Docs", value: listError || refreshing ? "—" : stats.active, icon: CheckCircle, color: "text-green-600 bg-green-50" },
          { label: "Fully indexed (known)", value: listError || refreshing ? "—" : stats.indexed, icon: BookOpen, color: "text-green-600 bg-green-50" },
          { label: "Index status unknown", value: listError || refreshing ? "—" : stats.indexUnknown, icon: Clock, color: "text-gray-600 bg-gray-100" },
          { label: "Review needed", value: listError || refreshing ? "—" : stats.review, icon: AlertTriangle, color: "text-amber-600 bg-amber-50" },
          { label: "Index failures", value: listError || refreshing ? "—" : stats.failed, icon: AlertTriangle, color: "text-red-600 bg-red-50" },
          { label: "Flagged (last 50)", value: auditError || (auditLoading && !auditLastUpdated) ? "—" : stats.flagged, icon: AlertTriangle, color: "text-red-600 bg-red-50" },
          { label: "Avg Latency", value: auditError || stats.avgLatency === null ? "—" : `${stats.avgLatency}ms`, icon: BarChart2, color: "text-purple-600 bg-purple-50" },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex items-center gap-3">
            <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${color}`}>
              <Icon className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs text-gray-500">{label}</p>
              <p className="text-xl font-bold text-gray-900">{value}</p>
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

      {/* ── DOCS TAB ───────────────────────────────────────────────────────── */}
      {activeTab === "docs" && (
        <div className="space-y-5">

          {/* Upload form */}
          <div hidden={!showUpload}>
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
              <h2 className="text-sm font-bold text-gray-800 flex items-center gap-2">
                <Upload className="h-4 w-4 text-blue-500" /> {revisionOf ? "Edit Knowledge Document — New Draft Revision" : auditDraft ? "Create Verified FAQ Draft" : "Upload Knowledge Document"}
              </h2>

              <form onSubmit={handleUpload} className="space-y-3">
                {auditDraft && <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900 space-y-2">
                  <p>Write a general question and a verified answer using an official barangay or city source. No resident conversation or AI answer is copied. This remains a draft until indexing and separate approval.</p>
                  <label className="flex items-start gap-2"><input type="checkbox" checked={auditDraftVerified} onChange={e=>setAuditDraftVerified(e.target.checked)} className="mt-0.5" /> I verified the official source and removed names, contact details, IDs, addresses and other private resident information.</label>
                  <button type="button" onClick={clearForm} className="font-bold underline">Cancel FAQ draft</button>
                  {!migrationReady && <p>Saving is unavailable until the knowledge database upgrade is complete.</p>}
                </div>}
                {revisionOf && <div className="rounded-lg bg-blue-50 p-3 text-xs text-blue-800">Editing creates a new private draft, preserving the original until you approve the revision. <button type="button" onClick={clearForm} className="ml-2 font-bold underline">Cancel edit</button></div>}
                <div>
                  <label htmlFor="knowledge-title" className="text-xs font-semibold text-gray-600 mb-1 block">Document Title *</label>
                  <input
                    id="knowledge-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Barangay Clearance Guidelines"
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label htmlFor="knowledge-description" className="text-xs font-semibold text-gray-600 block mb-1">Description</label>
                  <textarea id="knowledge-description" value={description} onChange={event=>setDescription(event.target.value)} maxLength={2000} rows={2} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"/>
                </div>
                <div>
                  <label htmlFor="knowledge-source" className="text-xs font-semibold text-gray-600 block mb-1">Source URL or reference</label>
                  <input id="knowledge-source" value={sourceReference} onChange={event=>setSourceReference(event.target.value)} maxLength={1000} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"/>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs font-semibold text-gray-600 mb-1 block">Audience</label>
                    <select
                      value={audience}
                      onChange={(e) => setAudience(e.target.value as any)}
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                    >
                      <option value="public">Public</option>
                      <option value="staff">Staff</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600 mb-1 block">Type</label>
                    <select
                      value={sourceType}
                      disabled={Boolean(originalFile)}
                      onChange={(e) => setSourceType(e.target.value as any)}
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                    >
                      <option value="txt">Plain Text</option>
                      <option value="md">Markdown</option>
                      <option value="manual">Manual Entry</option>
                      <option value="pdf">PDF</option>
                      <option value="docx">Word (.docx)</option>
                      <option value="html">Official HTML</option>
                    </select>
                  </div>
                </div>

                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                  Public uploads matching a published verified source can activate automatically after indexing. For a new source, an authorized approver can confirm the source in this same upload. Private documents, revisions, and incomplete indexes remain protected. Signed ordinances still require the official policy registry and correct jurisdiction.
                </div>
                {!revisionOf && !auditDraft && audience==="public" && <label className="flex items-start gap-2 rounded-lg border border-gray-200 p-3 text-xs text-gray-700">
                  <input type="checkbox" checked={autoPublishReviewed} onChange={e=>setAutoPublishReviewed(e.target.checked)} className="mt-0.5"/>
                  I verified the official source, jurisdiction, accuracy and public-release permission; no private resident information is included. Activate after successful indexing (requires approval permission).
                </label>}
                <div>
                  <label className="text-xs font-semibold text-gray-600 mb-1 block">Upload File (.pdf / .docx / .txt / .md)</label>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".txt,.md,.pdf,.docx,.html"
                    disabled={fileReading || uploading}
                    onChange={handleFileChange}
                    className="w-full text-xs text-gray-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-blue-50 file:text-blue-700 file:font-semibold file:text-xs hover:file:bg-blue-100"
                  />
                </div>

                {fileReading && <p role="status" className="text-sm text-blue-600">Checking file…</p>}
                {originalFile && <p role="status" className="text-sm text-blue-700">Original file selected. The server will extract and validate its content; no manual text is required.</p>}
                <div>
                  <label className="text-xs font-semibold text-gray-600 mb-1 block">
                    Or paste content directly *
                  </label>
                  <textarea
                    value={textContent}
                    readOnly={Boolean(originalFile)}
                    onChange={(e) => setTextContent(e.target.value)}
                    rows={8}
                    placeholder="Paste your barangay policy text here..."
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-blue-500 resize-none font-mono"
                  />
                </div>

                {uploadError && (
                  <div className="flex items-center gap-2 text-xs text-red-600 bg-red-50 rounded-xl px-3 py-2 border border-red-200">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    {uploadError}
                  </div>
                )}
                {uploadSuccess && (
                  <div className="flex items-center gap-2 text-xs text-green-700 bg-green-50 rounded-xl px-3 py-2 border border-green-200">
                    <CheckCircle className="h-3.5 w-3.5 shrink-0" />
                    {uploadSuccess}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!migrationReady || uploading || fileReading || refreshing || (auditDraft && (!auditDraftVerified || !sourceReference.trim()))}
                  className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-bold rounded-xl transition-all shadow flex items-center justify-center gap-2"
                >
                  {uploading ? (
                    <><RefreshCw className="h-4 w-4 animate-spin" /> Indexing draft…</>
                  ) : (
                    <><Upload className="h-4 w-4" /> {revisionOf ? "Save Draft Revision" : "Upload, Verify & Index"}</>
                  )}
                </button>
              </form>
            </div>
          </div>

          {/* Documents list */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold text-gray-800">Knowledge Documents ({listError || (refreshing && !docs.length) ? "—" : docs.length})</h2><button type="button" onClick={() => setShowUpload(v => !v)} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white">{showUpload ? "Hide upload form" : "Upload knowledge"}</button></div>
            <div className="flex flex-wrap gap-2"><input aria-label="Search knowledge documents" value={search} onChange={e => {setSearch(e.target.value); setPage(1);}} placeholder="Search document title, law number, type…" className="min-w-[180px] flex-1 rounded-xl border bg-white px-3 py-2 text-sm"/><select aria-label="Filter by status" value={statusFilter} onChange={e => {setStatusFilter(e.target.value); setPage(1);}} className="rounded-xl border bg-white px-3 py-2 text-sm"><option value="all">All statuses</option><option value="active">Active</option><option value="draft">Draft</option><option value="archived">Archived</option></select><select aria-label="Filter by category" value={categoryFilter} onChange={e => {setCategoryFilter(e.target.value); setPage(1);}} className="max-w-full rounded-xl border bg-white px-3 py-2 text-sm"><option value="all">All categories</option>{KNOWLEDGE_CATEGORIES.map(([key,label])=><option key={key} value={key}>{label}</option>)}<option value="other">Other / unclassified</option></select></div>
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
                          <span className="text-[10px] text-gray-400 uppercase font-medium">
                            {doc.source_type}
                          </span>
                          <span className="text-[10px] text-gray-400">
                            {new Date(doc.created_at).toLocaleDateString()}
                          </span>
                        </div>
                        {doc.processing && <div role="status" className="mt-2 text-xs text-blue-700">Processing: {doc.processing.state.replaceAll("_"," ")}{doc.processing.error_code ? " · "+doc.processing.error_code.replaceAll("_"," ").toLowerCase() : ""}</div>}
                        {doc.index && <div className="mt-2 text-xs text-gray-600" role="status">
                          {doc.index.indexed_chunks}/{doc.index.total_chunks} chunks indexed
                          {doc.index.failed_jobs > 0 ? " · Failed — retry" : doc.index.pending_jobs > 0 ? " · Pending / processing" : doc.index.indexed_chunks < doc.index.total_chunks ? " · Index needed" : doc.index.total_chunks === 0 ? " · No stored text" : " · Indexed"}
                          {doc.status === "active" && doc.index.approved_chunks < doc.index.total_chunks && " · Review required"}
                        </div>}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button type="button" disabled={openingDoc !== null || uploading} onClick={() => openDocument(doc.id, false)}
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-200 p-2 text-xs disabled:opacity-50" title="View indexed text">
                        <Eye className="h-3.5 w-3.5" /> {openingDoc === doc.id ? "Loading…" : "View"}
                      </button>
                      <button type="button" disabled={!migrationReady || openingDoc !== null || uploading} onClick={() => openDocument(doc.id, true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-200 p-2 text-xs disabled:opacity-50" title="Edit as draft revision">
                        <Pencil className="h-3.5 w-3.5" /> Edit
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
                          disabled={!migrationReady || statusBusy !== null}
                          onClick={() => updateStatus(doc.id, "active")}
                          title="Reactivate"
                          className="h-8 w-8 rounded-lg bg-green-50 hover:bg-green-100 text-green-600 flex items-center justify-center transition-all border border-green-200"
                        >
                          <CheckCircle className="h-3.5 w-3.5" />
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
                <button type="button" onClick={beginAuditDraft} disabled={uploading || fileReading || openingDoc !== null || !!auditError} className="rounded-lg border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700 disabled:opacity-50">Create verified FAQ draft</button>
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
      {viewing && (
        <div role="dialog" aria-modal="true" aria-label={viewing.title} className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setViewing(null)}>
          <div className="w-full max-w-3xl max-h-[85vh] overflow-auto rounded-2xl bg-white p-6 shadow-xl" onClick={event => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-4">
              <div><h2 className="text-lg font-bold">{viewing.title}</h2><p className="text-xs text-gray-500">{viewing.status} · {viewing.audience} · {viewing.chunkCount} indexed chunks</p></div>
              <button type="button" autoFocus aria-label="Close document" onClick={() => setViewing(null)} onKeyDown={event => { if (event.key === "Escape") setViewing(null); }}><X className="h-5 w-5" /></button>
            </div>
            <p className="mt-3 text-xs text-gray-500">{viewing.reconstructed ? "Legacy indexed text reconstructed from stored chunks; original formatting may not be preserved." : "Complete saved extracted text."}</p>
            {viewing.description && <p className="mt-3 text-sm">{viewing.description}</p>}
            {viewing.source_reference && <p className="mt-2 text-xs break-all">Source: {viewing.source_reference}</p>}
            <div className="mt-4 overflow-auto rounded-lg bg-slate-100 p-3 sm:p-6">
              <article className="mx-auto min-h-[420px] max-w-[794px] rounded-sm bg-white p-6 text-slate-900 shadow-sm sm:p-10">
                <p className="border-b border-slate-200 pb-3 text-xs font-semibold uppercase tracking-widest text-slate-500">Barangay Knowledge Reference</p>
                <h3 className="mt-5 text-xl font-semibold leading-tight">{viewing.title}</h3>
                <div className="mt-6 whitespace-pre-wrap break-words font-serif text-base leading-relaxed">{viewing.text || "No indexed text is available for this document."}</div>
              </article>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
               {["pdf","docx","txt","md","html"].includes(viewing.source_type) && <>{!["docx","html"].includes(viewing.source_type) && <a target="_blank" rel="noopener noreferrer" href={"/api/documents/knowledge-original?id="+encodeURIComponent(viewing.id)} className="rounded-lg border border-blue-200 px-4 py-2 text-sm text-blue-700">Open original / Print</a>}<a href={"/api/documents/knowledge-original?id="+encodeURIComponent(viewing.id)+"&download=1"} className="rounded-lg border border-blue-200 px-4 py-2 text-sm text-blue-700">Download original file</a></>}
               <button type="button" onClick={printDocument} disabled={!viewing.text} className="rounded-lg border border-gray-200 px-4 py-2 text-sm disabled:opacity-50">Print extracted text</button>
               <button type="button" onClick={downloadWord} disabled={exporting || !viewing.text} className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-4 py-2 text-sm disabled:opacity-50"><Download className="h-4 w-4"/>{exporting?"Preparing…":"Download editable Word (.docx)"}</button>
               <button type="button" onClick={() => openDocument(viewing.id, true)} disabled={!migrationReady || openingDoc !== null} className="rounded-lg bg-blue-600 px-4 py-2 text-white text-sm disabled:opacity-50">Edit as Draft Revision</button>
             </div>
             {!migrationReady && <p className="mt-2 text-xs text-gray-600">You can edit the downloaded Word copy locally. Saving a new indexed revision requires the database upgrade.</p>}
             {exportError && <p role="alert" className="mt-2 text-sm text-red-600">{exportError}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
