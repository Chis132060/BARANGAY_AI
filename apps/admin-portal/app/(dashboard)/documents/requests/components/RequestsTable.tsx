"use client";

import { AdminTable } from "@/components/ui/AdminTable";
import { useState } from "react";
import { FileText, Printer, CheckCircle, Clock, MapPin, DollarSign, Eye } from "lucide-react";
import type { DocumentRequestItem } from "../../actions";
import type { DocumentTemplateSettings } from "@/lib/template-settings-schema";
import { formatRequestReference } from "@/lib/request-receipt";
import { fetchVerifiedResidentPhoto } from "@/app/(dashboard)/residents/actions";
import { useAuth } from "@/components/auth-provider";
import { CertificateTemplateModal } from "./CertificateTemplateModal";

const STATUS_STYLES: Record<string, string> = {
  Pending: "bg-yellow-100 text-yellow-800 border-yellow-200",
  "Under Review": "bg-blue-100 text-blue-800 border-blue-200",
  Approved: "bg-indigo-100 text-indigo-800 border-indigo-200",
  "Ready for Pickup": "bg-emerald-100 text-emerald-800 border-emerald-300 font-extrabold",
  Released: "bg-purple-100 text-purple-800 border-purple-200",
  Completed: "bg-green-100 text-green-800 border-green-200",
  Rejected: "bg-red-100 text-red-800 border-red-200",
};

interface RequestsTableProps {
  requests: DocumentRequestItem[];
  searchQuery?: string;
  initialTemplateSettings?: DocumentTemplateSettings;
  onAction: (
    requestId: string,
    status: string,
    remarks?: string,
    customFee?: number,
    paymentStatus?: "Unpaid" | "Paid" | "Waived" | "Free",
    pickupInstructions?: string,
    paymentDueDate?: string,
    paymentReference?: string,
    paymentNotes?: string
  ) => Promise<void>;
  onVerifyPayment: (
    paymentId: string,
    requestId: string,
    status: "Paid" | "Rejected",
    remarks?: string
  ) => Promise<void>;
  onRecordPayment: (
    requestId: string,
    input: { payment_status: "Paid" | "Waived" | "Unpaid"; reference?: string; notes?: string }
  ) => Promise<boolean>;
}

