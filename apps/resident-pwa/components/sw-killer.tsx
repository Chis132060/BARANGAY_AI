"use client";

import { useEffect } from "react";

/** Register the production worker; clear stale production workers in dev. */
export function ServiceWorkerCleanup() {
  useEffect(() => {
    // Keep the production service worker intact so offline support continues
    // to work. In development, an older production worker can serve stale JS
    // and leave the current React UI without working event handlers.
    if (!("serviceWorker" in navigator)) return;

    if (process.env.NODE_ENV !== "development") {
      // Browsers may reject registration or return no registration when
      // policy blocks service workers. Native registration does not assume
      // a waiting/active worker exists. Online workflows must still work.
      void (async () => {
        try {
          await navigator.serviceWorker.register("/sw.js", { scope: "/" });
        } catch (error) {
          console.warn("[SW] Offline support unavailable:", error);
        }
      })();
      return;
    }

    void navigator.serviceWorker.getRegistrations().then(async (registrations) => {
      if (!registrations.length) return;
      await Promise.all(registrations.map((registration) => registration.unregister()));

      const reloadKey = "smart-barangay-sw-cleanup-reloaded";
      if (navigator.serviceWorker.controller && !sessionStorage.getItem(reloadKey)) {
        sessionStorage.setItem(reloadKey, "true");
        window.location.reload();
      }
    }).catch((error) => {
      console.warn("[SW] Could not remove stale development service workers:", error);
    });
  }, []);

  return null;
}
