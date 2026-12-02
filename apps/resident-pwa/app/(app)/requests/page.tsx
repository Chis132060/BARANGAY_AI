"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ClipboardList, Clock, RefreshCw, FileText, CheckCircle2,
  AlertCircle, DollarSign, ArrowRight, QrCode, X, Loader2, Eye, Calendar, CalendarClock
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
  pickup_appointment_id?: string;
  remarks?: string;
  requested_date: string;
  document_type?: {
    name: string;
  };
  pickup_appointment?: {
    id: string;
    schedule_date: string;
    status: string;
    type: string;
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
  const [reschedulingRequest, setReschedulingRequest] = useState<DocRequest | null>(null);
  const [newPickupDate, setNewPickupDate] = useState("");
  const [rescheduling, setRescheduling] = useState(false);
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);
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
        .select(`
          id,
          status,
          fee_amount,
          payment_status,
          pickup_date,
          pickup_appointment_id,
          requested_date,
          document_type:document_types(name),
          pickup_appointment:appointments!pickup_appointment_id(
            id,
            schedule_date,
            status,
            type
          )
        `)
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

  const handleReschedule = async () => {
    if (!reschedulingRequest?.pickup_appointment_id || !newPickupDate) return;
    
    setRescheduling(true);
    setRescheduleError(null);
    
    try {
      const appointmentDate = new Date(newPickupDate);
      
      // Validate: must be future date
      if (appointmentDate <= new Date()) {
        throw new Error("Pickup date must be in the future");
      }
      
      // Validate: must be weekday (Mon-Fri)
      const dayOfWeek = appointmentDate.getDay();
      if (dayOfWeek === 0 || dayOfWeek === 6) {
        throw new Error("Pickup must be scheduled on a weekday (Monday-Friday)");
      }
      
      // Validate: not more than 7 days out
      const maxDate = new Date();
      maxDate.setDate(maxDate.getDate() + 7);
      if (appointmentDate > maxDate) {
        throw new Error("Pickup date cannot be more than 7 days from now");
      }
      
      const { error } = await supabase
        .from("appointments")
        .update({
          schedule_date: appointmentDate.toISOString()
        })
        .eq("id", reschedulingRequest.pickup_appointment_id);
      
      if (error) throw error;
      
      // Also update the document_requests pickup_date
      await supabase
        .from("document_requests")
        .update({ pickup_date: appointmentDate.toISOString() })
        .eq("id", reschedulingRequest.id);
      
      setReschedulingRequest(null);
      setNewPickupDate("");
      await loadRequests();
    } catch (err: any) {
      setRescheduleError(err.message || "Failed to reschedule pickup");
    } finally {
      setRescheduling(false);
    }
  };

  const filteredRequests = activeTab === "All"
    ? requests
    : requests.filter((r) => {
        if (activeTab === "Ready for Pickup") {
          return r.status.toLowerCase().includes("ready") || r.status.toLowerCase().includes("pickup");
        }
        return r.status.toLowerCase().includes(activeTab.toLowerCase());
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
    <div className="resident-screen space-y-5 px-4 py-5 pb-7">
      {/* Header */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-slate-900">My Document Requests</h1>
          <button
            onClick={loadRequests}
            title="Refresh List"
            className="p-2.5 rounded-full hover:bg-slate-100 text-slate-500 transition-colors"
          >
            <RefreshCw className={`h-5 w-5 ${loading ? "animate-spin text-blue-600" : ""}`} />
          </button>
        </div>
        <p className="text-sm text-slate-600">Follow your application and see what to do next</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="status" className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold ${historyConnection === "synced" ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-800"}`}>
          <span className={`h-2 w-2 rounded-full ${historyConnection === "synced" ? "bg-green-500" : "bg-amber-500"}`}></span>
          {historyConnection === "synced" ? "History synced" : historyConnection === "checking" ? "Checking server" : isOnline ? "Server unavailable" : "Connection unverified"}
        </div>
        <Link
          href="/chat"
          className="flex items-center gap-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-sm font-semibold px-4 py-2 rounded-xl transition-all shadow-sm"
        >
          <img src="/ate-sora.jpg" alt="" aria-hidden="true" className="h-5 w-5 shrink-0 rounded-full object-cover object-top ring-1 ring-white/70" />
          Ask Ate Sora
        </Link>
      </div>

      {cachedAt && <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">Last refresh: {new Date(cachedAt).toLocaleString()}. Verify status online before pickup or payment.</p>}
      {requestError && <p role="alert" className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">{requestError}</p>}

      {/* Filter tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
        {["All", "Pending", "Ready for Pickup", "Approved", "Released"].map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`shrink-0 px-4 py-2 rounded-full text-sm font-semibold transition-all ${
              activeTab === tab
                ? "bg-blue-600 text-white shadow-sm"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Request Cards */}
      {loading ? (
        <div className="p-12 text-center text-sm text-slate-500">Loading your applications...</div>
      ) : filteredRequests.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center bg-slate-50 space-y-3">
          <ClipboardList className="h-12 w-12 text-slate-300 mx-auto" />
          <div>
            <p className="text-base font-bold text-slate-800">No requests found</p>
            <p className="text-sm text-slate-600 mt-1.5">
              {activeTab === "All"
                ? "Start a document request to see its progress here."
                : "No requests match this filter. Try viewing all requests."}
            </p>
          </div>
          {activeTab === "All" ? (
            <Link
              href="/chat?services=1"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors"
            >
              Request a Document <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => setActiveTab("All")}
              className="min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors"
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
                <div className="flex min-w-0 flex-col gap-2 min-[360px]:flex-row min-[360px]:items-start min-[360px]:justify-between">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <div className={`p-2 rounded-xl ${isReadyForPickup ? "bg-emerald-100 text-emerald-700" : "bg-blue-50 text-blue-600"}`}>
                      <FileText className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="block break-words text-sm font-extrabold leading-snug text-gray-900">
                        {req.document_type?.name || "Barangay Document"}
                      </span>
                      <p className="mt-1 break-all font-mono text-[10px] leading-relaxed text-blue-700" aria-label="Request reference">Ref: {formatRequestReference(req.id)}</p>
                      {req.session_id && (
                        <span className="text-[10px] text-gray-400 font-mono">
                          Batch: {req.session_id.slice(0, 10)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center justify-between gap-2 min-[360px]:justify-end">
                    <span className={`max-w-full break-words rounded-full px-2.5 py-1 text-[10px] uppercase tracking-wider ${getStatusBadge(req.status)}`}>
                      {req.status}
                    </span>
                    <button
                      onClick={() => setViewingRequest(req)}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-600 transition-colors hover:bg-gray-200"
                      title="View Details" aria-label="View request details"
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <p className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                  {getRequestNextStep(req.status)}
                </p>

                {/* Pickup Ready Alert Banner (Compact) */}
                {isReadyForPickup && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1.5 text-xs text-emerald-950 animate-in fade-in">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 font-bold text-emerald-800">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                        <span>Ready for Pick Up!</span>
                      </div>
                      <button onClick={() => setViewingRequest(req)} className="text-[10px] text-emerald-700 underline font-bold">
                        View Details
                      </button>
                    </div>
                  </div>
                )}

                {/* Pickup Appointment Info */}
                {isReadyForPickup && req.pickup_appointment && (
                  <div className="p-4 bg-gradient-to-r from-blue-50 to-indigo-50 border-2 border-blue-200 rounded-2xl space-y-3">
                    <div className="flex items-center gap-2">
                      <CalendarClock className="h-5 w-5 text-blue-600" />
                      <span className="text-sm font-bold text-blue-900">Scheduled Pickup</span>
                    </div>
                    
                    <div className="space-y-2 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Date & Time:</span>
                        <span className="font-bold text-slate-900">
                          {new Date(req.pickup_appointment.schedule_date).toLocaleDateString('en-PH', {
                            weekday: 'short',
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric'
                          })}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Time Window:</span>
                        <span className="font-bold text-slate-900">9:00 AM - 5:00 PM</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Status:</span>
                        <span className={`text-xs font-bold px-2 py-1 rounded-full ${
                          req.pickup_appointment.status === 'Approved' 
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}>
                          {req.pickup_appointment.status}
                        </span>
                      </div>
                    </div>
                    
                    <button
                      onClick={() => {
                        setReschedulingRequest(req);
                        // Set min date to tomorrow in local timezone
                        const tomorrow = new Date();
                        tomorrow.setDate(tomorrow.getDate() + 1);
                        tomorrow.setHours(9, 0, 0, 0);
                        setNewPickupDate(tomorrow.toISOString().slice(0, 16));
                      }}
                      className="w-full flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold py-2.5 transition-colors min-h-[44px]"
                    >
                      <Calendar className="h-4 w-4" />
                      Reschedule Pickup
                    </button>
                    
                    <p className="text-xs text-slate-600 text-center">
                      Please bring valid ID and exact payment if applicable
                    </p>
                  </div>
                )}

                {/* Fee and Payment Info */}
                <div className="flex min-w-0 flex-col gap-2 rounded-xl bg-gray-50/80 p-3 text-xs min-[390px]:flex-row min-[390px]:items-start min-[390px]:justify-between">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-gray-600">
                    <DollarSign className="h-3.5 w-3.5 text-gray-400" />
                    <span className="text-[11px]">Payment:</span>
                    <span className={`font-bold text-[11px] ${isFree ? "text-emerald-700" : "text-blue-700"}`}>
                      {isFree ? "FREE (₱0.00)" : hasConfirmedFee ? `₱${fee.toFixed(2)}` : "To be confirmed"}
                    </span>
                  </div>
                  
                  <div className="flex items-center gap-2">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                      req.payment_status === "Paid"
                        ? "bg-emerald-100 text-emerald-800"
                        : req.payment_status === "Pending"
                        ? "bg-blue-100 text-blue-800"
                        : req.payment_status === "Free" || isFree
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-amber-100 text-amber-800"
                    }`}>
                      {isFree ? "Free — no payment required" : req.payment_status || (hasConfirmedFee ? "Unpaid" : "Not confirmed")}
                    </span>
                    {canPay && (
                      <button 
                        onClick={() => setPayingRequest(req)}
                        className="flex min-h-11 items-center gap-1 rounded-xl bg-gray-900 px-3 py-2 text-xs font-bold text-white hover:bg-gray-800"
                      >
                        <QrCode className="h-3 w-3" /> Pay GCash
                      </button>
                    )}
                  </div>
                </div>

                {/* Remarks / Purpose */}
                {req.remarks && !isReadyForPickup && (
                  <p className="text-[11px] text-gray-600 bg-gray-50/50 p-2 rounded-lg border border-gray-100 line-clamp-1">
                    {req.remarks}
                  </p>
                )}

                {/* Metadata Footer */}
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-gray-100 pt-2 font-mono text-[10px] text-gray-500">
                  <span>Applied: {new Date(req.requested_date).toLocaleDateString()}</span>
                  <span>ID: {req.id.slice(0, 8)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Payment Modal */}
      {payingRequest && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center">
          <div className="mobile-sheet w-full max-w-sm rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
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
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center">
          <div className="mobile-sheet w-full max-w-sm space-y-4 rounded-t-3xl bg-white px-4 py-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl sm:rounded-3xl sm:p-5">
            <div className="flex justify-between items-center border-b pb-3">
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-blue-600" />
                <h3 className="text-lg font-bold">Request Details</h3>
              </div>
              <button onClick={() => setViewingRequest(null)} className="p-1 rounded-full hover:bg-gray-100 text-gray-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            
            <div className="space-y-4 text-sm">
              <div>
                <p className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">Document</p>
                <p className="font-semibold text-gray-900">{viewingRequest.document_type?.name || "Barangay Document"}</p>
              </div>
              <div className="rounded-xl border border-blue-100 bg-blue-50 p-3">
                <p className="text-[10px] uppercase font-bold text-blue-800">Automatic request reference</p>
                <p className="mt-1 break-all font-mono text-xs text-blue-900">{formatRequestReference(viewingRequest.id)}</p>
                <button type="button" className="mt-2 min-h-11 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-blue-800" onClick={() => navigator.clipboard?.writeText(formatRequestReference(viewingRequest.id))}>Copy reference</button>
                <p className="mt-1 text-[10px] text-blue-800">This is not a payment reference or official receipt.</p>
              </div>
              
              <div className="flex justify-between">
                <div>
                  <p className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">Status</p>
                  <span className={`inline-block mt-1 px-2.5 py-1 rounded-full text-[10px] uppercase tracking-wider font-bold ${getStatusBadge(viewingRequest.status)}`}>
                    {viewingRequest.status}
                  </span>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">Date Requested</p>
                  <p className="font-medium text-gray-800">{new Date(viewingRequest.requested_date).toLocaleDateString()}</p>
                </div>
              </div>

              {/* Show Appointment Info in Details Modal */}
              {viewingRequest.pickup_appointment && (
                <div className="bg-blue-50 border border-blue-200 p-3 rounded-xl space-y-2">
                  <p className="text-[10px] uppercase font-bold text-blue-800 tracking-wider flex items-center gap-1">
                    <CalendarClock className="h-3 w-3" />
                    Pickup Appointment
                  </p>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-blue-700">Scheduled:</span>
                      <span className="font-bold text-blue-900">
                        {new Date(viewingRequest.pickup_appointment.schedule_date).toLocaleDateString('en-PH', {
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit'
                        })}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-blue-700">Status:</span>
                      <span className="font-bold text-blue-900">{viewingRequest.pickup_appointment.status}</span>
                    </div>
                  </div>
                </div>
              )}

              {(viewingRequest.status.toLowerCase().includes("ready") || viewingRequest.status.toLowerCase().includes("pickup") || viewingRequest.status.toLowerCase().includes("release")) && (
                <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-xl">
                  <p className="text-[10px] uppercase font-bold text-emerald-800 tracking-wider mb-1">Pickup Instructions</p>
                  <p className="text-xs text-emerald-900">
                    {viewingRequest.pickup_instructions || "The barangay has not provided specific pickup instructions yet. Confirm with the office before visiting."}
                  </p>
                  {viewingRequest.pickup_date && (
                    <p className="text-[10px] text-emerald-700 mt-2 font-bold">
                      <Clock className="h-3 w-3 inline mr-1" />
                      {new Date(viewingRequest.pickup_date).toLocaleDateString()} · Confirm office hours before visiting
                    </p>
                  )}
                </div>
              )}

              <div className="bg-gray-50 border p-3 rounded-xl space-y-2">
                <div className="flex justify-between items-center border-b pb-2">
                  <p className="text-xs font-bold text-gray-600">Payment Status</p>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                    viewingRequest.payment_status === "Paid" ? "bg-emerald-100 text-emerald-800" :
                    viewingRequest.payment_status === "Pending" ? "bg-blue-100 text-blue-800" :
                    viewingRequest.payment_status === "Free" || viewingRequest.fee_amount === 0 ? "bg-emerald-50 text-emerald-700" :
                    "bg-amber-100 text-amber-800"
                  }`}>
                    {viewingRequest.fee_amount === 0 || viewingRequest.payment_status === "Free" ? "Free — no payment required" : viewingRequest.payment_status || (typeof viewingRequest.fee_amount === "number" ? "Unpaid" : "Not confirmed")}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <p className="text-xs font-bold text-gray-600">Fee Amount</p>
                  <p className="text-sm font-extrabold text-gray-900">
                    {viewingRequest.fee_amount === 0 ? "FREE" :
                      typeof viewingRequest.fee_amount === "number" && Number.isFinite(viewingRequest.fee_amount)
                        ? `₱${viewingRequest.fee_amount.toFixed(2)}`
                        : "To be confirmed"}
                  </p>
                </div>
              </div>

              {viewingRequest.remarks && (
                <div>
                  <p className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">Remarks / Purpose</p>
                  <p className="text-xs text-gray-700 mt-1 bg-gray-50 p-2 rounded-lg border">{viewingRequest.remarks}</p>
                </div>
              )}
            </div>

            <div className="pt-2">
              <button
                onClick={() => setViewingRequest(null)}
                className="w-full py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-800 rounded-xl text-sm font-bold transition-colors"
              >
                Close Details
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reschedule Appointment Modal */}
      {reschedulingRequest && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center">
          <div className="mobile-sheet w-full max-w-sm space-y-4 rounded-t-3xl bg-white px-4 py-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl sm:rounded-3xl sm:p-5">
            <div className="flex justify-between items-center border-b pb-3">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-5 w-5 text-blue-600" />
                <h3 className="text-lg font-bold">Reschedule Pickup</h3>
              </div>
              <button 
                onClick={() => {
                  setReschedulingRequest(null);
                  setNewPickupDate("");
                  setRescheduleError(null);
                }} 
                className="p-1 rounded-full hover:bg-gray-100 text-gray-400"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            
            <div className="space-y-4">
              <div className="bg-blue-50 border border-blue-200 p-3 rounded-xl">
                <p className="text-xs font-bold text-blue-900 mb-1">Document</p>
                <p className="text-sm text-blue-800">{reschedulingRequest.document_type?.name}</p>
              </div>

              {reschedulingRequest.pickup_appointment && (
                <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl">
                  <p className="text-xs font-bold text-slate-700 mb-1">Current Appointment</p>
                  <p className="text-sm text-slate-900">
                    {new Date(reschedulingRequest.pickup_appointment.schedule_date).toLocaleDateString('en-PH', {
                      weekday: 'long',
                      month: 'long',
                      day: 'numeric',
                      year: 'numeric'
                    })}
                  </p>
                </div>
              )}

              <div className="space-y-2">
                <label htmlFor="new-pickup-date" className="text-sm font-bold text-slate-900 block">
                  New Pickup Date & Time
                </label>
                <input
                  id="new-pickup-date"
                  type="datetime-local"
                  value={newPickupDate}
                  onChange={(e) => setNewPickupDate(e.target.value)}
                  min={new Date(Date.now() + 86400000).toISOString().slice(0, 16)} // Tomorrow
                  max={new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16)} // 7 days from now
                  className="w-full p-3 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none min-h-[44px]"
                />
                <p className="text-xs text-slate-600">
                  • Must be a weekday (Monday-Friday)<br />
                  • Office hours: 8:00 AM - 5:00 PM<br />
                  • Within 7 days from today
                </p>
              </div>

              {rescheduleError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-800 text-sm rounded-xl flex gap-2 items-start">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <p>{rescheduleError}</p>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  onClick={() => {
                    setReschedulingRequest(null);
                    setNewPickupDate("");
                    setRescheduleError(null);
                  }}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-sm font-bold transition-colors min-h-[44px]"
                >
                  Cancel
                </button>
                <button
                  onClick={handleReschedule}
                  disabled={rescheduling || !newPickupDate}
                  className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-sm font-bold flex justify-center items-center gap-2 transition-colors min-h-[44px]"
                >
                  {rescheduling ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Updating...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      Confirm New Date
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
