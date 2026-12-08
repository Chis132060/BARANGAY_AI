"use client";

import { useEffect } from "react";

/** Clear stale development workers and register production PWA worker safely. */
export function ServiceWorkerCleanup() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    // In production, register /sw.js with an explicit undefined guard so
    // browsers or test contexts blocking service workers never throw on `.waiting`.
    if (process.env.NODE_ENV === "production") {
      void navigator.serviceWorker
        .register("/sw.js")
        .then((registration) => {
          if (!registration) return;
        })
        .catch(() => {});
      return;
    }

    // Keep the production service worker intact so offline support continues
    // to work. In development, an older production worker can serve stale JS
    // and leave the current React UI without working event handlers.
    if (process.env.NODE_ENV !== "development") return;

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
