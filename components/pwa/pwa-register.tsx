"use client";

import { useEffect } from "react";
import { isDummyClientMode } from "@/lib/app-base-path";

const SW_UPDATE_THROTTLE_MS = 5 * 60 * 1000;

export function PwaRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator) || isDummyClientMode()) {
      return;
    }

    let activeRegistration: ServiceWorkerRegistration | null = null;
    let lastUpdateCheckAt = 0;

    const promoteWaitingWorker = (registration: ServiceWorkerRegistration) => {
      if (registration.waiting) {
        registration.waiting.postMessage({ type: "SKIP_WAITING" });
      }
    };

    const triggerUpdate = (registration: ServiceWorkerRegistration, force = false) => {
      const now = Date.now();
      if (!force && now - lastUpdateCheckAt < SW_UPDATE_THROTTLE_MS) {
        return;
      }
      lastUpdateCheckAt = now;
      registration.update().catch(() => {});
    };

    const registerWorker = async () => {
      try {
        const registration = await navigator.serviceWorker.register("/sw.js", {
          scope: "/",
          updateViaCache: "none",
        });
        activeRegistration = registration;

        promoteWaitingWorker(registration);
        triggerUpdate(registration, true);

        registration.addEventListener("updatefound", () => {
          const newWorker = registration.installing;
          if (newWorker) {
            newWorker.addEventListener("statechange", () => {
              if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
                promoteWaitingWorker(registration);
                console.log("[PWA] Update SPARTA SIAGA siap pada sesi berikutnya.");
              }
            });
          }
        });
      } catch (err) {
        console.warn("[PWA] Service Worker registration skipped:", err);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && activeRegistration) {
        triggerUpdate(activeRegistration);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    if (document.readyState === "complete") {
      registerWorker();
      return () => {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      };
    }

    window.addEventListener("load", registerWorker);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("load", registerWorker);
    };
  }, []);

  return null;
}

/**
 * Dummy-only passive nudge: NEVER registers or unregisters a Service Worker.
 * Simply asks any existing same-origin root registration (e.g. legacy v2) to fetch the latest /sw.js (v3+)
 * so /pengujian bypass rules activate cleanly without breaking the actual root PWA.
 */
export function DummySwUpdateNudge() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator) || !isDummyClientMode()) {
      return;
    }
    if (typeof navigator.serviceWorker.getRegistrations !== "function") {
      return;
    }

    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => {
        for (const reg of registrations) {
          try {
            const scopeUrl = new URL(reg.scope, window.location.origin);
            if (scopeUrl.origin === window.location.origin && scopeUrl.pathname === "/") {
              if (reg.waiting) {
                reg.waiting.postMessage({ type: "SKIP_WAITING" });
              }
              reg.update().catch(() => {});
            }
          } catch {
            // Ignore malformed scopes
          }
        }
      })
      .catch(() => {});
  }, []);

  return null;
}
