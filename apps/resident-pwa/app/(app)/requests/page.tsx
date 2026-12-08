"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ClipboardList, Clock, RefreshCw, FileText, CheckCircle2, Check,
  AlertCircle, DollarSign, ArrowRight, QrCode, X, Loader2, Copy, Calendar
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import QRScanner from "@/components/payments/QRScanner";
import { submitPaymentReference } from "./payment-actions";
import { formatRequestReference } from "@/lib/request-receipt";
import { loadRequestSummaries, saveRequestSummaries } from "@/lib/offline/request-summaries";

interface DocRequest {
  id: string;
  status: string;
  fee_amount?: number;
  payment_status?: string;
  session_id?: string;
  form_data?: any;
  pickup_date?: string;
  pickup_instructions?: string;
  remarks?: string;
  requested_date: string;
  document_type?: {
    name: string;
  };
}

// Status guidance is informational; only the server-stored status is authoritative.
function getRequestNextStep(status: string): string {
  const current = status.toLowerCase();
  if (current.includes("ready") || current.includes("pickup")) {
    return "Ready for pickup. Check the official pickup details before visiting.";
  }
  if (current === "released" || current === "completed") {
    return "This request has been marked completed.";
  }
  if (current === "rejected") {
    return "This application was not approved. Contact the barangay for the reason and next steps.";
  }
  if (current === "approved") {
    return "Your request is approved. Wait for official release or pickup instructions.";
  }
  if (current.includes("pending") || current.includes("review") || current.includes("process")) {
    return "Your application is being processed. Check again for updates.";
  }
  return "Check your latest status and ask the barangay office if you need help.";
}

type StepState = "completed" | "active" | "upcoming" | "rejected";

