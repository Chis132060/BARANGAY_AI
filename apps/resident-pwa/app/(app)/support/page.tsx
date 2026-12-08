"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  HelpCircle,
  Loader2,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldCheck,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { queueTicket, listTickets, syncTickets, type OfflineTicket } from "@/lib/offline/support-outbox";

type Ticket = {
  id: string;
  category: string;
  subject: string;
  description: string;
  status: string;
  staff_reply: string | null;
  created_at: string;
};

const categories = ["Account", "Documents", "Technical", "Privacy", "Other"] as const;

function getTicketStatusStyle(status: string) {
  const s = status.toLowerCase();
  if (s === "resolved" || s === "closed") return "bg-emerald-100 text-emerald-800";
  if (s.includes("review")) return "bg-blue-100 text-blue-800";
  return "bg-amber-100 text-amber-800";
}

export default function ResidentSupportPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [category, setCategory] = useState<(typeof categories)[number]>("Account");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [offlineItems, setOfflineItems] = useState<OfflineTicket[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [supabase] = useState(() => createClient());

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paramCat = params.get("category");
    if (paramCat && (categories as readonly string[]).includes(paramCat)) {
      setCategory(paramCat as (typeof categories)[number]);
    }
    const requestedSubject = params.get("subject");
    if (requestedSubject) setSubject(requestedSubject.slice(0, 160));
  }, []);

  const refresh = useCallback(async () => {
    const offline = typeof navigator !== "undefined" ? !navigator.onLine : false;
    setIsOnline(!offline);
    const { data: { session } } = await supabase.auth.getSession();
    const userId = offline ? session?.user?.id : (await supabase.auth.getUser()).data.user?.id;
    if (!userId) {
      setError("Sign in to view support tickets.");
      setLoading(false);
      return;
    }
    try {
      setOfflineItems(await listTickets(userId));
    } catch {
      setError("Local offline storage is unavailable.");
    }
    if (offline) {
      setLoading(false);
      return;
    }
    const { data, error: loadError } = await supabase
      .from("support_tickets")
      .select("id,category,subject,description,status,staff_reply,created_at")
      .eq("resident_user_id", userId)
      .order("created_at", { ascending: false })
      .limit(50);

    if (loadError) setError("Could not load ticket history.");
    else setTickets((data || []) as Ticket[]);
    setLoading(false);
  }, [supabase]);

  const synchronize = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    setSyncing(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const result = await syncTickets(supabase, user.id);
      if (result.sent || result.failed) await refresh();
    } catch {
      setError("Queued tickets could not be synchronized yet.");
    } finally {
      setSyncing(false);
    }
  }, [refresh, supabase]);

  useEffect(() => {
    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    void refresh();
    const onOnline = () => {
      setIsOnline(true);
      void synchronize();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    const onSynced = () => { void refresh(); };
    window.addEventListener("barangay-outbox-synced", onSynced);
    const onVisible = () => {
      if (document.visibilityState === "visible" && navigator.onLine) void synchronize();
    };
    document.addEventListener("visibilitychange", onVisible);
    if (navigator.onLine) void synchronize();
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("barangay-outbox-synced", onSynced);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh, synchronize]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (subject.trim().length < 5 || description.trim().length < 10) {
      setError("Enter a subject (at least 5 characters) and at least 10 characters of details.");
      setSuccessMessage("");
      setNotice("");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    setSuccessMessage("");

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const userId = session?.user?.id;
      if (!userId) throw new Error("Sign in before saving a ticket.");

      if (category === "Privacy") {
        if (!navigator.onLine) {
          throw new Error("Privacy concerns require an online connection. They are not saved to unencrypted offline storage.");
        }
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || user?.id !== userId) {
          throw new Error("Sign in again to submit your privacy concern.");
        }
        const { error: insertError } = await supabase.from("support_tickets").insert({
          resident_user_id: userId,
          category,
          subject: subject.trim(),
          description: description.trim(),
        });
        if (insertError) throw new Error("Privacy ticket could not be submitted. Please try again online.");
        setSubject("");
        setDescription("");
        setSuccessMessage("Privacy concern submitted! Barangay staff will review your request and reply below.");
        await refresh();
        return;
      }

      const item:OfflineTicket = {
        id: crypto.randomUUID(),
        userId,
        category,
        subject: subject.trim(),
        description: description.trim(),
        createdAt: new Date().toISOString(),
        state: "queued",
        attempts: 0,
      };
      await queueTicket(item);

      if (navigator.onLine) {
        const result = await syncTickets(supabase, userId);
        await refresh();
        if (result.sent > 0) {
          setSubject("");
          setDescription("");
          setSuccessMessage("Support ticket submitted! Barangay staff will review and respond below.");
          return;
        }
      } else {
        setOfflineItems(await listTickets(userId));
      }

      setSubject("");
      setDescription("");
      setNotice("Saved on this device — not yet received by the barangay. It will send automatically when you reconnect.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ticket submission failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="resident-screen space-y-5 px-3 py-4 pb-8 min-[375px]:px-4">
      <header className="space-y-2">
        <Link
          href="/profile"
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Profile
        </Link>
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900">Help & Support Tickets</h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Report an issue or ask barangay staff for help. Never include passwords or verification codes.
          </p>
        </div>
      </header>

      {/* FAQs */}
      <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-4 w-4 text-blue-600" aria-hidden="true" />
          <h2 className="text-sm font-bold text-slate-900">Frequently asked questions</h2>
        </div>
        <div className="divide-y divide-slate-100">
          <details className="group py-2.5 text-sm">
            <summary className="cursor-pointer font-semibold text-slate-800 marker:text-blue-600">
              How do I verify my account?
            </summary>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              After registration, wait for barangay staff to review your application. Check the Pending Approval page to see your status.
            </p>
          </details>
          <details className="group py-2.5 text-sm">
            <summary className="cursor-pointer font-semibold text-slate-800 marker:text-blue-600">
              How do I track my document request?
            </summary>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Open My Requests to see real-time progress and pickup instructions.{" "}
              <Link href="/requests" className="font-semibold text-blue-700 underline">View requests</Link>
            </p>
          </details>
          <details className="group py-2.5 text-sm">
            <summary className="cursor-pointer font-semibold text-slate-800 marker:text-blue-600">
              What if my account is rejected?
            </summary>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Check the rejection reason and open a support ticket below so barangay staff can guide you on your next steps.
            </p>
          </details>
          <details className="group py-2.5 text-sm">
            <summary className="cursor-pointer font-semibold text-slate-800 marker:text-blue-600">
              How do I protect my data?
            </summary>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Never share passwords or one-time codes. For data access or closure requests, choose Privacy as your category.
            </p>
          </details>
        </div>
        <Link
          href="/chat"
          className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50/60 px-4 py-2.5 text-xs font-bold text-blue-700 transition-colors hover:bg-blue-100/70"
        >
          <MessageSquare className="h-4 w-4" aria-hidden="true" />
          Ask Ate Sora (AI Assistant)
        </Link>
      </section>

      {/* New Ticket Form */}
      <form onSubmit={submit} className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h2 className="text-base font-extrabold text-slate-900">New support ticket</h2>
          {category === "Privacy" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Direct online
            </span>
          )}
        </div>

        <label className="block space-y-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
          <span>Concern category</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as typeof category)}
            className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm font-medium text-slate-900 outline-none transition-all focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-500/20"
          >
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </label>

        <label className="block space-y-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
          <span>Subject</span>
          <input
            required
            minLength={5}
            maxLength={160}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Brief summary of your concern"
            className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-sm font-normal text-slate-900 placeholder:text-slate-400 outline-none transition-all focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-500/20"
          />
        </label>

        <label className="block space-y-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
          <span>Details</span>
          <textarea
            required
            minLength={10}
            maxLength={4000}
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe what happened so barangay staff can help..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm font-normal text-slate-900 placeholder:text-slate-400 outline-none transition-all focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-500/20"
          />
        </label>

        {successMessage && (
          <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>{successMessage}</span>
          </div>
        )}

        {notice && (
          <div role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <button
          disabled={busy}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
          <span>{busy ? "Submitting..." : "Submit ticket"}</span>
        </button>
      </form>

      {/* Queued Offline Tickets (only shown when pending items exist) */}
      {offlineItems.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <div className="flex items-center justify-between gap-3">
            <strong className="text-xs font-bold text-amber-950">Pending on this device: {offlineItems.length}</strong>
            <button
              type="button"
              onClick={() => void synchronize()}
              disabled={syncing || !isOnline}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} aria-hidden="true" />
              {syncing ? "Syncing..." : "Sync now"}
            </button>
          </div>
          <p className="text-xs text-amber-900">
            Offline tickets are drafts awaiting server confirmation. Keep app data until they sync.
          </p>
          {offlineItems.map((item) => (
            <p key={item.id} className="rounded-lg bg-white/70 px-2.5 py-1.5 text-xs font-medium text-amber-950">
              {item.subject} — {item.state === "needs_attention" ? "Action required" : "Waiting to sync"}
            </p>
          ))}
        </section>
      )}

      {/* My Tickets History */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-slate-900">My tickets</h2>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
            {tickets.length}
          </span>
        </div>

        {loading && (
          <div className="rounded-2xl border border-slate-100 bg-white p-5 text-center text-xs text-slate-500">
            Loading support tickets...
          </div>
        )}

        {!loading && tickets.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
            No support tickets yet.
          </div>
        )}

        {tickets.map((t) => (
          <article key={t.id} className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
            <div className="flex items-start justify-between gap-2">
              <strong className="text-sm font-bold leading-snug text-slate-900">{t.subject}</strong>
              <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${getTicketStatusStyle(t.status)}`}>
                {t.status}
              </span>
            </div>
            <p className="text-[11px] font-medium text-slate-500">
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">{t.category}</span>
              {" · "}
              {new Date(t.created_at).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" })}
            </p>
            <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-700">{t.description}</p>
            {t.staff_reply && (
              <div className="rounded-xl border border-blue-100 bg-blue-50/80 p-3">
                <p className="text-[11px] font-extrabold uppercase tracking-wide text-blue-800">Barangay staff reply</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-blue-950">{t.staff_reply}</p>
              </div>
            )}
          </article>
        ))}
      </section>
    </div>
  );
}