export function RequestsTable({ requests, searchQuery, initialTemplateSettings, onAction, onVerifyPayment, onRecordPayment }: RequestsTableProps) {
  const { hasPermission } = useAuth();
  const canEditDocs = hasPermission("documents", "canEdit");
  const canApproveDocs = hasPermission("documents", "canApprove");
  const [selectedForCert, setSelectedForCert] = useState<DocumentRequestItem | null>(null);
  const [registeredIdPreview, setRegisteredIdPreview] = useState<string | null>(null);
  const [registeredIdError, setRegisteredIdError] = useState("");
  const [registeredIdLoading, setRegisteredIdLoading] = useState<string | null>(null);
  async function openVerifiedRegisteredId(residentId: string) {
    setRegisteredIdError("");
    setRegisteredIdLoading(residentId);
    try {
      const shortLivedUrl = await fetchVerifiedResidentPhoto(residentId);
      if (!shortLivedUrl) throw new Error("Saved ID unavailable. Ask resident for an updated photo.");
      setRegisteredIdPreview(shortLivedUrl);
    } catch (error) {
      setRegisteredIdError(error instanceof Error ? error.message : "Unable to open registered ID.");
    } finally { setRegisteredIdLoading(null); }
  }

  const activeSearch = (searchQuery ?? "").trim();
  const visibleRequests = requests.filter((req) => {
    if (!activeSearch) return true;
    const q = activeSearch.toLowerCase();
    const compact = activeSearch.replace(/\s/g, "").toLowerCase();
    const residentName = req.resident ? `${req.resident.first_name} ${req.resident.last_name}`.toLowerCase() : "";
    const docName = (req.document_type?.name || "").toLowerCase();
    return (
      formatRequestReference(req.id).toLowerCase().includes(compact) ||
      req.id.toLowerCase().includes(q) ||
      residentName.includes(q) ||
      docName.includes(q)
    );
  });
  const [pickupModalReq, setPickupModalReq] = useState<DocumentRequestItem | null>(null);

  // Pickup Form State
  const [pickupFee, setPickupFee] = useState<number>(50);
  const [pickupPaymentStatus, setPickupPaymentStatus] = useState<"Unpaid" | "Paid" | "Waived" | "Free">("Unpaid");
  const [pickupInstructions, setPickupInstructions] = useState("Please proceed to Window 2 with 1 Valid ID and exact payment.");
  const [paymentDueDate, setPaymentDueDate] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectReq, setRejectReq] = useState<DocumentRequestItem | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [unpaidPrompt, setUnpaidPrompt] = useState<{ req: DocumentRequestItem; status: "Released" | "Completed" } | null>(null);
  const [paymentReq, setPaymentReq] = useState<DocumentRequestItem | null>(null);
  const [payThen, setPayThen] = useState<"Released" | "Completed" | null>(null);
  const [payStatus, setPayStatus] = useState<"Paid" | "Waived" | "Unpaid">("Paid");
  const [payReference, setPayReference] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [payError, setPayError] = useState("");
  const [paySaving, setPaySaving] = useState(false);

  /** Release / Complete, offering to record payment first if a fee is still outstanding. */
  const isSettled = (req: DocumentRequestItem) => (req.fee_amount ?? 0) <= 0 || ["Paid", "Free", "Waived"].includes(req.payment_status || "");

  const runAdvance = async (req: DocumentRequestItem, status: "Released" | "Completed") => {
    setBusyId(req.id);
    try {
      await onAction(req.id, status);
    } finally {
      setBusyId(null);
    }
  };

  const advance = (req: DocumentRequestItem, status: "Released" | "Completed") => {
    if (!isSettled(req)) {
      setUnpaidPrompt({ req, status });
      return;
    }
    void runAdvance(req, status);
  };

  const generateAutoOrRef = (requestId: string) =>
    `OR-${new Date().getFullYear()}-${requestId.slice(0, 8).toUpperCase()}`;

  const openPayment = (req: DocumentRequestItem, then?: "Released" | "Completed") => {
    setPaymentReq(req);
    setPayThen(then ?? null);
    setPayStatus(req.payment_status === "Waived" ? "Waived" : "Paid");
    setPayReference(req.payment_reference || generateAutoOrRef(req.id));
    setPayNotes(req.payment_notes || "");
    setPayError("");
    setUnpaidPrompt(null);
  };

  const savePayment = async () => {
    if (!paymentReq) return;
    const autoRef = payReference.trim() || generateAutoOrRef(paymentReq.id);
    setPaySaving(true); setPayError("");
    const ok = await onRecordPayment(paymentReq.id, { payment_status: payStatus, reference: autoRef, notes: payNotes });
    setPaySaving(false);
    if (!ok) { setPayError("Could not save the payment. See the message at the bottom-right."); return; }
    const target = paymentReq;
    const next = payThen;
    setPaymentReq(null);
    setPayThen(null);
    if (next) await runAdvance(target, next);
  };

  const confirmReject = async () => {
    if (!rejectReq || !rejectReason.trim()) return;
    setBusyId(rejectReq.id);
    try {
      await onAction(rejectReq.id, "Rejected", rejectReason.trim());
      setRejectReq(null);
    } finally {
      setBusyId(null);
    }
  };

  const openPickupModal = (req: DocumentRequestItem) => {
    setPickupModalReq(req);
    const hasStoredFee = typeof req.fee_amount === "number" && Number.isFinite(req.fee_amount) && req.fee_amount >= 0;
    const defaultFee = hasStoredFee ? (req.fee_amount as number) : (req.document_type?.name?.toLowerCase().includes("indigency") ? 0 : 50);
    const allowedPayStatuses = ["Unpaid", "Paid", "Waived", "Free"] as const;
    const initialPayStatus =
      defaultFee === 0
        ? "Free"
        : allowedPayStatuses.includes(req.payment_status as any)
        ? (req.payment_status as "Unpaid" | "Paid" | "Waived" | "Free")
        : "Unpaid";
    setPickupFee(defaultFee);
    setPickupPaymentStatus(initialPayStatus);
    setPickupInstructions(req.pickup_instructions || "Please proceed to Window 2 with 1 Valid ID and exact payment.");
    setPaymentDueDate(req.payment_due_date ? req.payment_due_date.slice(0, 10) : "");
    setPaymentReference(req.payment_reference || generateAutoOrRef(req.id));
    setPaymentNotes(req.payment_notes || "");
  };

  const handleConfirmPickup = async () => {
    if (!pickupModalReq) return;
    setLoading(true);
    try {
      await onAction(
        pickupModalReq.id,
        "Ready for Pickup",
        pickupModalReq.remarks,
        pickupFee,
        pickupPaymentStatus,
        pickupInstructions,
        paymentDueDate,
        paymentReference,
        paymentNotes
      );
      setPickupModalReq(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {registeredIdError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{registeredIdError}</p>}
      {registeredIdPreview && <div role="dialog" aria-modal="true" aria-label="Verified resident ID photo" className="fixed inset-0 z-[80] flex flex-col items-center justify-center bg-black/85 p-5">
        <button type="button" onClick={()=>setRegisteredIdPreview(null)} className="mb-4 min-h-11 rounded-xl bg-white px-5 py-2 font-semibold text-slate-900">Close private ID preview</button>
        <img src={registeredIdPreview} alt="Verified resident's registration ID" className="max-h-[75vh] max-w-full rounded-xl object-contain"/>
        <p className="mt-3 text-sm text-white">Temporary signed preview — do not share or download.</p>
      </div>}
      <div className="bg-card rounded-2xl border shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <AdminTable className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b bg-muted/40 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                <th className="px-6 py-4">Resident / Applicant</th>
                <th className="px-6 py-4">Document Type</th>
                <th className="px-6 py-4">Fee &amp; Payment</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4">Purpose / Remarks</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-sm">
              {visibleRequests.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-muted-foreground font-medium">
                    No document requests found in this queue.
                  </td>
                </tr>
              ) : (
                visibleRequests.map((req) => {
                  const isFree = req.fee_amount === 0 || req.payment_status === "Free";
                  const busy = busyId === req.id;
                  return (
                    <tr key={req.id} className="hover:bg-muted/10 transition-colors">
                      {/* Resident Info */}
                      <td className="px-6 py-4">
                        <div className="font-semibold text-foreground">
                          {req.resident ? `${req.resident.last_name}, ${req.resident.first_name}` : "Walk-In / Online Applicant"}
                        </div>
                        <p className="mt-1 break-all font-mono text-[10px] text-blue-700">Ref: {formatRequestReference(req.id)}</p>
                        <div className="text-xs text-muted-foreground">
                          {req.resident?.addresses?.[0]?.purok || "Barangay Resident"}
                          {req.session_id && (
                            <span className="ml-1.5 font-mono text-[10px] text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">
                              Batch: {req.session_id.slice(0, 8)}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Document Type */}
                      <td className="px-6 py-4">
                        <div className="font-medium text-foreground">
                          {req.document_type ? req.document_type.name : "Barangay Document"}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {new Date(req.requested_date).toLocaleDateString()}
                        </div>
                      </td>

                      {/* Fee & Payment */}
                      <td className="px-6 py-4">
                        <div className="font-bold text-xs">
                          {isFree ? (
                            <span className="text-emerald-600">FREE</span>
                          ) : (
                            <span className="text-blue-700">₱{(req.fee_amount ?? 0).toFixed(2)}</span>
                          )}
                        </div>
                        <div className="text-[10px] text-muted-foreground mt-1">
                          <span className={`inline-block px-1.5 py-0.5 rounded font-semibold ${
                            req.payment_status === "Paid" ? "bg-emerald-100 text-emerald-800" : 
                            req.payment_status === "Pending" ? "bg-amber-100 text-amber-800 border border-amber-200 animate-pulse" :
                            req.payment_status === "Rejected" ? "bg-red-100 text-red-800" :
                            "bg-gray-100 text-gray-700"
                          }`}>
                            {req.payment_status || (isFree ? "Free" : "Unpaid")}
                          </span>
                          {canApproveDocs && !isFree && req.status !== "Rejected" && (
                            <button
                              type="button"
                              onClick={() => openPayment(req)}
                              className="mt-1 block text-[10px] font-semibold text-blue-600 hover:underline"
                            >
                              {req.payment_status === "Paid" || req.payment_status === "Waived" ? "Edit payment" : "Record payment"}
                            </button>
                          )}
                        </div>
                      </td>

                      {/* Status */}
                      <td className="px-6 py-4">
                        <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${STATUS_STYLES[req.status] || "bg-gray-100 text-gray-700"}`}>
                          {req.status}
                        </span>
                      </td>

                      {/* Remarks / Form Data */}
                      <td className="px-6 py-4 text-xs text-muted-foreground max-w-xs">
                        {(() => {
                          const FIELD_LABELS: Record<string, string> = {
                            incomeBracket: "Income",
                            assistanceType: "Assistance",
                            yearsResiding: "Years Residing",
                            dependentsCount: "Dependents",
                            idType: "ID Type",
                            businessName: "Business",
                            businessNature: "Nature",
                            requirementsStatus: "Requirements",
                          };
                          const SKIP_KEYS = new Set(["purpose", "contactNumber", "requestedVia", "attachments", "files"]);
                          const purpose = req.form_data?.purpose || req.remarks;
                          const extras = req.form_data
                            ? Object.entries(req.form_data)
                                .filter(([k, v]) =>
                                  !SKIP_KEYS.has(k) &&
                                  v !== null &&
                                  v !== undefined &&
                                  v !== "" &&
                                  typeof v !== "object"
                                )
                                .slice(0, 2)
                            : [];
                          return (
                            <div className="flex flex-col gap-0.5">
                              <span className="font-medium text-foreground leading-snug line-clamp-2">
                                {purpose || "—"}
                              </span>
                              {req.status === "Rejected" && req.remarks && req.remarks !== purpose && (
                                <span className="text-[10px] font-semibold text-red-600 line-clamp-2">Reason: {req.remarks}</span>
                              )}
                              {Array.isArray(req.form_data?.attachments) && req.form_data.attachments.some(
                                (item: {source?: string}) => item.source === "verified_registration_id_on_file"
                              ) && (
                                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-xs text-emerald-950">
                                  Registered ID reused (already linked to this verified resident).
                                  <button type="button" onClick={() => void openVerifiedRegisteredId(req.resident_id)}
                                    disabled={registeredIdLoading===req.resident_id}
                                    className="mt-2 block min-h-9 rounded-lg bg-emerald-800 px-3 py-1.5 font-semibold text-white">
                                    {registeredIdLoading===req.resident_id?"Opening…":"View registered ID (authorized reviewer)"}
                                  </button>
                                </div>
                              )}
                              {Array.isArray(req.form_data?.attachments) && req.form_data.attachments.some(
                                (item: {source?: string}) => item.source === "resident_profile_address_for_staff_review"
                              ) && (
                                <span className="text-xs font-semibold text-amber-800">
                                  Residency profile submitted as evidence — staff must verify the address; not an official certificate.
                                </span>
                              )}
                              {extras.map(([k, v]) => (
                                <span key={k} className="text-[10px] text-gray-400">
                                  {FIELD_LABELS[k] ?? k.replace(/([A-Z])/g, " $1").trim()}: {String(v)}
                                </span>
                              ))}
                            </div>
                          );
                        })()}
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-4 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {/* Generate Filled Out Certificate Button */}
                        <button
                          onClick={() => setSelectedForCert(req)}
                          title="Generate and Print Official Certificate"
                          className="px-2.5 py-1.5 text-xs font-semibold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg transition-all inline-flex items-center gap-1"
                        >
                          <Printer className="h-3.5 w-3.5" /> Print
                        </button>

                        {/* Payment Verification Action */}
                        {canApproveDocs && req.payment_status === "Pending" && req.payments && req.payments.find(p => p.status === 'Pending') && (
                          <div className="flex gap-1">
                            <button
                              onClick={() => {
                                const p = req.payments?.find(p => p.status === 'Pending');
                                if (p) onVerifyPayment(p.id, req.id, "Paid");
                              }}
                              className="px-2.5 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-all shadow-xs"
                            >
                              Verify GCash
                            </button>
                            <button
                              onClick={() => {
                                const p = req.payments?.find(p => p.status === 'Pending');
                                const reason = prompt("Enter rejection reason:");
                                if (p && reason) onVerifyPayment(p.id, req.id, "Rejected", reason);
                              }}
                              className="px-2.5 py-1.5 text-xs font-semibold bg-red-100 hover:bg-red-200 text-red-700 rounded-lg transition-all"
                            >
                              Reject Pay
                            </button>
                          </div>
                        )}

                        {/* Status Actions */}
                        {req.status === "Pending" && (canEditDocs || canApproveDocs) && (
                          <button
                            disabled={busy}
                            onClick={() => {
                              setBusyId(req.id);
                              void onAction(req.id, "Under Review").finally(() => setBusyId(null));
                            }}
                            className="px-2.5 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-all shadow-xs disabled:opacity-50"
                          >
                            Under Review
                          </button>
                        )}

                        {canApproveDocs && (req.status === "Pending" || req.status === "Under Review") && (
                          <>
                            <button
                              disabled={busy}
                              onClick={() => openPickupModal(req)}
                              className="px-2.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-all shadow-xs disabled:opacity-50"
                            >
                              Ready for Pickup
                            </button>
                            <button
                              disabled={busy}
                              onClick={() => { setRejectReq(req); setRejectReason(""); }}
                              className="px-2.5 py-1.5 text-xs font-semibold bg-destructive hover:bg-destructive/90 text-destructive-foreground rounded-lg transition-all disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </>
                        )}

                        {canApproveDocs && req.status === "Approved" && (
                          <button
                            disabled={busy}
                            onClick={() => openPickupModal(req)}
                            className="px-2.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-all disabled:opacity-50"
                          >
                            Ready for Pickup
                          </button>
                        )}

                        {canApproveDocs && req.status === "Ready for Pickup" && (
                          <button
                            disabled={busy}
                            onClick={() => advance(req, "Released")}
                            className="px-2.5 py-1.5 text-xs font-semibold bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-all disabled:opacity-50"
                          >
                            {busy ? "Saving…" : "Mark Released"}
                          </button>
                        )}

                        {canApproveDocs && req.status === "Released" && (
                          <button
                            disabled={busy}
                            onClick={() => advance(req, "Completed")}
                            className="px-2.5 py-1.5 text-xs font-semibold bg-muted hover:bg-accent text-foreground border rounded-lg transition-all disabled:opacity-50"
                          >
                            {busy ? "Saving…" : "Complete"}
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

      {/* Official Certificate Generator Modal */}
      {selectedForCert && (
        <CertificateTemplateModal
          request={selectedForCert}
          initialTemplateSettings={initialTemplateSettings}
          isOpen={!!selectedForCert}
          onClose={() => setSelectedForCert(null)}
        />
      )}

      {/* Reject Request Modal */}
      {rejectReq && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4 border">
            <div>
              <h3 className="font-bold text-sm text-gray-900">Reject request</h3>
              <p className="text-xs text-muted-foreground">
                {rejectReq.document_type?.name} · {rejectReq.resident ? `${rejectReq.resident.first_name} ${rejectReq.resident.last_name}` : "Applicant"}
              </p>
            </div>
            <div className="text-xs">
              <label className="block font-bold text-gray-700 mb-1">Reason (shown to the resident)</label>
              <textarea
                autoFocus
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Please bring a valid ID and proof of residency."
                className="w-full border rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-red-400"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setRejectReq(null)} className="px-3.5 py-2 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-100">Cancel</button>
              <button
                type="button"
                disabled={!rejectReason.trim() || busyId === rejectReq.id}
                onClick={confirmReject}
                className="px-4 py-2 rounded-lg text-xs font-bold bg-red-600 hover:bg-red-700 text-white disabled:opacity-50"
              >
                {busyId === rejectReq.id ? "Rejecting…" : "Reject request"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unpaid Fee Prompt Modal */}
      {unpaidPrompt && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-2xl border space-y-4">
            <div>
              <h3 className="font-bold text-sm text-gray-900">Outstanding fee</h3>
              <p className="text-xs text-muted-foreground mt-1">
                This request has an unpaid fee of ₱{(unpaidPrompt.req.fee_amount ?? 0).toFixed(2)}.
                What would you like to do?
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => openPayment(unpaidPrompt.req, unpaidPrompt.status)}
                className="w-full px-4 py-2 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white"
              >
                Record payment first, then {unpaidPrompt.status === "Released" ? "release" : "complete"}
              </button>
              <button
                onClick={() => { setUnpaidPrompt(null); void runAdvance(unpaidPrompt.req, unpaidPrompt.status); }}
                className="w-full px-4 py-2 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-100 border"
              >
                {unpaidPrompt.status === "Released" ? "Release" : "Complete"} anyway (waive payment)
              </button>
              <button
                onClick={() => setUnpaidPrompt(null)}
                className="w-full px-4 py-2 rounded-lg text-xs font-semibold text-muted-foreground hover:bg-gray-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Record Office Payment Modal */}
      {paymentReq && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border space-y-4">
            <div>
              <h3 className="font-bold text-sm text-gray-900">Record office payment</h3>
              <p className="text-xs text-muted-foreground">
                {paymentReq.document_type?.name} ·{" "}
                {paymentReq.resident
                  ? `${paymentReq.resident.first_name} ${paymentReq.resident.last_name}`
                  : "Applicant"}{" "}
                · ₱{(paymentReq.fee_amount ?? 0).toFixed(2)}
              </p>
            </div>
            {payError && (
              <p className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{payError}</p>
            )}
            <div className="text-xs space-y-3">
              <div>
                <label className="block font-bold text-gray-700 mb-1">Payment Status</label>
                <select
                  value={payStatus}
                  onChange={(e) => setPayStatus(e.target.value as "Paid" | "Waived" | "Unpaid")}
                  className="w-full border rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  <option value="Paid">Paid — cash received at office</option>
                  <option value="Waived">Waived — fee waived by barangay</option>
                  <option value="Unpaid">Mark as Unpaid (undo)</option>
                </select>
              </div>
              {payStatus === "Paid" && (
                <div>
                  <label className="flex items-center justify-between font-bold text-gray-700 mb-1">
                    <span>Official Receipt (OR) Number</span>
                    <span className="text-[10px] font-medium text-emerald-700">Auto-generated</span>
                  </label>
                  <input
                    value={payReference}
                    onChange={(e) => setPayReference(e.target.value)}
                    placeholder="Auto-generated if left blank"
                    className="w-full border rounded-lg px-3 py-2 text-xs font-mono bg-slate-50 outline-none focus:bg-white focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}
              <div>
                <label className="block font-bold text-gray-700 mb-1">Notes (optional)</label>
                <input
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="e.g. Paid by family member"
                  className="w-full border rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => { setPaymentReq(null); setPayThen(null); }}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={paySaving}
                onClick={savePayment}
                className="px-4 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
              >
                {paySaving
                  ? "Saving…"
                  : payThen
                  ? `Save & ${payThen === "Released" ? "Release" : "Complete"}`
                  : "Save payment"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Set Ready for Pickup Modal */}
      {pickupModalReq && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4 border">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-emerald-100 text-emerald-700 rounded-lg">
                  <CheckCircle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-gray-900">Notify Resident for Pickup</h3>
                  <p className="text-xs text-muted-foreground">{pickupModalReq.document_type?.name}</p>
                </div>
              </div>
              <button onClick={() => setPickupModalReq(null)} className="text-gray-400 hover:text-gray-600 text-xl font-bold">
                &times;
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-gray-700 mb-1">Required Fee (₱)</label>
                <input
                  type="number"
                  min="0"
                  step="5"
                  value={Number.isFinite(pickupFee) ? pickupFee : 0}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    setPickupFee(Number.isFinite(parsed) && parsed >= 0 ? parsed : 0);
                  }}
                  className="w-full border rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1">Payment Status</label>
                <select
                  value={pickupPaymentStatus}
                  onChange={(e) => setPickupPaymentStatus(e.target.value as any)}
                  className="w-full border rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  <option value="Unpaid">Unpaid (Resident will pay at Barangay Hall)</option>
                  <option value="Paid">Paid</option>
                  <option value="Waived">Waived</option>
                  <option value="Free">Free of Charge (Indigent)</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1">Pickup Instructions for Resident</label>
                <textarea
                  rows={2}
                  value={pickupInstructions}
                  onChange={(e) => setPickupInstructions(e.target.value)}
                  className="w-full border rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Payment Due Date</label>
                  <input type="date" value={paymentDueDate} onChange={(e) => setPaymentDueDate(e.target.value)} className="w-full border rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-blue-500" />
                </div>
                <div>
                  <label className="flex items-center justify-between font-bold text-gray-700 mb-1">
                    <span>Receipt / Reference No.</span>
                    <span className="text-[10px] font-medium text-emerald-700">Auto-generated</span>
                  </label>
                  <input type="text" value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} placeholder="Auto-generated OR/reference" className="w-full border rounded-lg px-3 py-2 text-xs font-mono bg-slate-50 outline-none focus:bg-white focus:ring-2 focus:ring-blue-500" />
                </div>
              </div>
              <div>
                <label className="block font-bold text-gray-700 mb-1">Payment Notes</label>
                <input type="text" value={paymentNotes} onChange={(e) => setPaymentNotes(e.target.value)} placeholder="Optional payment or collection note" className="w-full border rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => setPickupModalReq(null)}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleConfirmPickup}
                className="px-4 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
              >
                {loading ? "Sending Notice..." : "Confirm & Send Notification"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
