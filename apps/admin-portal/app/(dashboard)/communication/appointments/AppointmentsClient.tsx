"use client";

import { useMemo, useState, useEffect } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  Search,
  X,
  CalendarDays,
  Clock,
  User,
  FileText,
  Edit3,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ExternalLink,
} from "lucide-react";

type Status = "Pending" | "Approved" | "Cancelled" | "Completed" | "No-Show";

export interface AppointmentRow {
  id: string;
  type: string;
  schedule_date: string;
  status: Status;
  notes?: string | null;
  document_request_id?: string | null;
  created_at: string;
  resident: { first_name: string; last_name: string } | null;
}

export interface ResidentOption { id: string; first_name: string; last_name: string }

export interface DocumentRequestInfo {
  id: string;
  document_type: { name: string };
  status: string;
  requested_date: string;
}

interface Props {
  appointments: AppointmentRow[];
  residents: ResidentOption[];
  onCreate: (input: { resident_id: string; type: string; schedule_date: string }) => Promise<{ success: boolean }>;
  onStatusChange: (id: string, status: Status) => Promise<{ success: boolean }>;
  onManage: (input: {
    id: string;
    status: Status;
    notes?: string;
    reschedule_date?: string | null;
    cancel_reason?: string;
  }) => Promise<{ success: boolean }>;
  fetchDocumentRequest: (id: string) => Promise<DocumentRequestInfo | null>;
}

const APPOINTMENT_TYPES = [
  "Business Clearance Interview",
  "Document Pickup",
  "Barangay Hall Consultation",
  "Mediation / Lupon Hearing",
  "Health / Medical Assistance",
  "Other",
];

const STATUS_STYLES: Record<Status, string> = {
  Pending:   "bg-amber-100 text-amber-700 border-amber-200",
  Approved:  "bg-emerald-100 text-emerald-700 border-emerald-200",
  Completed: "bg-blue-100 text-blue-700 border-blue-200",
  Cancelled: "bg-gray-100 text-gray-400 border-gray-200",
  "No-Show": "bg-red-100 text-red-700 border-red-200",
};

const STATUS_DOT: Record<Status, string> = {
  Pending:   "bg-amber-400",
  Approved:  "bg-emerald-500",
  Completed: "bg-blue-500",
  Cancelled: "bg-gray-300",
  "No-Show": "bg-red-500",
};

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = [
  "January","February","March","April","May","June",
  "July","August","September","October","November","December",
];

const inputClass = "mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40";
const labelClass = "block text-xs font-semibold text-muted-foreground";

