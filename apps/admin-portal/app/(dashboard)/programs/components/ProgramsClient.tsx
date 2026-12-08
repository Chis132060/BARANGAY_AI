"use client";

import { RecordIllustration } from "@/components/ui/RecordIllustration";

import { AdminTable } from "@/components/ui/AdminTable";
import { useEffect, useState, useTransition } from "react";
import {
  BookOpen,
  Plus,
  Users,
  Shield,
  GraduationCap,
  AlertTriangle,
  ChevronRight,
  X,
  Save,
  Search,
  Trash2,
  UserPlus,
  Minus,
  Activity,
    Heart,
  Briefcase,
  Leaf,
  Trophy,
  Home,
  Handshake,
  ExternalLink,
  Loader2,
  Download,
  History,
  Calendar,
  Tag,
  UserCheck,
  Info,
} from "lucide-react";
import {
  BarangayProgram,
  ProgramEnrollee,
  deleteProgram,
  fetchEnrollees,
  addEnrollee,
  removeEnrollee,
  updateProgramRegistration,
  reviewProgramApplication,
  setProgramAttendance,
  fetchProgramAudit,
} from "../actions";
import { ProgramEditorWizard } from "./ProgramEditorWizard";

// ─── Program Icon Map ─────────────────────────────────────────────────────────
const PROGRAM_ICONS: Record<string, React.ElementType> = {
  // By program name/code
  BCPC: Shield,
  "Barangay Protection of Children": Shield,
  CILC: GraduationCap,
  "BADAC 17-59": AlertTriangle,
  // By category (lowercase match)
  health: Heart,
  youth: GraduationCap,
  livelihood: Briefcase,
  environment: Leaf,
  sports: Trophy,
  shelter: Home,
  community: Handshake,
  education: BookOpen,
  safety: Shield,
  disaster: AlertTriangle,
};

function getProgramIcon(name: string, category?: string): React.ElementType {
  return (
    PROGRAM_ICONS[name] ||
    (category ? PROGRAM_ICONS[category.toLowerCase()] : undefined) ||
    BookOpen
  );
}

const PROGRAM_COLORS: Record<string, string> = {
  // By name/code
  BCPC: "bg-blue-100 text-blue-700 border-blue-200",
  "Barangay Protection of Children": "bg-purple-100 text-purple-700 border-purple-200",
  CILC: "bg-emerald-100 text-emerald-700 border-emerald-200",
  "BADAC 17-59": "bg-red-100 text-red-700 border-red-200",
  // By category
  health: "bg-rose-100 text-rose-700 border-rose-200",
  youth: "bg-sky-100 text-sky-700 border-sky-200",
  livelihood: "bg-orange-100 text-orange-700 border-orange-200",
  environment: "bg-green-100 text-green-700 border-green-200",
  sports: "bg-violet-100 text-violet-700 border-violet-200",
  shelter: "bg-teal-100 text-teal-700 border-teal-200",
  community: "bg-indigo-100 text-indigo-700 border-indigo-200",
  education: "bg-cyan-100 text-cyan-700 border-cyan-200",
  safety: "bg-blue-100 text-blue-700 border-blue-200",
  disaster: "bg-red-100 text-red-700 border-red-200",
};

function getProgramColor(name: string, isCustom: boolean, category?: string) {
  if (isCustom) return "bg-amber-100 text-amber-700 border-amber-200";
  return (
    PROGRAM_COLORS[name] ||
    (category ? PROGRAM_COLORS[category.toLowerCase()] : undefined) ||
    "bg-gray-100 text-gray-700 border-gray-200"
  );
}

function splitProgramOverview(raw?: string | null) {
  const text = (raw || "").trim();
  if (!text) return { summary: "No program description recorded.", sourceUrl: null as string | null };
  const urlMatch = text.match(/(?:(?:Official(?:\s+city)?\s+|Verified\s+)?Source:\s*)?(https?:\/\/\S+)/i);
  if (!urlMatch) return { summary: text, sourceUrl: null as string | null };
  const sourceUrl = urlMatch[1].replace(/[).,;]+$/, "");
  const summary = text
    .replace(urlMatch[0], "")
    .replace(/(?:Official(?:\s+city)?\s+|Verified\s+)?Source:\s*$/i, "")
    .replace(/\s+\./g, ".")
    .trim();
  return { summary: summary || text, sourceUrl };
}

