"use client";

import { RecordIllustration } from "@/components/ui/RecordIllustration";
import Link from "next/link";

import { AdminTable } from "@/components/ui/AdminTable";
import { useEffect, useState, useTransition } from "react";
import {
  Handshake,
  Plus,
  Users,
  ChevronRight,
  X,
  Save,
  Search,
  Trash2,
  UserPlus,
  Car,
  Heart,
  Globe,
  Minus,
  Loader2,
  Info,
  UserCheck,
} from "lucide-react";
import {
  BarangayOrganization,
  OrgMember,
  createOrganization,
  deleteOrganization,
  fetchOrgMembers,
  addOrgMember,
  removeOrgMember,
} from "../actions";

// ─── Color / Icon Map ─────────────────────────────────────────────────────────
const ORG_TYPE_STYLES: Record<string, { color: string; icon: React.ElementType }> = {
  OFW:        { color: "bg-blue-100 text-blue-700 border-blue-200",    icon: Globe },
  Cooperative:{ color: "bg-amber-100 text-amber-700 border-amber-200", icon: Car },
  Community:  { color: "bg-emerald-100 text-emerald-700 border-emerald-200", icon: Users },
  Sectoral:   { color: "bg-purple-100 text-purple-700 border-purple-200", icon: Handshake },
  Youth:      { color: "bg-cyan-100 text-cyan-700 border-cyan-200",    icon: Users },
  Women:      { color: "bg-pink-100 text-pink-700 border-pink-200",    icon: Heart },
  Senior:     { color: "bg-orange-100 text-orange-700 border-orange-200", icon: Users },
  Religious:  { color: "bg-indigo-100 text-indigo-700 border-indigo-200", icon: Users },
  Other:      { color: "bg-gray-100 text-gray-600 border-gray-200",    icon: Users },
};

function getOrgStyle(orgType: string, isCustom: boolean) {
  if (isCustom) return { color: "bg-violet-100 text-violet-700 border-violet-200", icon: Users };
  return ORG_TYPE_STYLES[orgType] || ORG_TYPE_STYLES.Other;
}

