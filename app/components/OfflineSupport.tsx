"use client";

import { useEffect, useState } from "react";
import { AppIcon } from "./AppIcon";
import { DownloadsScreen } from "./OfflineDownloads";
import { clearDownloads, openDownloads } from "@/app/lib/offline-downloads";

/** Wipe the offline copy of the student's pages and their saved downloads — call on logout. */
export function clearOfflineCache() {
  if (typeof window !== "undefined") clearDownloads();
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.controller?.postMessage("lms-clear");
  if (typeof caches !== "undefined") {
    caches.keys().then((keys) => keys.filter((k) => k.startsWith("lms-pages-")).forEach((k) => caches.delete(k))).catch(() => {});
  }
}

/**
 * Registers the offline service worker (production only — in development it
 * would cache hot-reloaded code) and shows a small notice while offline.
 */
export default function OfflineSupport() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (!offline) return <DownloadsScreen />;
  return (
    <>
    <DownloadsScreen />
    <div role="status" style={{
      position: "fixed", top: "calc(env(safe-area-inset-top, 0px) + 10px)", left: "50%", transform: "translateX(-50%)", zIndex: 2000,
      display: "flex", alignItems: "center", gap: 8, maxWidth: "calc(100vw - 32px)",
      background: "var(--ink, #0f1729)", color: "white", borderRadius: 999, padding: "8px 14px",
      fontSize: 12.5, fontWeight: 700, boxShadow: "0 8px 22px rgba(15,23,41,0.25)",
    }}>
      <AppIcon name="alert" size={14} color="var(--gold, #f5a623)" />
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>You&apos;re offline — showing saved content</span>
      <button type="button" onClick={openDownloads} style={{ marginLeft: 4, border: "none", borderRadius: 999, padding: "4px 10px", background: "var(--gold, #f5a623)", color: "var(--ink, #0f1729)", fontSize: 12, fontWeight: 800, cursor: "pointer", flexShrink: 0 }}>Downloads</button>
    </div>
    </>
  );
}