// ─── Enrollee Modal ─────────────────────────────────────────────────────────
function EnrolleesPanel({
  program,
  onClose,
}: {
  program: BarangayProgram;
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<"overview" | "members">("overview");
  const [enrollees, setEnrollees] = useState<ProgramEnrollee[]>([]);
  const [loading, setLoading] = useState(true);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [reloadMembers, setReloadMembers] = useState(0);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    full_name: "",
    contact_number: "",
    purok: "",
    role: "Member",
    date_enrolled: new Date().toISOString().slice(0, 10),
    status: "Active",
    notes: "",
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [isPending, startTransition] = useTransition();
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [audit, setAudit] = useState<Array<{action:string;details:string|null;created_at:string;actor_id:string|null}>>([]);
  const [showAudit, setShowAudit] = useState(false);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setMembersError(null);
    fetchEnrollees(program.id)
      .then(rows => { if (mounted) setEnrollees(rows); })
      .catch(error => { if (mounted) setMembersError(error instanceof Error ? error.message : "Could not load program participants."); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [program.id, reloadMembers]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!form.full_name.trim() || !form.date_enrolled) {
      setFormError("Full name and enrollment date are required.");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      const result = await addEnrollee({ ...form, program_id: program.id });
      const newEnrollee: ProgramEnrollee = {
        ...form,
        id: result.id,
        program_id: program.id,
        created_at: new Date().toISOString(),
      };
      setEnrollees((prev) => [newEnrollee, ...prev]);
      setShowAdd(false);
      setForm({
        full_name: "",
        contact_number: "",
        purok: "",
        role: "Member",
        date_enrolled: new Date().toISOString().slice(0, 10),
        status: "Active",
        notes: "",
      });
    } catch (err: any) {
      setFormError(err.message || "Failed to add enrollee.");
    } finally {
      setSaving(false);
    }
  }

  async function handleReview(id: string, decision: "Approved" | "Rejected") {
    const reason = decision === "Rejected" ? prompt("Reason for rejection (required):") : "";
    if (decision === "Rejected" && !reason?.trim()) return;
    if (reviewingId) return;
    setReviewingId(id);
    setFormError("");
    try {
      await reviewProgramApplication(id, decision, reason || "");
      setEnrollees((prev) => prev.map((e) => e.id === id ? { ...e, status: decision } : e));
    } catch (err: any) { setFormError(err.message || "Unable to review application"); }
    finally { setReviewingId(null); }
  }

  async function handleAttendance(id: string, attended: boolean) {
    try { await setProgramAttendance(id, attended); setEnrollees((prev) => prev.map((e) => e.id === id ? {...e,attended} : e)); }
    catch (err: any) { setFormError(err.message || "Attendance update failed"); }
  }
  function downloadCsv() {
    const headers = ["Name","Contact","Purok","Status","Rejection Reason","Attended","Application Date"];
    const csv = [headers, ...enrollees.map((e) => [e.full_name,e.contact_number || "",e.purok || "",e.status,e.rejection_reason || "",e.attended ? "Yes" : "No",e.created_at])].map((row) => row.map((cell) => '"' + String(cell).replace(/"/g,'""') + '"').join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a"); link.href=url; link.download="program-participants.csv"; link.click(); URL.revokeObjectURL(url);
  }
  function handleRemove(id: string) {
    if (!confirm("Remove this enrollee?")) return;
    startTransition(async () => {
      try {
        await removeEnrollee(id);
        setEnrollees((prev) => prev.filter((e) => e.id !== id));
      } catch {}
    });
  }

  const Icon = getProgramIcon(program.name, program.category);
  const colorClass = getProgramColor(program.name, program.is_custom, program.category);
  const { summary, sourceUrl } = splitProgramOverview(program.description);
  const pendingCount = enrollees.filter((e) => e.status === "Pending").length;
  const approvedCount = enrollees.filter((e) => e.status === "Approved" || e.status === "Active").length;
  const rejectedCount = enrollees.filter((e) => e.status === "Rejected").length;
  const attendedCount = enrollees.filter((e) => e.attended).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl rounded-2xl bg-card border shadow-2xl flex flex-col max-h-[88vh] overflow-hidden">
        {/* Clean Sticky Header */}
        <div className="flex items-start justify-between gap-4 border-b bg-card px-6 py-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${colorClass}`}>
              <Icon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-bold text-base text-foreground leading-snug">{program.name}</h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                    program.status === "Active"
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {program.status}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {program.category || "Barangay Program"}
                {program.code ? ` · ${program.code}` : ""}
                {program.purok ? ` · ${program.purok}` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close program details"
            className="shrink-0 rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Two Clean Modal Tabs */}
        <div className="flex items-center gap-1 border-b bg-slate-50/70 px-6 py-2">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all ${
              activeTab === "overview"
                ? "bg-white text-blue-700 shadow-xs border border-slate-200/80"
                : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Program Overview
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("members")}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all ${
              activeTab === "members"
                ? "bg-white text-blue-700 shadow-xs border border-slate-200/80"
                : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Members &amp; Beneficiaries
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
              {loading ? "…" : enrollees.length}
            </span>
          </button>
        </div>

        {/* Tabbed Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 bg-slate-50/40">
          {activeTab === "overview" ? (
            <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                  <BookOpen className="h-3.5 w-3.5 text-blue-600" />
                  Program Overview
                </h3>
                {sourceUrl && (
                  <a
                    href={sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 transition-colors"
                  >
                    Official Source <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              <p className="text-sm leading-relaxed text-slate-600">{summary}</p>

              <div className="grid gap-2.5 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2.5">
                  <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    <Tag className="h-3 w-3" /> Category
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-slate-800">{program.category || "Unspecified"}</p>
                </div>
                <div className="rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2.5">
                  <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    <UserCheck className="h-3 w-3" /> Program lead:
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-slate-800">{program.chairperson || "Not recorded"}</p>
                </div>
                <div className="rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2.5">
                  <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    <Calendar className="h-3 w-3" /> Schedule
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-slate-800">{program.schedule_details || "Not recorded"}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100">
                <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  <Info className="h-3.5 w-3.5 shrink-0 text-blue-500" />
                  Program leaders are not automatically beneficiaries or council officers.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("members")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition-colors"
                >
                  Open Members Table ({enrollees.length}) <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 bg-slate-50/60">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">Members &amp; Beneficiaries</span>
                {!loading && !membersError && (
                  <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                    {enrollees.length}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={downloadCsv}
                  disabled={loading || enrollees.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg border bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
                >
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      setAudit(await fetchProgramAudit(program.id));
                      setShowAudit(!showAudit);
                    } catch (err: any) {
                      setFormError(err.message);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    showAudit
                      ? "border-blue-300 bg-blue-50 text-blue-700"
                      : "bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <History className="h-3.5 w-3.5" /> Audit Log
                </button>
                <button
                  type="button"
                  onClick={() => setShowAdd(!showAdd)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
                >
                  <UserPlus className="h-3.5 w-3.5" /> Add Member
                </button>
              </div>
            </div>

            {!loading && !membersError && enrollees.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-b bg-slate-50/40 px-4 py-2 text-[11px]">
                <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-700 border border-amber-200/70">
                  {pendingCount} Pending
                </span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700 border border-emerald-200/70">
                  {approvedCount} Approved / Active
                </span>
                <span className="rounded-full bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-700 border border-rose-200/70">
                  {rejectedCount} Rejected
                </span>
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-semibold text-blue-700 border border-blue-200/70">
                  {attendedCount} Attended
                </span>
              </div>
            )}

            {showAudit && (
              <div className="max-h-36 overflow-y-auto border-b bg-slate-50 px-4 py-3 text-xs text-slate-600 space-y-1">
                {audit.length === 0 ? (
                  <p className="text-slate-500">No audit events recorded yet.</p>
                ) : (
                  audit.map((a, i) => (
                    <p key={i}>
                      <span className="font-mono text-[11px] text-slate-400">{new Date(a.created_at).toLocaleString()}</span> —{" "}
                      <span className="font-semibold text-slate-700">{a.action}</span> {a.details || ""}
                    </p>
                  ))
                )}
              </div>
            )}

            {/* Add Enrollee Form */}
            {showAdd && (
              <form onSubmit={handleAdd} className="border-b px-4 py-4 bg-blue-50/30 space-y-3">
                {formError && <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">{formError}</div>}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold">Full Name *</label>
                    <input required value={form.full_name} onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
                      className="w-full rounded-lg border bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Contact</label>
                    <input value={form.contact_number} onChange={(e) => setForm((f) => ({ ...f, contact_number: e.target.value }))}
                      placeholder="09XXXXXXXXX" className="w-full rounded-lg border bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Purok</label>
                    <input value={form.purok} onChange={(e) => setForm((f) => ({ ...f, purok: e.target.value }))}
                      className="w-full rounded-lg border bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Role</label>
                    <select value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
                      className="w-full rounded-lg border bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40">
                      <option>Member</option>
                      <option>Officer</option>
                      <option>Coordinator</option>
                      <option>Volunteer</option>
                      <option>Beneficiary</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Date Enrolled *</label>
                    <input type="date" required value={form.date_enrolled} onChange={(e) => setForm((f) => ({ ...f, date_enrolled: e.target.value }))}
                      className="w-full rounded-lg border bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setShowAdd(false)} className="rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-muted transition-colors">Cancel</button>
                  <button type="submit" disabled={saving} className="flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-60">
                    <Save className="h-3.5 w-3.5" /> {saving ? "Saving…" : "Add Member"}
                  </button>
                </div>
              </form>
            )}

            {!showAdd && formError && <p role="alert" className="px-4 py-2 text-xs text-red-700 bg-red-50 border-b border-red-100">{formError}</p>}

            {loading ? (
              <div className="flex flex-col items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
                <span>Loading participants…</span>
              </div>
            ) : membersError ? (
              <div role="alert" className="m-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                Cannot load participants: {membersError}
                <button type="button" onClick={() => setReloadMembers((value) => value + 1)}
                  className="ml-3 font-bold underline">Retry</button>
              </div>
            ) : enrollees.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center text-muted-foreground">
                <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                  <Users className="h-5 w-5" />
                </div>
                <p className="text-sm font-semibold text-slate-700">No members enrolled yet.</p>
                <p className="mt-0.5 text-xs text-slate-500">Add participants or record beneficiaries for this program.</p>
                <button
                  type="button"
                  onClick={() => setShowAdd(true)}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition-colors"
                >
                  <UserPlus className="h-3.5 w-3.5" /> Add the first member
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <AdminTable className="w-full text-sm text-left">
                  <thead className="border-b bg-muted/40 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5">Name</th>
                      <th className="px-4 py-2.5">Role</th>
                      <th className="px-4 py-2.5">Purok</th>
                      <th className="px-4 py-2.5">Enrolled</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {enrollees.map((enrollee) => (
                      <tr key={enrollee.id} className="hover:bg-muted/30">
                        <td className="px-4 py-3 font-medium">
                          {enrollee.full_name}
                          {enrollee.contact_number && <div className="text-xs text-muted-foreground">{enrollee.contact_number}</div>}
                        </td>
                        <td className="px-4 py-3">{enrollee.role || "Member"}</td>
                        <td className="px-4 py-3">{enrollee.purok || "—"}</td>
                        <td className="px-4 py-3 text-xs">{enrollee.date_enrolled}</td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <span className="mr-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">{enrollee.status}</span>
                          {enrollee.rejection_reason && <span title={enrollee.rejection_reason} className="mr-2 text-xs text-red-700">Reason: {enrollee.rejection_reason}</span>}
                          {(enrollee.status === "Approved" || enrollee.status === "Active") && (
                            <label className="mr-2 text-xs inline-flex items-center gap-1">
                              <input type="checkbox" checked={!!enrollee.attended} onChange={(event) => void handleAttendance(enrollee.id, event.target.checked)} /> Attended
                            </label>
                          )}
                          {enrollee.status === "Pending" && (
                            <span className="mr-2 inline-flex gap-1">
                              <button disabled={reviewingId !== null} onClick={() => handleReview(enrollee.id, "Approved")} className="rounded bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-800">Approve</button>
                              <button disabled={reviewingId !== null} onClick={() => handleReview(enrollee.id, "Rejected")} className="rounded bg-red-100 px-2 py-1 text-xs font-semibold text-red-800">Reject</button>
                            </span>
                          )}
                          <button onClick={() => handleRemove(enrollee.id)} disabled={isPending} aria-label="Remove enrollee" className="rounded-lg p-1 text-muted-foreground hover:bg-red-50 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </AdminTable>
              </div>
            )}
          </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Create Program Modal ──────────────────────────────────────────────────────
interface Props {
  initialPrograms: BarangayProgram[];
  initialCategory?: string;
  loadError?: string | null;
}

export function ProgramsClient({ initialPrograms, initialCategory, loadError }: Props) {
  const [programs, setPrograms] = useState<BarangayProgram[]>(initialPrograms);
  const [search, setSearch] = useState("");
  const [selectedProgram, setSelectedProgram] = useState<BarangayProgram | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingProgram, setEditingProgram] = useState<BarangayProgram | null>(null);
  const [isPending, startTransition] = useTransition();

  const filtered = programs.filter((p) => {
    const matchesSearch = `${p.name} ${p.code || ""} ${p.category}`.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = initialCategory ? p.category?.toLowerCase() === initialCategory.toLowerCase() : true;
    return matchesSearch && matchesCategory;
  });

  async function handleRegistration(program: BarangayProgram) {
    if (program.status !== "Active") return;
    try {
      await updateProgramRegistration(program.id, !program.registration_open);
      setPrograms((prev) => prev.map((p) => p.id === program.id ? { ...p, registration_open: !p.registration_open } : p));
    } catch (err: any) { alert(err.message || "Failed to update registration"); }
  }

  function handleDelete(id: string, isCustom: boolean) {
    if (!isCustom) { alert("Built-in programs cannot be deleted."); return; }
    if (!confirm("Delete this custom program?")) return;
    startTransition(async () => {
      try {
        await deleteProgram(id);
        setPrograms((prev) => prev.filter((p) => p.id !== id));
      } catch {}
    });
  }

  if (loadError) {
    return <div role="alert" className="m-6 rounded-2xl border border-red-200 bg-red-50 p-6 text-red-900">
      <h1 className="text-lg font-bold">Programs could not be loaded</h1>
      <p className="mt-2 text-sm">{loadError}</p>
      <button type="button" onClick={() => window.location.reload()} className="mt-4 rounded-lg bg-red-800 px-4 py-2 text-sm font-semibold text-white">Retry</button>
    </div>;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between border-b pb-5">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-3">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
              <BookOpen className="h-5 w-5" />
            </span>
            Programs & Activities
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage barangay programs, applications, attendance, and beneficiaries.
          </p>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow hover:bg-primary/90 transition-colors"
        >
          <Plus className="h-4 w-4" /> New Program
        </button>
      </div>

      {/* Compact Single-Row Toolbar & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Search programs by name, code, or category…"
            className="w-full rounded-xl border bg-card pl-10 pr-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="rounded-lg bg-muted/50 px-2.5 py-1 font-semibold text-foreground">{programs.length} Total</span>
          <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
            {programs.filter((p) => p.status === "Active").length} Active
          </span>
          <span>Showing {filtered.length} program(s)</span>
        </div>
      </div>

      {/* Clean Programs Table */}
      <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="overflow-x-auto">
          <AdminTable className="w-full text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-3.5 py-3">Program</th>
                <th className="px-3.5 py-3">Category &amp; Purok</th>
                <th className="px-3.5 py-3">Lead / Chair</th>
                <th className="px-3.5 py-3">Participants</th>
                <th className="px-3.5 py-3">Status</th>
                <th className="px-3.5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-muted-foreground">
                    No barangay programs match your search.
                  </td>
                </tr>
              ) : (
                filtered.map((program) => {
                  const Icon = getProgramIcon(program.name, program.category);
                  const colorClass = getProgramColor(program.name, program.is_custom, program.category);
                  return (
                    <tr
                      key={program.id}
                      onClick={() => setSelectedProgram(program)}
                      className="cursor-pointer transition-colors hover:bg-muted/20"
                    >
                      <td className="px-3.5 py-3 max-w-[260px]">
                        <div className="flex items-center gap-2.5">
                          <div className="relative h-10 w-12 shrink-0 overflow-hidden rounded-lg border bg-muted/20">
                            <RecordIllustration kind="program" name={program.name} src={program.image_url} className="h-full w-full" />
                          </div>
                          <div className="min-w-0 max-w-[190px]">
                            <p className="truncate font-bold text-foreground leading-snug" title={program.name}>{program.name}</p>
                            <p className="truncate text-xs text-muted-foreground" title={program.description || program.category}>
                              {program.code ? `${program.code} · ` : ""}{program.description || program.category}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold ${colorClass}`}>
                          <Icon className="h-3 w-3 shrink-0" /> {program.category}
                        </span>
                        <p className="mt-1 text-xs text-muted-foreground">{program.purok || "All Puroks"}</p>
                      </td>
                      <td className="px-3.5 py-3 max-w-[140px] truncate text-xs text-muted-foreground" title={program.chairperson || "Not assigned"}>
                        {program.chairperson || "Not assigned"}
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 font-semibold text-xs text-foreground">
                          <Users className="h-3.5 w-3.5 text-muted-foreground" />
                          {program.enrollee_count ?? 0} members
                        </span>
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        {program.status === "Active" ? (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 uppercase">Active</span>
                        ) : (
                          <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-[10px] font-bold text-gray-600 uppercase">{program.status}</span>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedProgram(program)}
                            className="rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                          >
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingProgram(program)}
                            className="rounded-lg border px-2 py-1 text-xs font-semibold hover:bg-muted"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={program.status !== "Active"}
                            onClick={() => handleRegistration(program)}
                            className="rounded-lg border px-2 py-1 text-xs font-semibold hover:bg-muted disabled:opacity-50"
                          >
                            {program.registration_open ? "Close Reg" : "Open Reg"}
                          </button>
                          {program.is_custom && (
                            <button
                              type="button"
                              onClick={() => handleDelete(program.id, program.is_custom)}
                              disabled={isPending}
                              title="Delete custom program"
                              className="rounded-lg p-1.5 text-muted-foreground hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </AdminTable>
        </div>
      </div>

      {/* Enrollees Panel */}
      {selectedProgram && (
        <EnrolleesPanel
          program={selectedProgram}
          onClose={() => setSelectedProgram(null)}
        />
      )}

      {editingProgram && <ProgramEditorWizard key={editingProgram.id} editing={editingProgram} onClose={() => setEditingProgram(null)} onSaved={(p) => setPrograms((prev) => prev.map((item) => item.id === p.id ? p : item))} />}
      {/* Create Program Modal */}
      {showCreateModal && (
        <ProgramEditorWizard
          onClose={() => setShowCreateModal(false)}
          onSaved={(p) => setPrograms((prev) => [p, ...prev])}
        />
      )}
    </div>
  );
}