function toLocalInputValue(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function isSameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function AppointmentsClient({ appointments, residents, onCreate, onStatusChange, onManage, fetchDocumentRequest }: Props) {
  const today = new Date();

  // Calendar state
  const [viewYear, setViewYear]   = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDay, setSelectedDay] = useState<Date | null>(today);

  // Modal state
  const [open, setOpen]   = useState(false);
  const [search, setSearch] = useState("");
  const [form, setForm]   = useState({ resident_id: "", type: APPOINTMENT_TYPES[0], customType: "", when: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Detail panel: selected appointment
  const [detailAppt, setDetailAppt] = useState<AppointmentRow | null>(null);

  // Comprehensive Management Modal
  const [manageMode, setManageMode] = useState<"view" | "manage">("view");
  const [managementAction, setManagementAction] = useState<"complete" | "cancel" | "no-show" | "reschedule" | null>(null);
  const [managementNotes, setManagementNotes] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [managementError, setManagementError] = useState("");
  const [managementSaving, setManagementSaving] = useState(false);
  const [linkedDocRequest, setLinkedDocRequest] = useState<DocumentRequestInfo | null>(null);
  const [loadingDocRequest, setLoadingDocRequest] = useState(false);

  // Load linked document request when detail modal opens
  useEffect(() => {
    if (detailAppt?.document_request_id) {
      setLoadingDocRequest(true);
      fetchDocumentRequest(detailAppt.document_request_id)
        .then((doc) => setLinkedDocRequest(doc))
        .catch(() => setLinkedDocRequest(null))
        .finally(() => setLoadingDocRequest(false));
    } else {
      setLinkedDocRequest(null);
    }
  }, [detailAppt?.document_request_id, fetchDocumentRequest]);

  // Build calendar grid
  const calendarDays = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startOffset = first.getDay(); // 0=Sun
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: (Date | null)[] = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(viewYear, viewMonth, d));
    // Pad to full weeks
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewYear, viewMonth]);

  // Group appointments by day key
  const apptsByDay = useMemo(() => {
    const map = new Map<string, AppointmentRow[]>();
    for (const a of appointments) {
      const d = new Date(a.schedule_date);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(a);
    }
    return map;
  }, [appointments]);

  function dayKey(d: Date) { return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; }

  const selectedDayAppts = useMemo(() => {
    if (!selectedDay) return [];
    return (apptsByDay.get(dayKey(selectedDay)) || []).sort(
      (a, b) => new Date(a.schedule_date).getTime() - new Date(b.schedule_date).getTime()
    );
  }, [selectedDay, apptsByDay]);

  // Matches for resident search in modal
  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    return residents.filter((r) => !term || `${r.first_name} ${r.last_name}`.toLowerCase().includes(term));
  }, [residents, search]);

  function prevMonth() {
    if (viewMonth === 0) { setViewYear(y => y - 1); setViewMonth(11); }
    else setViewMonth(m => m - 1);
  }
  function nextMonth() {
    if (viewMonth === 11) { setViewYear(y => y + 1); setViewMonth(0); }
    else setViewMonth(m => m + 1);
  }

  function openModal(prefillDate?: Date) {
    const base = prefillDate ?? new Date();
    const next = new Date(base);
    if (!prefillDate) { next.setDate(next.getDate() + 1); }
    next.setHours(9, 0, 0, 0);
    setForm({ resident_id: "", type: APPOINTMENT_TYPES[0], customType: "", when: toLocalInputValue(next) });
    setSearch("");
    setError("");
    setOpen(true);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const type = form.type === "Other" ? form.customType.trim() : form.type;
    if (!form.resident_id) { setError("Select a resident."); return; }
    if (!type) { setError("Describe the purpose of the appointment."); return; }
    if (!form.when) { setError("Pick a date and time."); return; }
    setSaving(true); setError("");
    try {
      await onCreate({ resident_id: form.resident_id, type, schedule_date: new Date(form.when).toISOString() });
      window.location.reload();
    } catch (err: any) {
      setError(err.message || "Unable to schedule appointment");
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(id: string, status: Status) {
    setBusyId(id);
    try {
      await onStatusChange(id, status);
      // Update detailAppt in place if open
      if (detailAppt?.id === id) setDetailAppt({ ...detailAppt, status });
      window.location.reload();
    } catch (err: any) {
      window.alert(err.message || "Unable to update appointment");
      setBusyId(null);
    }
  }

  function openManagementModal(appointment: AppointmentRow) {
    setDetailAppt(appointment);
    setManageMode("manage");
    setManagementAction(null);
    setManagementNotes(appointment.notes || "");
    setCancelReason("");
    setRescheduleDate("");
    setManagementError("");
  }

  function closeManagementModal() {
    setDetailAppt(null);
    setManageMode("view");
    setManagementAction(null);
    setManagementNotes("");
    setCancelReason("");
    setRescheduleDate("");
    setManagementError("");
    setLinkedDocRequest(null);
  }

  async function submitManagement() {
    if (!detailAppt || !managementAction) return;

    setManagementSaving(true);
    setManagementError("");

    try {
      let newStatus: Status = detailAppt.status;
      let notes = managementNotes.trim();
      let reschedule: string | null = null;
      let reason = "";

      switch (managementAction) {
        case "complete":
          newStatus = "Completed";
          if (!notes) notes = "Appointment completed successfully.";
          break;
        case "cancel":
          newStatus = "Cancelled";
          if (!cancelReason.trim()) {
            setManagementError("Please provide a cancellation reason.");
            setManagementSaving(false);
            return;
          }
          reason = cancelReason.trim();
          break;
        case "no-show":
          newStatus = "No-Show";
          notes = notes || "Resident did not show up for appointment.";
          break;
        case "reschedule":
          if (!rescheduleDate) {
            setManagementError("Please select a new date and time.");
            setManagementSaving(false);
            return;
          }
          const newDate = new Date(rescheduleDate);
          if (newDate <= new Date()) {
            setManagementError("Reschedule date must be in the future.");
            setManagementSaving(false);
            return;
          }
          reschedule = newDate.toISOString();
          newStatus = "Approved"; // Keep as approved after reschedule
          notes = notes || `Rescheduled from ${new Date(detailAppt.schedule_date).toLocaleString("en-PH")}`;
          break;
      }

      await onManage({
        id: detailAppt.id,
        status: newStatus,
        notes,
        reschedule_date: reschedule,
        cancel_reason: reason,
      });

      window.location.reload();
    } catch (err: any) {
      setManagementError(err.message || "Failed to update appointment");
    } finally {
      setManagementSaving(false);
    }
  }

  return (
    <>
      {/* Header */}
      <div className="flex items-center justify-between border-b pb-5">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Appointments Schedule</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Resident appointments. Staff can also book on behalf of residents who can&apos;t use the app.
          </p>
        </div>
        <button
          onClick={() => openModal(selectedDay ?? undefined)}
          className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow hover:bg-primary/95"
        >
          <Plus className="h-4 w-4" /> Schedule Appointment
        </button>
      </div>

      {/* Calendar + Side panel */}
      <div className="flex gap-4 items-start">

        {/* ── Calendar ── */}
        <div className="flex-1 min-w-0 rounded-2xl border bg-card shadow-sm overflow-hidden">
          {/* Month nav */}
          <div className="flex items-center justify-between px-6 py-4 border-b bg-muted/30">
            <button onClick={prevMonth} className="rounded-lg p-1.5 hover:bg-muted transition-colors" title="Previous month">
              <ChevronLeft className="h-5 w-5 text-muted-foreground" />
            </button>
            <h2 className="text-base font-bold tracking-tight">
              {MONTHS[viewMonth]} {viewYear}
            </h2>
            <button onClick={nextMonth} className="rounded-lg p-1.5 hover:bg-muted transition-colors" title="Next month">
              <ChevronRight className="h-5 w-5 text-muted-foreground" />
            </button>
          </div>

          {/* Day-of-week headers */}
          <div className="grid grid-cols-7 border-b bg-muted/20">
            {DAYS.map((d) => (
              <div key={d} className="py-2 text-center text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                {d}
              </div>
            ))}
          </div>

          {/* Calendar grid */}
          <div className="grid grid-cols-7 divide-x divide-y border-b">
            {calendarDays.map((day, idx) => {
              if (!day) {
                return <div key={`empty-${idx}`} className="h-28 bg-muted/10" />;
              }
              const key = dayKey(day);
              const dayAppts = apptsByDay.get(key) || [];
              const isToday = isSameDay(day, today);
              const isSelected = selectedDay ? isSameDay(day, selectedDay) : false;
              const isPast = day < today && !isToday;

              return (
                <div
                  key={key}
                  onClick={() => setSelectedDay(day)}
                  className={`h-28 flex flex-col p-1.5 cursor-pointer transition-colors overflow-hidden
                    ${isSelected ? "bg-primary/8 ring-2 ring-inset ring-primary/40" : "hover:bg-muted/30"}
                    ${isPast ? "opacity-60" : ""}
                  `}
                >
                  {/* Day number */}
                  <div className="flex items-center justify-between mb-1">
                    <span className={`text-xs font-bold w-6 h-6 flex items-center justify-center rounded-full
                      ${isToday ? "bg-primary text-primary-foreground" : isSelected ? "text-primary" : "text-foreground"}`}>
                      {day.getDate()}
                    </span>
                    {dayAppts.length > 0 && (
                      <span className="text-[9px] font-bold text-muted-foreground">{dayAppts.length}</span>
                    )}
                  </div>

                  {/* Appointment pills (max 3, then overflow) */}
                  <div className="flex flex-col gap-0.5 overflow-hidden">
                    {dayAppts.slice(0, 2).map((a) => (
                      <div
                        key={a.id}
                        className={`flex items-center gap-1 rounded px-1 py-0.5 text-[10px] font-semibold truncate border ${STATUS_STYLES[a.status]}`}
                      >
                        <span className={`shrink-0 h-1.5 w-1.5 rounded-full ${STATUS_DOT[a.status]}`} />
                        <span className="truncate">
                          {a.resident ? `${a.resident.last_name}` : "Resident"}
                        </span>
                      </div>
                    ))}
                    {dayAppts.length > 2 && (
                      <div className="text-[9px] font-semibold text-muted-foreground pl-1">
                        +{dayAppts.length - 2} more
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Legend */}
          <div className="flex items-center gap-4 px-6 py-3 text-[11px] text-muted-foreground bg-muted/10">
            {(["Pending","Approved","Completed","Cancelled","No-Show"] as Status[]).map(s => (
              <div key={s} className="flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${STATUS_DOT[s]}`} />
                {s}
              </div>
            ))}
          </div>
        </div>

        {/* ── Side panel: selected day ── */}
        <div className="w-72 shrink-0 rounded-2xl border bg-card shadow-sm overflow-hidden">
          <div className="border-b px-4 py-3 bg-muted/20 flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-bold">
              {selectedDay
                ? selectedDay.toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric" })
                : "Select a day"}
            </span>
          </div>

          {!selectedDay ? (
            <p className="p-6 text-xs text-center text-muted-foreground">Click a day on the calendar to view appointments.</p>
          ) : selectedDayAppts.length === 0 ? (
            <div className="p-6 text-center space-y-3">
              <p className="text-xs text-muted-foreground">No appointments on this day.</p>
              <button
                onClick={() => openModal(selectedDay)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
              >
                <Plus className="h-3.5 w-3.5" /> Add appointment
              </button>
            </div>
          ) : (
            <ul className="divide-y max-h-[560px] overflow-y-auto">
              {selectedDayAppts.map((a) => {
                const time = new Date(a.schedule_date).toLocaleTimeString("en-PH", { hour: "2-digit", minute: "2-digit" });
                return (
                  <li
                    key={a.id}
                    onClick={() => setDetailAppt(a)}
                    className="px-4 py-3 hover:bg-muted/30 cursor-pointer transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground truncate">
                          {a.resident ? `${a.resident.first_name} ${a.resident.last_name}` : "Resident"}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">{a.type}</p>
                        <div className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                          <Clock className="h-3 w-3" /> {time}
                        </div>
                      </div>
                      <span className={`shrink-0 mt-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full border ${STATUS_STYLES[a.status]}`}>
                        {a.status}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* ── Comprehensive Appointment Management Modal ── */}
      {detailAppt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm" onClick={closeManagementModal}>
          <div className="w-full max-w-2xl rounded-2xl border bg-card shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
            {/* Header */}
            <div className="flex items-start justify-between px-6 py-4 border-b bg-muted/20">
              <div>
                <h2 className="font-bold text-lg">Appointment Management</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {manageMode === "view" ? "View details and manage status" : "Complete, cancel, reschedule, or mark as no-show"}
                </p>
              </div>
              <button onClick={closeManagementModal} className="rounded-lg p-1.5 hover:bg-muted transition-colors">
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[70vh] overflow-y-auto">
              {/* Appointment Details */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-foreground">Appointment Details</h3>
                <div className="rounded-xl border bg-muted/20 divide-y text-sm">
                  <div className="flex items-center gap-3 px-4 py-3">
                    <User className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div className="flex-1">
                      <p className="text-xs text-muted-foreground">Resident</p>
                      <p className="font-semibold">
                        {detailAppt.resident ? `${detailAppt.resident.first_name} ${detailAppt.resident.last_name}` : "Resident"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 px-4 py-3">
                    <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div className="flex-1">
                      <p className="text-xs text-muted-foreground">Type</p>
                      <p className="font-semibold">{detailAppt.type}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 px-4 py-3">
                    <CalendarDays className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div className="flex-1">
                      <p className="text-xs text-muted-foreground">Scheduled Date & Time</p>
                      <p className="font-semibold">{new Date(detailAppt.schedule_date).toLocaleString("en-PH", { dateStyle: "long", timeStyle: "short" })}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 px-4 py-3">
                    <Clock className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div className="flex-1">
                      <p className="text-xs text-muted-foreground">Status</p>
                      <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-xs font-bold border ${STATUS_STYLES[detailAppt.status]}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[detailAppt.status]}`} />
                        {detailAppt.status}
                      </span>
                    </div>
                  </div>
                  {detailAppt.notes && (
                    <div className="flex gap-3 px-4 py-3">
                      <AlertCircle className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <p className="text-xs text-muted-foreground">Notes</p>
                        <p className="text-sm">{detailAppt.notes}</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Linked Document Request */}
              {detailAppt.document_request_id && (
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                    <FileText className="h-4 w-4" />
                    Linked Document Request
                  </h3>
                  {loadingDocRequest ? (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground px-4 py-3 rounded-xl border bg-muted/10">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Loading document details...
                    </div>
                  ) : linkedDocRequest ? (
                    <div className="rounded-xl border bg-blue-50/50 p-4 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 space-y-1">
                          <p className="text-sm font-bold text-blue-900">{linkedDocRequest.document_type.name}</p>
                          <p className="text-xs text-blue-700">
                            Status: <span className="font-semibold">{linkedDocRequest.status}</span>
                          </p>
                          <p className="text-xs text-blue-600">
                            Requested: {new Date(linkedDocRequest.requested_date).toLocaleDateString("en-PH")}
                          </p>
                        </div>
                        <a
                          href={`/documents/requests`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 hover:underline"
                        >
                          View Request <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground px-4 py-3 rounded-xl border bg-muted/10">
                      Document request not found or no longer available.
                    </p>
                  )}
                </div>
              )}

              {/* Audit Trail Info */}
              <div className="text-xs text-muted-foreground px-4 py-3 rounded-xl border bg-muted/10">
                <p><strong>Created:</strong> {new Date(detailAppt.created_at).toLocaleString("en-PH")}</p>
                <p className="mt-1"><strong>ID:</strong> {detailAppt.id}</p>
              </div>

              {manageMode === "view" ? (
                /* View Mode: Quick Actions */
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-foreground">Quick Actions</h3>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      onClick={() => { setManageMode("manage"); setManagementAction("complete"); }}
                      disabled={detailAppt.status === "Completed" || detailAppt.status === "Cancelled"}
                      className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 font-semibold text-sm hover:bg-emerald-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Mark Complete
                    </button>
                    <button
                      onClick={() => { setManageMode("manage"); setManagementAction("no-show"); }}
                      disabled={detailAppt.status === "Completed" || detailAppt.status === "Cancelled"}
                      className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-red-200 bg-red-50 text-red-700 font-semibold text-sm hover:bg-red-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <XCircle className="h-4 w-4" />
                      No-Show
                    </button>
                    <button
                      onClick={() => { setManageMode("manage"); setManagementAction("reschedule"); }}
                      disabled={detailAppt.status === "Completed" || detailAppt.status === "Cancelled"}
                      className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 font-semibold text-sm hover:bg-blue-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Edit3 className="h-4 w-4" />
                      Reschedule
                    </button>
                    <button
                      onClick={() => { setManageMode("manage"); setManagementAction("cancel"); }}
                      disabled={detailAppt.status === "Completed" || detailAppt.status === "Cancelled"}
                      className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-gray-200 bg-gray-50 text-gray-700 font-semibold text-sm hover:bg-gray-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <X className="h-4 w-4" />
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                /* Manage Mode: Action Forms */
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => setManageMode("view")}
                      className="text-xs font-semibold text-muted-foreground hover:text-foreground"
                    >
                      ← Back to view
                    </button>
                  </div>

                  {managementError && (
                    <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">
                      {managementError}
                    </div>
                  )}

                  {managementAction === "complete" && (
                    <div className="space-y-3">
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                        <div className="flex items-start gap-3">
                          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                          <div>
                            <h4 className="font-bold text-sm text-emerald-900">Mark as Completed</h4>
                            <p className="text-xs text-emerald-700 mt-1">
                              This will mark the appointment as completed. If linked to a document pickup, the document will be marked as &quot;Released&quot;.
                            </p>
                          </div>
                        </div>
                      </div>
                      <label className={labelClass}>
                        Completion Notes (Optional)
                        <textarea
                          value={managementNotes}
                          onChange={(e) => setManagementNotes(e.target.value)}
                          placeholder="e.g., Document successfully picked up with valid ID"
                          rows={3}
                          className={inputClass}
                        />
                      </label>
                    </div>
                  )}

                  {managementAction === "cancel" && (
                    <div className="space-y-3">
                      <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
                        <div className="flex items-start gap-3">
                          <X className="h-5 w-5 text-gray-600 shrink-0 mt-0.5" />
                          <div>
                            <h4 className="font-bold text-sm text-gray-900">Cancel Appointment</h4>
                            <p className="text-xs text-gray-700 mt-1">
                              Provide a reason for cancellation. The resident will be notified.
                            </p>
                          </div>
                        </div>
                      </div>
                      <label className={labelClass}>
                        Cancellation Reason <span className="text-red-500">*</span>
                        <textarea
                          required
                          value={cancelReason}
                          onChange={(e) => setCancelReason(e.target.value)}
                          placeholder="e.g., Resident requested cancellation, Document no longer needed"
                          rows={3}
                          className={inputClass}
                        />
                      </label>
                    </div>
                  )}

                  {managementAction === "no-show" && (
                    <div className="space-y-3">
                      <div className="rounded-xl border border-red-200 bg-red-50 p-4">
                        <div className="flex items-start gap-3">
                          <XCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
                          <div>
                            <h4 className="font-bold text-sm text-red-900">Mark as No-Show</h4>
                            <p className="text-xs text-red-700 mt-1">
                              Resident did not appear at the scheduled time. This is tracked for administrative purposes.
                            </p>
                          </div>
                        </div>
                      </div>
                      <label className={labelClass}>
                        Additional Notes (Optional)
                        <textarea
                          value={managementNotes}
                          onChange={(e) => setManagementNotes(e.target.value)}
                          placeholder="e.g., Called to confirm, no response"
                          rows={2}
                          className={inputClass}
                        />
                      </label>
                    </div>
                  )}

                  {managementAction === "reschedule" && (
                    <div className="space-y-3">
                      <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                        <div className="flex items-start gap-3">
                          <Edit3 className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
                          <div>
                            <h4 className="font-bold text-sm text-blue-900">Reschedule Appointment</h4>
                            <p className="text-xs text-blue-700 mt-1">
                              Change the appointment date and time. The resident will be notified of the change.
                            </p>
                          </div>
                        </div>
                      </div>
                      <label className={labelClass}>
                        New Date &amp; Time <span className="text-red-500">*</span>
                        <input
                          type="datetime-local"
                          required
                          value={rescheduleDate}
                          onChange={(e) => setRescheduleDate(e.target.value)}
                          min={toLocalInputValue(new Date())}
                          max="2100-12-31T23:59"
                          className={inputClass}
                        />
                      </label>
                      <label className={labelClass}>
                        Reschedule Reason (Optional)
                        <textarea
                          value={managementNotes}
                          onChange={(e) => setManagementNotes(e.target.value)}
                          placeholder="e.g., Staff unavailable, Resident requested different time"
                          rows={2}
                          className={inputClass}
                        />
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="flex items-center justify-between gap-3 px-6 py-4 border-t bg-muted/10">
              {manageMode === "view" ? (
                <>
                  <div className="text-xs text-muted-foreground">
                    Use quick actions to manage this appointment
                  </div>
                  <button
                    onClick={closeManagementModal}
                    className="rounded-xl border px-5 py-2.5 text-sm font-semibold hover:bg-muted transition-colors"
                  >
                    Close
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setManageMode("view")}
                    disabled={managementSaving}
                    className="rounded-xl border px-5 py-2.5 text-sm font-semibold hover:bg-muted transition-colors disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={submitManagement}
                    disabled={managementSaving}
                    className="flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-50 hover:bg-primary/95 transition-colors"
                  >
                    {managementSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                    {managementAction === "complete" && "Mark Complete"}
                    {managementAction === "cancel" && "Cancel Appointment"}
                    {managementAction === "no-show" && "Mark No-Show"}
                    {managementAction === "reschedule" && "Reschedule"}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Schedule Appointment Modal ── */}
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <form onSubmit={submit} className="w-full max-w-lg space-y-4 rounded-2xl border bg-card p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold">Schedule Appointment</h2>
                <p className="text-xs text-muted-foreground">Booked by staff on behalf of a resident. Saved as Approved.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-1.5 hover:bg-muted transition-colors">
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
            {error && <p className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</p>}

            <div>
              <span className={labelClass}>Resident</span>
              <div className="relative mt-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setForm({ ...form, resident_id: "" }); }}
                  placeholder="Search verified resident by name"
                  className="w-full rounded-xl border bg-background py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
              <select
                required
                size={Math.min(5, Math.max(2, matches.length))}
                value={form.resident_id}
                onChange={(e) => setForm({ ...form, resident_id: e.target.value })}
                aria-label="Matching residents"
                className="mt-2 w-full rounded-xl border bg-background px-2 py-1 text-sm outline-none focus:ring-2 focus:ring-primary/30"
              >
                {matches.length === 0 && <option value="" disabled>No matching verified residents</option>}
                {matches.map((r) => <option key={r.id} value={r.id}>{r.last_name}, {r.first_name}</option>)}
              </select>
            </div>

            <label className={labelClass}>
              Purpose
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className={inputClass}>
                {APPOINTMENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            {form.type === "Other" && (
              <label className={labelClass}>
                Describe purpose
                <input
                  required
                  maxLength={50}
                  value={form.customType}
                  onChange={(e) => setForm({ ...form, customType: e.target.value })}
                  className={inputClass}
                  placeholder="e.g. Barangay ID follow-up"
                />
              </label>
            )}

            <label className={labelClass}>
              Date &amp; time
              <input
                type="datetime-local"
                required
                min={toLocalInputValue(new Date())}
                max="2100-12-31T23:59"
                value={form.when}
                onChange={(e) => setForm({ ...form, when: e.target.value })}
                className={inputClass}
              />
            </label>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="rounded-xl border px-4 py-2 text-sm font-semibold hover:bg-muted transition-colors">Cancel</button>
              <button disabled={saving} className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />} Schedule
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
