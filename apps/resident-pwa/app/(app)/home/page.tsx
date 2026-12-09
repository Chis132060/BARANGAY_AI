"use client";
import { NotificationOnboarding } from "@/components/onboarding/NotificationOnboarding";


import { useEffect, useState } from "react";
import { ClipboardList, Megaphone, ChevronRight, FileText } from "lucide-react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { loadPublicSnapshot } from "@/lib/offline/public-snapshots";

const quickActions = [
  { href: "/chat?services=1", label: "Request a Document", description: "Apply for a certificate or clearance", icon: FileText },
  { href: "/requests", label: "Track My Requests", description: "See progress and pickup details", icon: ClipboardList },
  { href: "/chat", label: "Ask Ate Sora", description: "Get help with barangay services", icon: null },
  { href: "/announcements", label: "Barangay Updates", description: "Read official announcements", icon: Megaphone },
];

const popularDocuments = [
  { href: "/chat?document=clearance", label: "Barangay Clearance" },
  { href: "/chat?document=indigency", label: "Certificate of Indigency" },
  { href: "/chat?document=business", label: "Business Clearance" },
];

export default function HomePage() {
  const [residentName, setResidentName] = useState("Resident");
  const [latestAnnouncement, setLatestAnnouncement] = useState<any>(null);
  const [activeRequest, setActiveRequest] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const supabase = createClient();

  useEffect(() => {
    async function loadDashboardData() {
      try {
        // 1. Get current authenticated user name
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        // A missing or expired session must not become a PostgREST filter like
        // `user_id=eq.`. Middleware will route the visitor back to sign-in.
        if (authError || !user) return;

        const name = user.user_metadata?.full_name || user.email?.split("@")[0] || "Resident";
        setResidentName(name.charAt(0).toUpperCase() + name.slice(1));

        // 2. Fetch latest published announcement posted by Admin
        const { data: annData } = await supabase
          .from("announcements")
          .select("id, title, description, category, image_url, published_date")
          .eq("status", "Published")
          .order("published_date", { ascending: false })
          .limit(1);

        if (annData && annData.length > 0) {
          setLatestAnnouncement(annData[0]);
        } else {
          try {
            const cached = await loadPublicSnapshot<Array<{id:string;title:string;description:string;category:string;image_url?:string|null;created_at:string}>>("announcements-v2");
            if (cached?.data.length) setLatestAnnouncement(cached.data[0]);
          } catch { /* browser storage may be unavailable */ }
        }

        // 3. Fetch active document request if any
        let reqData: any[] | null = null;
        const { data: resident } = await supabase
          .from("residents")
          .select("id")
          .eq("user_id", user.id)
          .maybeSingle();
        if (resident) {
          const response = await supabase
            .from("document_requests")
            .select("id, status, requested_date, document_type:document_types(name)")
            .eq("resident_id", resident.id)
            .order("requested_date", { ascending: false })
            .limit(1);
          reqData = response.data;
        }

        if (reqData && reqData.length > 0) {
          setActiveRequest(reqData[0]);
        }
      } catch (err) {
        console.error("Home load error:", err);
      } finally {
        setLoading(false);
      }
    }

    loadDashboardData();
  }, []);

  return (
    <div className="resident-screen space-y-5 px-4 py-5 pb-7">
      {/* Greeting Banner */}
      <section className="bg-gradient-to-r from-blue-600 to-indigo-600 rounded-2xl p-5 text-white shadow-md">
        <div className="flex items-center gap-2 mb-2">
          <img src="/ate-sora.jpg" alt="" aria-hidden="true" className="h-5 w-5 shrink-0 rounded-full object-cover object-top ring-1 ring-white/60" />
          <span className="text-xs font-bold uppercase tracking-wide text-blue-100">
            Smart Barangay Resident Portal
          </span>
        </div>
        <h1 className="text-2xl font-bold leading-tight">Kumusta, {residentName}!</h1>
        <p className="text-sm text-blue-100 mt-1.5">What would you like to do today?</p>
      </section>

      <NotificationOnboarding />
      {/* Quick Actions */}
      <section>
        <h2 className="text-sm font-bold text-slate-700 mb-3">
          What do you need?
        </h2>
        <div className="grid min-w-0 grid-cols-2 gap-3">
          {quickActions.map(({ href, label, description, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="flex min-h-[140px] min-w-0 flex-col items-start gap-2.5 rounded-2xl border border-blue-100
                         bg-blue-50/60 p-4 transition-all hover:bg-blue-100 hover:border-blue-200 hover:shadow-sm
                         focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              {Icon ? (
                <div className="rounded-xl bg-white p-2.5 text-blue-600 shadow-sm">
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </div>
              ) : (
                <img
                  src="/ate-sora.jpg"
                  alt="Ate Sora"
                  className="h-11 w-11 shrink-0 rounded-xl border border-white object-cover object-top shadow-sm"
                />
              )}
              <div className="flex-1 min-w-0 space-y-1">
                <span className="block text-sm font-bold leading-tight text-slate-900">{label}</span>
                <span className="block text-xs leading-relaxed text-slate-600">{description}</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Direct shortcuts keep the selected document when the application opens. */}
      <section aria-label="Popular document applications">
        <h2 className="mb-2 text-sm font-bold text-slate-700">Popular documents</h2>
        <p className="mb-3 text-sm text-slate-600">Tap a document to start its application.</p>
        <div className="flex flex-wrap gap-2.5">
          {popularDocuments.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="inline-flex min-h-[44px] items-center rounded-full border border-blue-200 bg-white px-4 py-2.5
                         text-sm font-semibold text-blue-700 hover:bg-blue-50 hover:border-blue-300 transition-all shadow-sm
                         focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              {item.label}
            </Link>
          ))}
        </div>
      </section>

      {/* Latest Announcement from Admin */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-slate-700">
            Latest Barangay Advisory
          </h2>
          <Link href="/announcements" className="text-sm text-blue-600 font-semibold flex items-center gap-1 hover:underline">
            View all <ChevronRight className="h-4 w-4" />
          </Link>
        </div>

        {loading ? (
          <div role="status" className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
            Loading the latest advisory...
          </div>
        ) : latestAnnouncement ? (
          <Link
            href={`/announcements?tab=announcements&announcement=${latestAnnouncement.id}`}
            className="block bg-white rounded-2xl border border-blue-100 p-4 shadow-sm space-y-2.5 relative overflow-hidden transition-colors hover:border-blue-300"
          >
            {latestAnnouncement.image_url && (
              <img
                src={latestAnnouncement.image_url}
                alt={latestAnnouncement.title}
                className="h-36 w-full rounded-xl bg-slate-100 object-cover"
              />
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase px-2.5 py-1 rounded-full bg-blue-100 text-blue-800">
                {latestAnnouncement.category || "General"}
              </span>
              <span className="text-xs text-slate-500 font-medium">
                {new Date(latestAnnouncement.published_date || latestAnnouncement.created_at).toLocaleDateString()}
              </span>
            </div>
            <h3 className="text-base font-bold text-slate-900 leading-snug">{latestAnnouncement.title}</h3>
            <p className="text-sm text-slate-600 line-clamp-2 leading-relaxed">{latestAnnouncement.description}</p>
            <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-blue-600">
              Read notice <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </Link>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center bg-slate-50">
            <Megaphone className="h-8 w-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-600">No active announcements</p>
          </div>
        )}
      </section>

      {/* Active Requests */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-slate-700">
            My Document Requests
          </h2>
          <Link href="/requests" className="text-sm text-blue-600 font-semibold flex items-center gap-1 hover:underline">
            View all <ChevronRight className="h-4 w-4" />
          </Link>
        </div>

        {loading ? (
          <div role="status" className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
            Loading your latest request...
          </div>
        ) : activeRequest ? (
          <Link href="/requests" className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex items-center justify-between gap-3 hover:border-blue-300 transition-colors" aria-label="View latest document request">
            <div className="space-y-1 min-w-0">
              <p className="text-sm font-bold text-slate-900">
                {activeRequest.document_type?.name || "Barangay Document"}
              </p>
              <p className="text-sm text-slate-600">
                Submitted {new Date(activeRequest.requested_date).toLocaleDateString()}
              </p>
            </div>
            <span className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold ${
              activeRequest.status === "Approved" || activeRequest.status === "Released"
                ? "bg-emerald-100 text-emerald-800"
                : "bg-amber-100 text-amber-800"
            }`}>
              {activeRequest.status}
            </span>
          </Link>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center bg-slate-50 space-y-2.5">
            <ClipboardList className="h-8 w-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-600">No recent document requests</p>
            <Link
              href="/chat?services=1"
              className="inline-block text-sm font-semibold text-blue-600 hover:underline"
            >
              Start a document request
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}