// ─── Members Panel ────────────────────────────────────────────────────────────
function MembersPanel({
  org,
  initialTab = "overview",
  onClose,
}: {
  org: BarangayOrganization;
  initialTab?: "overview" | "members";
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<"overview" | "members">(initialTab);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [reloadMembers, setReloadMembers] = useState(0);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    full_name: "",
    contact_number: "",
    purok: "",
    role: "Member",
    date_joined: new Date().toISOString().slice(0, 10),
    status: "Active",
    notes: "",
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setMembersError(null);
    fetchOrgMembers(org.id)
      .then(rows => { if (mounted) setMembers(rows); })
      .catch(error => { if (mounted) setMembersError(error instanceof Error ? error.message : "Could not load organization members."); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [org.id, reloadMembers]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!form.full_name.trim() || !form.date_joined) {
      setFormError("Full name and date joined are required.");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      const result = await addOrgMember({ ...form, organization_id: org.id });
      setMembers((prev) => [{ ...form, id: result.id, organization_id: org.id, created_at: new Date().toISOString() }, ...prev]);
      setShowAdd(false);
      setForm({ full_name: "", contact_number: "", purok: "", role: "Member", date_joined: new Date().toISOString().slice(0, 10), status: "Active", notes: "" });
    } catch (err: any) {
      setFormError(err.message || "Failed to add member.");
    } finally {
      setSaving(false);
    }
  }

  function handleRemove(id: string) {
    if (!confirm("Remove this member?")) return;
    startTransition(async () => {
      try { await removeOrgMember(id); setMembers((prev) => prev.filter((m) => m.id !== id)); } catch (error) { setFormError(error instanceof Error ? error.message : "Removal failed."); }
    });
  }

  const { color, icon: Icon } = getOrgStyle(org.org_type, org.is_custom);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl rounded-2xl bg-card border shadow-2xl flex flex-col max-h-[88vh] overflow-hidden">
        <div className="flex items-start justify-between gap-4 border-b bg-card px-6 py-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${color}`}>
              <Icon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-bold text-base text-foreground leading-snug">{org.name}</h2>
                <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${org.status === "Active" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                  {org.status}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {org.org_type}{org.code ? ` · ${org.code}` : ""}
              </p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close organization details" className="shrink-0 rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"><X className="h-5 w-5" /></button>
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
            <UserCheck className="h-3.5 w-3.5" />
            Overview &amp; Leadership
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
            Members
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
              {loading ? "…" : members.length}
            </span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 bg-slate-50/40">
          {activeTab === "overview" ? (
            <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
              <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                <UserCheck className="h-3.5 w-3.5 text-blue-600" /> Organization Leadership
              </h3>
              {org.description && (
                <p className="text-sm leading-relaxed text-slate-600">{org.description}</p>
              )}
              <div className="rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2.5 text-xs text-slate-700">
                <span className="font-semibold text-slate-500">Leader in profile:</span>{" "}
                <span className="font-semibold text-slate-800">{org.president || "Not recorded"}</span>
              </div>
              {!loading && !membersError && (
                <div className="space-y-1">
                  {members.filter(member => ["President", "Vice President", "Secretary", "Treasurer", "Officer"].includes(member.role || "") && member.status === "Active")
                    .map(officer => <p key={officer.id} className="text-xs text-slate-700">
                      <strong>{officer.role}:</strong> {officer.full_name} <span className="text-slate-500">(recorded, not independently verified)</span>
                    </p>)}
                  {!members.some(member => ["President", "Vice President", "Secretary", "Treasurer", "Officer"].includes(member.role || "") && member.status === "Active") &&
                    <p className="text-xs text-slate-500">No active officers listed in the member roster.</p>}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  <Info className="h-3.5 w-3.5 shrink-0 text-blue-500" />
                  A text field alone does not verify an appointment. Add officers below using actual organization records.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("members")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition-colors"
                >
                  Open Members Table ({members.length}) <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b bg-slate-50/60">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">Members</span>
                {!loading && !membersError && (
                  <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-bold text-slate-700">{members.length}</span>
                )}
              </div>
              <button onClick={() => setShowAdd(!showAdd)}
                className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors">
                <UserPlus className="h-3.5 w-3.5" /> Add Member
              </button>
            </div>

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
                      <option>President</option>
                      <option>Vice President</option>
                      <option>Secretary</option>
                      <option>Treasurer</option>
                      <option>Volunteer</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Date Joined *</label>
                    <input type="date" required value={form.date_joined} onChange={(e) => setForm((f) => ({ ...f, date_joined: e.target.value }))}
                      className="w-full rounded-lg border bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setShowAdd(false)} className="rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-muted transition-colors">Cancel</button>
                  <button type="submit" disabled={saving} className="flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60 transition-colors">
                    <Save className="h-3.5 w-3.5" /> {saving ? "Saving…" : "Add Member"}
                  </button>
                </div>
              </form>
            )}

            {loading ? (
              <div className="flex flex-col items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
                <span>Loading members…</span>
              </div>
            ) : membersError ? (
              <div role="alert" className="m-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                Cannot load organization members: {membersError}
                <button type="button" onClick={() => setReloadMembers(value => value + 1)}
                  className="ml-3 font-bold underline">Retry</button>
              </div>
            ) : members.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center text-muted-foreground">
                <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                  <Users className="h-5 w-5" />
                </div>
                <p className="text-sm font-semibold text-slate-700">No members yet.</p>
                <button onClick={() => setShowAdd(true)} className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition-colors">
                  <UserPlus className="h-3.5 w-3.5" /> Add the first member
                </button>
              </div>
            ) : (
              <AdminTable className="w-full text-sm text-left">
                <thead className="border-b bg-muted/40 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Name</th>
                    <th className="px-4 py-2.5">Role</th>
                    <th className="px-4 py-2.5">Purok</th>
                    <th className="px-4 py-2.5">Joined</th>
                    <th className="px-4 py-2.5 text-right"></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {members.map((m) => (
                    <tr key={m.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-medium">{m.full_name}
                        {m.contact_number && <div className="text-xs text-muted-foreground">{m.contact_number}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">{m.role || "Member"}</span>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{m.purok || "—"}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{m.date_joined}</td>
                      <td className="px-4 py-3 text-right">
                        <button onClick={() => handleRemove(m.id)} disabled={isPending}
                          className="rounded-lg p-1 text-muted-foreground hover:bg-red-50 hover:text-red-600 transition-colors">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </AdminTable>
            )}
          </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Create Organization Modal ────────────────────────────────────────────────
function CreateOrgModal({ onClose, onCreated }: { onClose: () => void; onCreated: (o: BarangayOrganization) => void }) {
  const [form, setForm] = useState({ name: "", code: "", description: "", org_type: "Community", president: "", contact: "", established_date: "", status: "Active", is_custom: true });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) { setError("Organization name is required."); return; }
    setSaving(true); setError("");
    try {
      const result = await createOrganization(form as any);
      onCreated({ ...form, id: result.id, created_at: new Date().toISOString(), member_count: 0 });
      onClose();
    } catch (err: any) {
      setError(err.message || "Failed to create organization.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-card border shadow-2xl">
        <div className="flex items-center justify-between border-b px-6 py-4">
          <h2 className="font-bold text-base flex items-center gap-2"><Plus className="h-4 w-4 text-primary" />Create New Organization</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-muted transition-colors"><X className="h-5 w-5" /></button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="p-6 space-y-4">
            {error && <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{error}</div>}
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <label className="mb-1 block text-xs font-semibold">Organization Name *</label>
                <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Senior Citizens Federation"
                  className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Code / Acronym</label>
                <input value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                  placeholder="e.g. SCF"
                  className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Type</label>
                <select value={form.org_type} onChange={(e) => setForm((f) => ({ ...f, org_type: e.target.value }))}
                  className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40">
                  <option>Community</option>
                  <option>Cooperative</option>
                  <option>Sectoral</option>
                  <option>Youth</option>
                  <option>Women</option>
                  <option>Senior</option>
                  <option>OFW</option>
                  <option>Religious</option>
                  <option>Other</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="mb-1 block text-xs font-semibold">Description</label>
                <textarea value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  rows={2} className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 resize-none" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">President / Leader</label>
                <input value={form.president} onChange={(e) => setForm((f) => ({ ...f, president: e.target.value }))}
                  className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Contact</label>
                <input value={form.contact} onChange={(e) => setForm((f) => ({ ...f, contact: e.target.value }))}
                  placeholder="09XXXXXXXXX"
                  className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Established Date</label>
                <input type="date" value={form.established_date} onChange={(e) => setForm((f) => ({ ...f, established_date: e.target.value }))}
                  className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Status</label>
                <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                  className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40">
                  <option>Active</option>
                  <option>Inactive</option>
                  <option>On Hold</option>
                </select>
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-3 border-t px-6 py-4">
            <button type="button" onClick={onClose} className="rounded-xl border px-4 py-2 text-sm font-semibold hover:bg-muted transition-colors">Cancel</button>
            <button type="submit" disabled={saving}
              className="flex items-center gap-2 rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60 transition-colors">
              <Save className="h-4 w-4" /> {saving ? "Creating…" : "Create Organization"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Main Organizations Client ────────────────────────────────────────────────
interface Props {
  initialOrganizations: BarangayOrganization[];
  loadError?: string | null;
}

export function OrganizationsClient({ initialOrganizations, loadError }: Props) {
  const [orgs, setOrgs] = useState<BarangayOrganization[]>(initialOrganizations);
  const [search, setSearch] = useState("");
  const [selectedOrg, setSelectedOrg] = useState<{ org: BarangayOrganization; tab: "overview" | "members" } | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [isPending, startTransition] = useTransition();

  const filtered = orgs.filter((o) =>
    `${o.name} ${o.code || ""} ${o.org_type}`.toLowerCase().includes(search.toLowerCase())
  );

  function handleDelete(id: string, isCustom: boolean) {
    if (!isCustom) { alert("Built-in organizations cannot be deleted."); return; }
    if (!confirm("Delete this organization and all its members?")) return;
    startTransition(async () => {
      try { await deleteOrganization(id); setOrgs((prev) => prev.filter((o) => o.id !== id)); } catch {}
    });
  }

  if (loadError) {
    return <div role="alert" className="m-6 rounded-2xl border border-red-200 bg-red-50 p-6 text-red-900">
      <h1 className="text-lg font-bold">Organizations could not be loaded</h1>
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
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <Handshake className="h-5 w-5" />
            </span>
            Organizations
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Community and sectoral organizations within the barangay.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/organizations/join-requests"
            className="inline-flex min-h-11 items-center rounded-xl border border-blue-300 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-800">
            Review Join Requests
          </Link>
        <button onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow hover:bg-primary/90 transition-colors">
          <Plus className="h-4 w-4" /> New Organization
        </button>
        </div>
      </div>

      {/* Compact Single-Row Toolbar & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search organizations by name, code, or type…"
            className="w-full rounded-xl border bg-card pl-10 pr-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="rounded-lg bg-muted/50 px-2.5 py-1 font-semibold text-foreground">{orgs.length} Total</span>
          <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
            {orgs.filter((o) => o.status === "Active").length} Active
          </span>
          <span className="rounded-lg bg-blue-50 px-2.5 py-1 font-semibold text-blue-700">
            {orgs.reduce((sum, o) => sum + (o.member_count ?? 0), 0)} Members
          </span>
        </div>
      </div>

      {/* Clean Organizations Table */}
      <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="overflow-x-auto">
          <AdminTable className="w-full text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-3.5 py-3">Organization</th>
                <th className="px-3.5 py-3">Type &amp; Code</th>
                <th className="px-3.5 py-3">President / Leader</th>
                <th className="px-3.5 py-3">Members</th>
                <th className="px-3.5 py-3">Status</th>
                <th className="px-3.5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-muted-foreground">
                    No organizations match your search.
                  </td>
                </tr>
              ) : (
                filtered.map((org) => {
                  const { color, icon: Icon } = getOrgStyle(org.org_type, org.is_custom);
                  return (
                    <tr
                      key={org.id}
                      onClick={() => setSelectedOrg({ org, tab: "overview" })}
                      className="cursor-pointer transition-colors hover:bg-muted/20"
                    >
                      <td className="px-3.5 py-3 max-w-[270px]">
                        <div className="flex items-center gap-2.5">
                          <div className="h-10 w-12 shrink-0 overflow-hidden rounded-lg border bg-muted/20">
                            <RecordIllustration kind="organization" name={org.name} className="h-full w-full" />
                          </div>
                          <div className="min-w-0 max-w-[205px]">
                            <p className="truncate font-bold text-foreground leading-snug" title={org.name}>{org.name}</p>
                            <p className="truncate text-xs text-muted-foreground" title={org.description || org.org_type}>{org.description || org.org_type}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold ${color}`}>
                          <Icon className="h-3 w-3 shrink-0" /> {org.org_type}
                        </span>
                        {org.code && <p className="mt-1 font-mono text-[11px] text-muted-foreground">{org.code}</p>}
                      </td>
                      <td className="px-3.5 py-3 max-w-[150px] truncate text-xs text-muted-foreground" title={org.president || "Not recorded"}>{org.president || "Not recorded"}</td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-foreground">
                          <Users className="h-3.5 w-3.5 text-muted-foreground" />
                          {org.member_count ?? 0}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${org.status === "Active" ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-600"}`}>
                          {org.status}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedOrg({ org, tab: "members" })}
                            className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                          >
                            Members
                          </button>
                          {org.is_custom && (
                            <button
                              type="button"
                              onClick={() => handleDelete(org.id, org.is_custom)}
                              disabled={isPending}
                              title="Delete organization"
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

      {selectedOrg && <MembersPanel org={selectedOrg.org} initialTab={selectedOrg.tab} onClose={() => setSelectedOrg(null)} />}
      {showCreate && <CreateOrgModal onClose={() => setShowCreate(false)} onCreated={(o) => setOrgs((prev) => [...prev, o])} />}
    </div>
  );
}
