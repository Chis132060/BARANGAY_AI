"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, ClipboardList, Megaphone, MessageCircle, User } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { NAV_BADGES_CHANGED, countActiveRequests, countUnseenAnnouncements, readSeenAnnouncements } from "@/lib/navigation/nav-badges";

const tabs = [
  { href: "/home", path: "/home", label: "Home", icon: Home },
  { href: "/requests", path: "/requests", label: "Requests", icon: ClipboardList },
  { href: "/announcements?tab=announcements", path: "/announcements", label: "Updates", icon: Megaphone },
  { href: "/chat", path: "/chat", label: "Ate Sora", icon: MessageCircle },
  { href: "/profile", path: "/profile", label: "Profile", icon: User },
] as const;

export function BottomNav({ overlay = false }: { overlay?: boolean }) {
  const pathname = usePathname();
  const [supabase] = useState(() => createClient());
  const [counts, setCounts] = useState({ requests: 0, updates: 0 });

  const refresh = useCallback(async () => {
    // The session identifies the local user; Supabase RLS enforces ownership.
    const { data: { session } } = await supabase.auth.getSession();
    const userId = session?.user?.id;
    if (!userId) {
      setCounts({ requests: 0, updates: 0 });
      return;
    }

    const [resident, published] = await Promise.all([
      supabase.from("residents").select("id").eq("user_id", userId).maybeSingle(),
      supabase.from("announcements").select("id").eq("status", "Published").limit(200),
    ]);

    let requests: number | null = null;
    if (!resident.error && resident.data?.id) {
      const { data, error } = await supabase.from("document_requests")
        .select("status").eq("resident_id", resident.data.id).limit(200);
      if (!error && data) {
        requests = countActiveRequests(data.map((item: { status: string | null }) => item.status));
      }
    } else if (!resident.error) {
      requests = 0;
    }

    // Only published, actually loaded records contribute to the Updates badge.
    const updates = !published.error && published.data
      ? countUnseenAnnouncements(
          published.data.map((item: { id: string }) => item.id),
          readSeenAnnouncements(userId)
        ) : null;

    // Preserve the last confirmed counts on network error, instead of claiming 0.
    setCounts(previous => ({
      requests: requests ?? previous.requests,
      updates: updates ?? previous.updates,
    }));
  }, [supabase]);

  useEffect(() => {
    let active = true;
    const safeRefresh = () => { if (active) void refresh().catch(() => {}); };
    safeRefresh();
    window.addEventListener("focus", safeRefresh);
    window.addEventListener("online", safeRefresh);
    window.addEventListener(NAV_BADGES_CHANGED, safeRefresh);
    window.addEventListener("barangay-outbox-synced", safeRefresh);
    const onVisibility = () => { if (!document.hidden) safeRefresh(); };
    document.addEventListener("visibilitychange", onVisibility);

    const channel = supabase.channel("resident-bottom-nav-status")
      .on("postgres_changes", { event: "*", schema: "public", table: "document_requests" }, safeRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "announcements" }, safeRefresh)
      .subscribe();
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      // Avoid making Supabase calls synchronously inside an auth callback.
      window.setTimeout(safeRefresh, 0);
    });
    return () => {
      active = false;
      window.removeEventListener("focus", safeRefresh);
      window.removeEventListener("online", safeRefresh);
      window.removeEventListener(NAV_BADGES_CHANGED, safeRefresh);
      window.removeEventListener("barangay-outbox-synced", safeRefresh);
      document.removeEventListener("visibilitychange", onVisibility);
      subscription.unsubscribe();
      void supabase.removeChannel(channel);
    };
  }, [supabase, refresh, pathname]);

  return (
    // Transparent floating pill bottom navigation with small left/right edge margin.
    // Overlays scrolling pages cleanly; remains in flex flow on /chat so input stays above nav.
    <div
      data-mobile-nav-bar="true"
      className={
        overlay
          ? "pointer-events-none absolute inset-x-0 bottom-0 z-40 w-full bg-transparent px-3 pb-3"
          : "relative z-40 w-full shrink-0 bg-transparent px-3 pt-1.5 pb-3"
      }
      style={{
        paddingBottom: "max(0.75rem, env(safe-area-inset-bottom, 0px))",
        paddingLeft: "max(0.75rem, env(safe-area-inset-left, 0px))",
        paddingRight: "max(0.75rem, env(safe-area-inset-right, 0px))",
      }}
    >
      <nav
        aria-label="Main navigation"
        className="pointer-events-auto mx-auto grid h-14 w-full max-w-[332px] grid-cols-5 items-center gap-0.5 rounded-full border border-slate-200/80 bg-white/95 px-3 shadow-[0_6px_22px_rgba(15,23,42,0.08)] backdrop-blur-md"
      >
        {tabs.map(({ href, path, label, icon: Icon }) => {
          const active = pathname === path || pathname.startsWith(path + "/");
          const count = path === "/requests" ? counts.requests : path === "/announcements" ? counts.updates : 0;
          const badgeDescription = path === "/requests" ? "active requests" : "new announcements";
          return (
            <Link
              key={path}
              href={href}
              aria-current={active ? "page" : undefined}
              aria-label={count ? `${label}, ${count} ${badgeDescription}` : label}
              title={label}
              className="group flex h-full min-w-0 items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 rounded-full motion-reduce:transition-none"
            >
              <span
                className={`relative flex h-10 w-10 items-center justify-center rounded-full transition-all duration-150 ${
                  active
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-400 [@media(hover:hover)]:group-hover:bg-slate-100 [@media(hover:hover)]:group-hover:text-blue-600"
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2.15 : 1.75} aria-hidden="true" />
                {count > 0 && (
                  <span
                    aria-hidden="true"
                    className={`absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full border-2 text-[9px] font-bold leading-none text-white ${
                      active ? "border-blue-600 bg-rose-500" : "border-white bg-rose-500"
                    }`}
                  >
                    {count > 9 ? "9+" : count}
                  </span>
                )}
              </span>
              <span className="sr-only">{label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
