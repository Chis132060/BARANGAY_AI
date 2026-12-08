"use client";

import { useState } from "react";
import { Crown, Pencil, Plus, ShieldCheck, UserCheck, Users, X } from "lucide-react";
import type { OfficialItem } from "../../actions";
import type { ResidentListItem } from "../../../residents/actions";
import { KAGAWAD_COMMITTEES, OFFICIAL_POSITIONS } from "./OfficialCreateForm";

interface OfficialsOrgTreeProps {
  officials: OfficialItem[];
  residents: ResidentListItem[];
  captainName: string;
  secretaryName: string;
  onSaveSignatory: (input: { role: "captain" | "secretary"; name: string }) => Promise<{ success: boolean; name: string }>;
  onCreateOfficial: (input: { resident_id: string; position: string; start_term: string; end_term?: string }) => Promise<{ success: boolean }>;
  onUpdateOfficial: (id: string, input: {
    resident_id: string;
    position: string;
    start_term: string;
    end_term?: string | null;
    status: "Active" | "Inactive";
  }) => Promise<{ success: boolean }>;
}

const TOTAL_KAGAWAD_SEATS = 7;

export function OfficialsOrgTree({
  officials,
  residents,
  captainName,
  secretaryName,
  onSaveSignatory,
  onCreateOfficial,
  onUpdateOfficial,
}: OfficialsOrgTreeProps) {
  const [captainDisplay, setCaptainDisplay] = useState(captainName);
  const [secretaryDisplay, setSecretaryDisplay] = useState(secretaryName);
  const [editingHeaderRole, setEditingHeaderRole] = useState<"captain" | "secretary" | null>(null);
  const [headerNameInput, setHeaderNameInput] = useState("");
  const [savingHeader, setSavingHeader] = useState(false);

  // Quick assign/edit modal for tree seats
  const [seatModal, setSeatModal] = useState<{
    mode: "create" | "edit";
    officialId?: string;
    resident_id: string;
    position: string;
    committee: string;
    start_term: string;
    end_term: string;
  } | null>(null);
  const [seatError, setSeatError] = useState("");
  const [seatBusy, setSeatBusy] = useState(false);

  const activeOfficials = officials.filter((o) => o.status === "Active");
  const captainRecord = activeOfficials.find((o) => o.position.toLowerCase().includes("punong barangay"));
  const secretaryRecord = activeOfficials.find((o) => o.position.toLowerCase().includes("secretary"));
  const skRecord = activeOfficials.find((o) => o.position.toLowerCase().includes("sk"));
  const treasurerRecord = activeOfficials.find((o) => o.position.toLowerCase().includes("treasurer"));
  const kagawads = activeOfficials.filter((o) => o.position.toLowerCase().includes("kagawad"));

  const verifiedResidents = residents.filter((r) => r.verification_status === "Verified");

  const resolvedCaptainName = captainRecord?.resident
    ? `${captainRecord.resident.first_name} ${captainRecord.resident.last_name}`
    : captainDisplay;
  const resolvedSecretaryName = secretaryRecord?.resident
    ? `${secretaryRecord.resident.first_name} ${secretaryRecord.resident.last_name}`
    : secretaryDisplay;

  const formatDateShort = (val?: string | null) => {
    if (!val) return "Present";
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? val : d.toLocaleDateString("en-PH", { month: "short", year: "numeric" });
  };

  function openHeaderEdit(role: "captain" | "secretary") {
    setHeaderNameInput(role === "captain" ? resolvedCaptainName : resolvedSecretaryName);
    setEditingHeaderRole(role);
  }

  async function saveHeaderEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingHeaderRole) return;
    setSavingHeader(true);
    try {
      const res = await onSaveSignatory({ role: editingHeaderRole, name: headerNameInput });
      if (editingHeaderRole === "captain") setCaptainDisplay(res.name);
      else setSecretaryDisplay(res.name);
      setEditingHeaderRole(null);
    } catch (err: any) {
      alert(err?.message || "Unable to update official name.");
    } finally {
      setSavingHeader(false);
    }
  }

  function openSeatCreate(defaultPosition: string) {
    setSeatError("");
    setSeatModal({
      mode: "create",
      resident_id: "",
      position: defaultPosition,
      committee: "",
      start_term: new Date().toISOString().slice(0, 10),
      end_term: "",
    });
  }

  function openSeatEdit(off: OfficialItem) {
    setSeatError("");
    const prefix = "Kagawad – Committee on ";
    const isKag = off.position.startsWith(prefix);
    setSeatModal({
      mode: "edit",
      officialId: off.id,
      resident_id: off.resident_id,
      position: isKag ? "Kagawad" : off.position,
      committee: isKag ? off.position.slice(prefix.length) : "",
      start_term: off.start_term?.slice(0, 10) || new Date().toISOString().slice(0, 10),
      end_term: off.end_term?.slice(0, 10) || "",
    });
  }

  async function handleSaveSeat(e: React.FormEvent) {
    e.preventDefault();
    if (!seatModal) return;
    if (!seatModal.resident_id) {
      setSeatError("Select a verified resident to assign this official seat.");
      return;
    }
    if (seatModal.position === "Kagawad" && !seatModal.committee) {
      setSeatError("Select a committee for this Kagawad.");
      return;
    }
    setSeatBusy(true);
    setSeatError("");
    try {
      const finalPosition =
        seatModal.position === "Kagawad"
          ? `Kagawad – Committee on ${seatModal.committee}`
          : seatModal.position;
      if (seatModal.mode === "edit" && seatModal.officialId) {
        await onUpdateOfficial(seatModal.officialId, {
          resident_id: seatModal.resident_id,
          position: finalPosition,
          start_term: seatModal.start_term,
          end_term: seatModal.end_term || null,
          status: "Active",
        });
      } else {
        await onCreateOfficial({
          resident_id: seatModal.resident_id,
          position: finalPosition,
          start_term: seatModal.start_term,
          end_term: seatModal.end_term || undefined,
        });
      }
      setSeatModal(null);
      window.location.reload();
    } catch (err: any) {
      setSeatError(err?.message || "Unable to save official seat.");
    } finally {
      setSeatBusy(false);
    }
  }

  const isKnownOfficial = (name: string) => /castañares|castanares/i.test(name);

  return (
    <section className="rounded-2xl border bg-card p-5 md:p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3.5">
        <div>
          <h2 className="text-base font-bold text-foreground flex items-center gap-2">
            <Users className="h-4 w-4 text-blue-600" />
            Barangay Tandang Sora Governance Structure
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Edit the Punong Barangay, officers, or assign Sangguniang Barangay seats directly from this chart.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 border border-blue-200">
          <ShieldCheck className="h-3.5 w-3.5" /> Brgy. 12 Poblacion · Butuan City
        </span>
      </div>

      {/* Organizational Tree */}
      <div className="flex flex-col items-center">
        {/* Level 1: Punong Barangay (Editable Root Node) */}
        <div className="relative w-full max-w-sm rounded-2xl border-2 border-blue-600 bg-gradient-to-br from-blue-50/90 via-white to-indigo-50/70 p-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white shadow-xs">
                <Crown className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-700">
                  Punong Barangay
                </span>
                <p className="text-sm font-extrabold text-slate-900 leading-snug break-words">
                  {resolvedCaptainName}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {captainRecord
                    ? `Term: ${formatDateShort(captainRecord.start_term)} – ${formatDateShort(captainRecord.end_term)}`
                    : isKnownOfficial(resolvedCaptainName)
                    ? "Verified via butuan.gov.ph · Certificate Signatory"
                    : "Official Certificate Signatory"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => (captainRecord ? openSeatEdit(captainRecord) : openHeaderEdit("captain"))}
              aria-label="Edit Punong Barangay"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-blue-700 shadow-2xs hover:bg-blue-50"
            >
              <Pencil className="h-3 w-3" /> Edit
            </button>
          </div>
        </div>

        {/* Vertical Stem Connector */}
        <div className="h-6 w-0.5 bg-slate-300" aria-hidden="true" />

        {/* Horizontal Branch Bar (desktop) */}
        <div className="hidden md:block h-0.5 w-3/4 bg-slate-300" aria-hidden="true" />

        {/* Level 2: Administrative & Youth Executive Officers (Secretary, SK Chair, Treasurer) */}
        <div className="grid w-full grid-cols-1 gap-3 md:grid-cols-3 pt-2 md:pt-0">
          {[
            {
              roleTitle: "Barangay Secretary",
              record: secretaryRecord,
              fallbackName: resolvedSecretaryName,
              positionKey: "Barangay Secretary",
              onEditFallback: () => openHeaderEdit("secretary"),
            },
            {
              roleTitle: "SK Chairperson",
              record: skRecord,
              fallbackName: null,
              positionKey: "SK Chairperson",
              onEditFallback: () => openSeatCreate("SK Chairperson"),
            },
            {
              roleTitle: "Barangay Treasurer",
              record: treasurerRecord,
              fallbackName: null,
              positionKey: "Barangay Treasurer",
              onEditFallback: () => openSeatCreate("Barangay Treasurer"),
            },
          ].map((slot) => {
            const name = slot.record?.resident
              ? `${slot.record.resident.first_name} ${slot.record.resident.last_name}`
              : slot.fallbackName;
            return (
              <div key={slot.roleTitle} className="flex flex-col items-center">
                <div className="hidden md:block h-4 w-0.5 bg-slate-300" aria-hidden="true" />
                <div
                  className={`w-full rounded-xl border p-3.5 transition-all ${
                    name
                      ? "border-slate-200 bg-white shadow-2xs"
                      : "border-dashed border-slate-300 bg-slate-50/70"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        {slot.roleTitle}
                      </p>
                      <p className={`mt-0.5 text-sm font-bold truncate ${name ? "text-slate-900" : "text-slate-400 italic"}`}>
                        {name || "Unassigned"}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {slot.record
                          ? `${formatDateShort(slot.record.start_term)} – ${formatDateShort(slot.record.end_term)}`
                          : slot.fallbackName
                          ? "Certificate signatory"
                          : "No record assigned yet"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => (slot.record ? openSeatEdit(slot.record) : slot.onEditFallback())}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {slot.record || slot.fallbackName ? <Pencil className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                      {slot.record || slot.fallbackName ? "Edit" : "Assign"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Connector down to Sangguniang Barangay Kagawads */}
        <div className="h-5 w-0.5 bg-slate-300 mt-2" aria-hidden="true" />
        <div className="w-full rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
              <UserCheck className="h-3.5 w-3.5 text-blue-600" />
              Sangguniang Barangay Councilors (Kagawads · {kagawads.length}/{TOTAL_KAGAWAD_SEATS})
            </span>
            {kagawads.length < TOTAL_KAGAWAD_SEATS && (
              <button
                type="button"
                onClick={() => openSeatCreate("Kagawad")}
                className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
              >
                <Plus className="h-3 w-3" /> Assign Kagawad Seat
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {Array.from({ length: TOTAL_KAGAWAD_SEATS }, (_, idx) => {
              const kag = kagawads[idx];
              const committee = kag?.position.replace(/^Kagawad\s*[–-]\s*Committee on\s*/i, "") || "";
              return (
                <div
                  key={kag?.id || `kag-seat-${idx}`}
                  className={`flex flex-col justify-between rounded-xl border p-3 text-left ${
                    kag ? "border-slate-200 bg-white shadow-2xs" : "border-dashed border-slate-300 bg-white/60"
                  }`}
                >
                  <div>
                    <p className="text-[10px] font-bold uppercase text-slate-400">Kagawad {idx + 1}</p>
                    <p className={`mt-1 text-xs font-bold leading-snug ${kag ? "text-slate-900" : "text-slate-400 italic"}`}>
                      {kag?.resident ? `${kag.resident.first_name} ${kag.resident.last_name}` : "Vacant Seat"}
                    </p>
                    {committee && (
                      <p className="mt-1 text-[10px] font-medium text-blue-700 line-clamp-2">{committee}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => (kag ? openSeatEdit(kag) : openSeatCreate("Kagawad"))}
                    className="mt-2.5 inline-flex w-full items-center justify-center gap-1 rounded-lg border py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {kag ? <Pencil className="h-2.5 w-2.5" /> : <Plus className="h-2.5 w-2.5" />}
                    {kag ? "Edit" : "Assign"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Edit Punong Barangay / Secretary Name Modal */}
      {editingHeaderRole && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
          <form onSubmit={saveHeaderEdit} className="w-full max-w-md rounded-2xl border bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Edit {editingHeaderRole === "captain" ? "Punong Barangay" : "Barangay Secretary"}
              </h3>
              <button type="button" onClick={() => setEditingHeaderRole(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Elected / Designated Official Name
              </label>
              <input
                type="text"
                required
                value={headerNameInput}
                onChange={(e) => setHeaderNameInput(e.target.value)}
                placeholder="e.g., HON. HIGINIO S. CASTAÑARES"
                className="w-full rounded-xl border px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
              <p className="mt-1.5 text-[11px] text-slate-500">
                Updates both the Governance Tree and printed Certificates / Barangay IDs automatically.
              </p>
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => {
                  const rolePos = editingHeaderRole === "captain" ? "Punong Barangay" : "Barangay Secretary";
                  setEditingHeaderRole(null);
                  openSeatCreate(rolePos);
                }}
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                Or link a verified resident…
              </button>
              <div className="flex gap-2">
                <button type="button" onClick={() => setEditingHeaderRole(null)} className="rounded-lg border px-3.5 py-2 text-xs font-semibold">
                  Cancel
                </button>
                <button type="submit" disabled={savingHeader} className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50">
                  {savingHeader ? "Saving..." : "Save Name"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Assign / Edit Official Seat Modal */}
      {seatModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
          <form onSubmit={handleSaveSeat} className="w-full max-w-md rounded-2xl border bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {seatModal.mode === "edit" ? "Edit Official Seat" : "Assign Official Seat"}
              </h3>
              <button type="button" onClick={() => setSeatModal(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            {seatError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs font-medium text-red-700">{seatError}</p>}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Verified Resident *</label>
                <select
                  required
                  value={seatModal.resident_id}
                  onChange={(e) => setSeatModal((s) => (s ? { ...s, resident_id: e.target.value } : s))}
                  className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
                >
                  <option value="">Select verified resident</option>
                  {verifiedResidents.map((r) => (
                    <option key={r.id} value={r.id}>{r.first_name} {r.last_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Position *</label>
                <select
                  required
                  value={seatModal.position}
                  onChange={(e) => setSeatModal((s) => (s ? { ...s, position: e.target.value } : s))}
                  className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
                >
                  {OFFICIAL_POSITIONS.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
              {seatModal.position === "Kagawad" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Committee Chaired *</label>
                  <select
                    required
                    value={seatModal.committee}
                    onChange={(e) => setSeatModal((s) => (s ? { ...s, committee: e.target.value } : s))}
                    className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Select committee</option>
                    {KAGAWAD_COMMITTEES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Start Term *</label>
                  <input
                    type="date"
                    required
                    value={seatModal.start_term}
                    onChange={(e) => setSeatModal((s) => (s ? { ...s, start_term: e.target.value } : s))}
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">End Term</label>
                  <input
                    type="date"
                    value={seatModal.end_term}
                    onChange={(e) => setSeatModal((s) => (s ? { ...s, end_term: e.target.value } : s))}
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setSeatModal(null)} className="rounded-lg border px-3.5 py-2 text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={seatBusy} className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50">
                {seatBusy ? "Saving..." : "Save Official"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