function RequestProgressStepper({ status }: { status: string }) {
  const s = status.toLowerCase();
  const isRejected = s === "rejected";
  const isReleased = s === "released" || s === "completed";
  const isReady = s.includes("ready") || s.includes("pickup");
  const isApproved = s === "approved";
  const isReview = s.includes("review") || s.includes("process");

  const finalLabel = isReleased ? "Released" : isReady ? "Ready for\nPickup" : "Ready /\nRelease";

  let states: StepState[];
  if (isRejected) {
    states = ["completed", "rejected", "upcoming", "upcoming"];
  } else if (isReleased) {
    states = ["completed", "completed", "completed", "completed"];
  } else if (isReady || isApproved) {
    states = ["completed", "completed", "completed", "active"];
  } else if (isReview) {
    states = ["completed", "completed", "active", "upcoming"];
  } else {
    states = ["completed", "active", "upcoming", "upcoming"];
  }

  const steps = [
    { label: "Request\nsubmitted", state: states[0] },
    { label: isRejected ? "Request\ndeclined" : "Under\nreview", state: states[1] },
    { label: "Approved", state: states[2] },
    { label: finalLabel, state: states[3] },
  ];

  return (
    <div aria-label={`Request progress: ${status}`} className="w-full py-1">
      <div className="grid grid-cols-4 items-start">
        {steps.map((step, idx) => {
          const leftDone = idx > 0 && steps[idx - 1].state === "completed";
          const rightDone = idx < steps.length - 1 && step.state === "completed";
          return (
            <div key={step.label} className="flex min-w-0 flex-col items-center">
              <div className="flex w-full items-center">
                <div className={`h-[2px] flex-1 ${idx === 0 ? "bg-transparent" : leftDone ? "bg-emerald-600/60" : "bg-slate-200"}`} />
                <div
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors ${
                    step.state === "completed"
                      ? "bg-[#5D9C63] text-white"
                      : step.state === "active"
                      ? "bg-[#E2BD42] text-amber-950 ring-2 ring-amber-200"
                      : step.state === "rejected"
                      ? "bg-red-500 text-white"
                      : "bg-slate-200 text-slate-400"
                  }`}
                >
                  {step.state === "completed" ? (
                    <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
                  ) : step.state === "rejected" ? (
                    <X className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
                  ) : null}
                </div>
                <div className={`h-[2px] flex-1 ${idx === steps.length - 1 ? "bg-transparent" : rightDone ? "bg-emerald-600/60" : "bg-slate-200"}`} />
              </div>
              <span
                className={`mt-1.5 whitespace-pre-line text-center text-[10px] leading-tight break-words px-0.5 ${
                  step.state === "completed" || step.state === "active"
                    ? "font-semibold text-slate-700"
                    : step.state === "rejected"
                    ? "font-semibold text-red-700"
                    : "text-slate-400"
                }`}
              >
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function RequestsPage() {
  const [requests, setRequests] = useState<DocRequest[]>([]);
  const [activeTab, setActiveTab] = useState("All");
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(true);
  const [historyConnection, setHistoryConnection] = useState<"checking" | "synced" | "unavailable">("checking");
  const [requestError, setRequestError] = useState("");
  const [cachedAt, setCachedAt] = useState<number | null>(null);
  const supabase = createClient();

  useEffect(() => {
    const updateConnection = () => setIsOnline(navigator.onLine);
    updateConnection();
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    return () => {
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
    };
  }, []);

  // Payment UI State
  const [payingRequest, setPayingRequest] = useState<DocRequest | null>(null);
  const [viewingRequest, setViewingRequest] = useState<DocRequest | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);
  const [scannedQR, setScannedQR] = useState<string | null>(null);
  const [referenceInput, setReferenceInput] = useState("");
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  useEffect(() => {
    loadRequests();

    // Subscribe to realtime updates for document_requests
    const channel = supabase
      .channel('resident-document-requests')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'document_requests' }, () => {
        // Targeted refresh when user's request is updated
        loadRequests();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  async function loadRequests() {
    setLoading(true);
    setRequestError("");
    setHistoryConnection("checking");
    try {
      // Cached Supabase session is checked locally; never load another user's data.
      const { data: { session } } = await supabase.auth.getSession();
      const userId = session?.user?.id;
      if (!userId) {
        setRequests([]);
        setCachedAt(null);
        setRequestError("Sign in to view your request history.");
        return;
      }
      const cached = await loadRequestSummaries(userId).catch(() => null);
      if (cached) {
        setRequests(cached.requests as DocRequest[]);
        setCachedAt(cached.updatedAt);
      }
      // Always attempt server refresh. navigator.onLine can report false
      // even when the authenticated API is reachable.
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || user?.id !== userId) throw new Error("Unable to verify resident session.");
      const { data: resident, error: residentError } = await supabase
        .from("residents").select("id").eq("user_id", userId).maybeSingle();
      if (residentError || !resident) throw new Error("Resident profile not found.");
      const { data, error } = await supabase.from("document_requests")
        .select(`id,status,fee_amount,payment_status,pickup_date,requested_date,document_type:document_types(name)`)
        .eq("resident_id", resident.id)
        .order("requested_date", { ascending: false });
      if (error) throw error;
      const safe = (data || []) as unknown as DocRequest[];
      setRequests(safe);
      setCachedAt(Date.now());
      setHistoryConnection("synced");
      try { await saveRequestSummaries(userId, safe); }
      catch { setRequestError("Request history loaded, but this device cannot save it for offline use."); }
    } catch (err) {
      console.error("Request history refresh failed:", err);
      setHistoryConnection("unavailable");
      setRequestError("Unable to refresh request history from the server. Saved summaries, if available, may be outdated. This does not necessarily mean your device is offline.");
    } finally {
      setLoading(false);
    }
  }

  const handleScan = (decodedText: string) => {
    setScannedQR(decodedText);
  };

  const handlePaymentSubmit = async () => {
    if (!payingRequest || !referenceInput) return;
    // Let the authenticated server decide if the payment reference was received.
    // A browser-level offline hint is not reliable proof of disconnection.
    setSubmittingPayment(true);
    setPaymentError(null);
    try {
      await submitPaymentReference(payingRequest.id, referenceInput);
      setPayingRequest(null);
      setScannedQR(null);
      setReferenceInput("");
      loadRequests();
    } catch (err: any) {
      setPaymentError(err.message);
    } finally {
      setSubmittingPayment(false);
    }
  };

  const filteredRequests = activeTab === "All"
    ? requests
    : requests.filter((r) => {
        const s = r.status.toLowerCase();
        if (activeTab === "In Progress") {
          return s === "pending" || s.includes("review") || s.includes("process") || s === "approved";
        }
        if (activeTab === "Ready / Done") {
          return s.includes("ready") || s.includes("pickup") || s === "released" || s === "completed" || s === "rejected";
        }
        return true;
      });

  const getStatusBadge = (status: string) => {
    const s = status.toLowerCase();
    if (s.includes("ready") || s.includes("pickup")) {
      return "bg-emerald-500 text-white font-extrabold shadow-2xs animate-pulse";
    }
    if (s === "approved") {
      return "bg-blue-100 text-blue-800 font-bold";
    }
    if (s === "released" || s === "completed") {
      return "bg-purple-100 text-purple-800 font-bold";
    }
    if (s === "rejected") {
      return "bg-red-100 text-red-800 font-bold";
    }
    return "bg-amber-100 text-amber-800 font-bold";
  };

  return (
    <div className="resident-screen relative space-y-4 px-3 py-4 pb-7 min-[375px]:px-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold text-gray-900">My Document Requests</h1>
          <p className="text-xs text-gray-500 mt-0.5">Track your applications and see what to do next</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={loadRequests}
            aria-label="Refresh request list"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-blue-600" : ""}`} />
          </button>
          <Link
            href="/chat"
            className="flex h-10 items-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-blue-700"
          >
            <img src="/ate-sora.jpg" alt="" aria-hidden="true" className="h-5 w-5 shrink-0 rounded-full object-cover object-top ring-1 ring-white/70" />
            <span>Ask Ate Sora</span>
          </Link>
        </div>
      </div>

      {historyConnection !== "synced" && cachedAt && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          Offline or delayed sync (last updated {new Date(cachedAt).toLocaleString()}). Verify status when online before visiting.
        </p>
      )}
      {requestError && <p role="alert" className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">{requestError}</p>}

      {/* Simplified 3-Tab Filter */}
      <div className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1">
        {["All", "In Progress", "Ready / Done"].map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`min-h-10 rounded-xl px-2 py-2 text-xs font-bold transition-all ${
              activeTab === tab
                ? "bg-white text-blue-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Request Cards */}
      {loading ? (
        <div className="p-12 text-center text-xs text-gray-400">Loading your applications...</div>
      ) : filteredRequests.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-gray-200 p-8 text-center bg-gray-50/50 space-y-3">
          <ClipboardList className="h-10 w-10 text-gray-300 mx-auto" />
          <div>
            <p className="text-sm font-bold text-gray-700">No requests found</p>
            <p className="text-sm text-gray-600 mt-1">
              {activeTab === "All"
                ? "Start a document request to see its progress here."
                : "No requests match this filter. Try viewing all requests."}
            </p>
          </div>
          {activeTab === "All" ? (
            <Link
              href="/chat?services=1"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white"
            >
              Request a Document <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => setActiveTab("All")}
              className="min-h-11 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white"
            >
              View all requests
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRequests.map((req) => {
            const isReadyForPickup =
              req.status.toLowerCase().includes("ready") ||
              req.status.toLowerCase().includes("pickup");
            const fee = typeof req.fee_amount === "number" ? req.fee_amount : Number.NaN;
            const hasConfirmedFee = Number.isFinite(fee) && fee >= 0;
            const isFree = req.payment_status === "Free" || (hasConfirmedFee && fee === 0);
            const canPay = hasConfirmedFee && fee > 0 &&
              (!req.payment_status || req.payment_status === "Unpaid" || req.payment_status === "Rejected");

            return (
              <div
                key={req.id}
                className={`min-w-0 space-y-3 rounded-2xl border bg-white p-3 shadow-2xs transition-all min-[375px]:p-4 ${
                  isReadyForPickup
                    ? "border-emerald-300 ring-2 ring-emerald-500/20 bg-gradient-to-br from-white to-emerald-50/30"
                    : "border-gray-100"
                }`}
              >
                {/* Title and Status Header */}
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <div className={`p-2 rounded-xl shrink-0 ${isReadyForPickup ? "bg-emerald-100 text-emerald-700" : "bg-blue-50 text-blue-600"}`}>
                      <FileText className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="block break-words text-sm font-extrabold leading-snug text-gray-900">
                        {req.document_type?.name || "Barangay Document"}
                      </span>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Applied {new Date(req.requested_date).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", year: "numeric" })}
                      </p>
                      <p className="sr-only break-all font-mono" aria-label="Request reference">{formatRequestReference(req.id)}</p>
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] uppercase tracking-wider ${getStatusBadge(req.status)}`}>
                    {req.status}
                  </span>
                </div>

                <RequestProgressStepper status={req.status} />

                <p className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                  {getRequestNextStep(req.status)}
                </p>

                {/* Fee & Clear Action Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-1.5 text-xs text-slate-600">
                    <DollarSign className="h-3.5 w-3.5 text-slate-400" />
                    <span className={`font-bold ${isFree ? "text-emerald-700" : "text-blue-700"}`}>
                      {isFree ? "FREE (₱0.00)" : hasConfirmedFee ? `₱${fee.toFixed(2)}` : "To be confirmed"}
                    </span>
                    <span className="text-[11px] text-slate-400">·</span>
                    <span className="text-[11px] font-semibold text-slate-700">
                      {isFree ? "Free" : req.payment_status || (hasConfirmedFee ? "Unpaid" : "Not confirmed")}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {canPay && (
                      <button
                        type="button"
                        onClick={() => setPayingRequest(req)}
                        className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
                      >
                        <QrCode className="h-3.5 w-3.5" /> Pay GCash
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setViewingRequest(req)}
                      aria-label="View request details"
                      className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-blue-50 px-3.5 py-1.5 text-xs font-bold text-blue-700 transition-colors hover:bg-blue-100"
                    >
                      <span>View Details</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Payment Modal */}
      {payingRequest && (
        <div className="fixed inset-0 !mt-0 z-[60] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm sm:p-4">
          <div className="mobile-sheet w-full max-w-sm rounded-3xl bg-white shadow-2xl">
            {!scannedQR ? (
              <QRScanner
                onScan={handleScan}
                onCancel={() => setPayingRequest(null)}
              />
            ) : (
              <div className="p-5 space-y-4">
                <div className="flex justify-between items-center">
                  <h3 className="text-lg font-bold">Confirm Payment</h3>
                  <button onClick={() => { setPayingRequest(null); setScannedQR(null); setReferenceInput(""); }} className="p-1 rounded-full hover:bg-gray-100">
                    <X className="h-5 w-5" />
                  </button>
                </div>
                
                <div className="bg-blue-50 border border-blue-100 p-4 rounded-xl space-y-2">
                  <p className="text-xs text-blue-800">Scanned Destination:</p>
                  <p className="text-sm font-mono font-bold break-all text-blue-900">{scannedQR}</p>
                  <p className="text-xs text-blue-800 mt-2 font-medium">Please send exactly <strong className="text-lg">₱{payingRequest.fee_amount?.toFixed(2)}</strong> via GCash/Bank Transfer.</p>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-700">Payment reference / receipt number</label>
                  <input 
                    type="text"
                    value={referenceInput}
                    onChange={(e) => setReferenceInput(e.target.value)}
                    placeholder="e.g. 1234567890"
                    className="w-full p-3 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none uppercase"
                  />
                  <p className="text-[10px] text-gray-500">Enter the reference from your actual GCash/bank payment receipt, NOT the TS12- request tracking number.</p>
                </div>

                {paymentError && (
                  <div className="p-3 bg-red-50 text-red-700 text-xs rounded-xl flex gap-2 items-start">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <p>{paymentError}</p>
                  </div>
                )}

                <button
                  disabled={submittingPayment || !referenceInput}
                  onClick={handlePaymentSubmit}
                  className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-sm font-bold flex justify-center items-center gap-2"
                >
                  {submittingPayment ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  Submit Verification
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* View Details (Eye) Modal */}
      {viewingRequest && (
        <div
          className="fixed inset-0 !mt-0 z-[60] flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-[2px] sm:p-4"
          role="presentation"
          onClick={() => setViewingRequest(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="request-details-title"
            onClick={(event) => event.stopPropagation()}
            className="mobile-sheet w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl"
          >
            {/* Branded Modal Header */}
            <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-4 text-white">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
                    <FileText className="h-5 w-5 text-white" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-blue-100">
                      Request Details
                    </p>
                    <h3 id="request-details-title" className="truncate text-base font-extrabold leading-snug text-white">
                      {viewingRequest.document_type?.name || "Barangay Document"}
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close request details"
                  onClick={() => setViewingRequest(null)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="space-y-4 px-5 py-4 text-sm">
              {/* Progress Tracker */}
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 px-3 py-3">
                <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Progress Tracker
                </p>
                <RequestProgressStepper status={viewingRequest.status} />
              </div>

              {/* Status & Date Grid */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Status</p>
                  <span className={`mt-1.5 inline-block rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${getStatusBadge(viewingRequest.status)}`}>
                    {viewingRequest.status}
                  </span>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Date Requested</p>
                  <p className="mt-1.5 flex items-center gap-1.5 text-sm font-bold text-slate-900">
                    <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    <span>
                      {new Date(viewingRequest.requested_date).toLocaleDateString("en-PH", {
                        timeZone: "Asia/Manila",
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </span>
                  </p>
                </div>
              </div>

              {(viewingRequest.status.toLowerCase().includes("ready") || viewingRequest.status.toLowerCase().includes("pickup") || viewingRequest.status.toLowerCase().includes("release")) && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/90 p-3.5">
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-emerald-800">Pickup Instructions</p>
                  <p className="text-xs leading-relaxed text-emerald-950">
                    {viewingRequest.pickup_instructions || "The barangay has not provided specific pickup instructions yet. Confirm with the office before visiting."}
                  </p>
                  {viewingRequest.pickup_date && (
                    <p className="mt-2 flex items-center gap-1 text-[11px] font-bold text-emerald-800">
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      <span>{new Date(viewingRequest.pickup_date).toLocaleDateString()} · Confirm office hours before visiting</span>
                    </p>
                  )}
                </div>
              )}

              {/* Payment & Fee Summary */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs space-y-2.5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <p className="text-xs font-semibold text-slate-600">Payment Status</p>
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    viewingRequest.payment_status === "Paid" ? "bg-emerald-100 text-emerald-800" :
                    viewingRequest.payment_status === "Pending" ? "bg-blue-100 text-blue-800" :
                    viewingRequest.payment_status === "Free" || viewingRequest.fee_amount === 0 ? "bg-emerald-50 text-emerald-700" :
                    "bg-amber-100 text-amber-800"
                  }`}>
                    {viewingRequest.fee_amount === 0 || viewingRequest.payment_status === "Free" ? "Free — no payment required" : viewingRequest.payment_status || (typeof viewingRequest.fee_amount === "number" ? "Unpaid" : "Not confirmed")}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-600">Fee Amount</p>
                  <p className="text-base font-extrabold text-slate-900">
                    {viewingRequest.fee_amount === 0 ? "FREE" :
                      typeof viewingRequest.fee_amount === "number" && Number.isFinite(viewingRequest.fee_amount)
                        ? `₱${viewingRequest.fee_amount.toFixed(2)}`
                        : "To be confirmed"}
                  </p>
                </div>
              </div>

              {viewingRequest.remarks && (
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Remarks / Purpose</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700">{viewingRequest.remarks}</p>
                </div>
              )}

              {/* Automatic Request Reference */}
              <div className="rounded-2xl border border-blue-200/80 bg-blue-50/80 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 text-[10px] font-extrabold uppercase tracking-wider text-blue-800">
                    Automatic request reference
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(formatRequestReference(viewingRequest.id));
                      setCopiedRef(true);
                      window.setTimeout(() => setCopiedRef(false), 2000);
                    }}
                    className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold shadow-2xs transition-colors ${
                      copiedRef
                        ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                        : "border-blue-200 bg-white text-blue-700 hover:bg-blue-50"
                    }`}
                  >
                    {copiedRef ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedRef ? "Copied!" : "Copy reference"}</span>
                  </button>
                </div>
                <p className="mt-2 break-all rounded-lg bg-white/80 px-2.5 py-2 font-mono text-xs font-semibold text-blue-950 ring-1 ring-blue-100">
                  {formatRequestReference(viewingRequest.id)}
                </p>
                <p className="mt-2 text-[11px] leading-snug text-blue-800/90">
                  This is not a payment reference or official receipt.
                </p>
              </div>
            </div>

            <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3.5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
              <button
                type="button"
                onClick={() => setViewingRequest(null)}
                className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-700"
              >
                Close Details
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
