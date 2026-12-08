"use client";

import { useEffect, useRef, useState } from "react";
import { pushBack, goBack } from "@/app/lib/back-stack";
import { AppIcon } from "./AppIcon";
import PdfViewer from "./PdfViewer";
import {
  listDownloads, saveForOffline, removeDownload, onDownloadsChanged, formatSize,
  OPEN_DOWNLOADS_EVENT, type SavedFile,
} from "@/app/lib/offline-downloads";

/** "Save offline" button for a notes PDF / image. Shows "Saved" once it is on the phone. */
export function SaveOfflineButton({ url, title, kind = "pdf", style }: { url: string; title: string; kind?: SavedFile["kind"]; style?: React.CSSProperties }) {
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const check = () => setSaved(listDownloads().some((f) => f.url === url.trim()));
    check();
    return onDownloadsChanged(check);
  }, [url]);

  const base: React.CSSProperties = {
    display: "inline-flex", alignItems: "center", gap: 6, border: "1.5px solid var(--blue-tint, #dbe4ff)",
    background: "white", color: "var(--blue-dark, #0847c7)", borderRadius: 10, padding: "7px 11px",
    fontSize: 12.5, fontWeight: 800, cursor: "pointer", ...style,
  };

  if (saved) {
    return <span style={{ ...base, cursor: "default", color: "var(--green, #15803d)", borderColor: "#bbf7d0" }}><AppIcon name="checkCircle" size={14} color="currentColor" />Saved offline</span>;
  }
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
      <button type="button" disabled={busy} style={base} onClick={async () => {
        setBusy(true); setError("");
        try { await saveForOffline(url, title, kind); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
      }}>
        <AppIcon name="download" size={14} color="currentColor" />{busy ? "Saving…" : "Save offline"}
      </button>
      {error && <span style={{ fontSize: 11, color: "var(--red, #dc2626)", maxWidth: 220, textAlign: "right" }}>{error}</span>}
    </span>
  );
}

/**
 * The "Downloads" screen: everything saved for offline reading, opened right
 * here (works without internet). Opened from the profile menu or the offline
 * notice via openDownloads().
 */
export function DownloadsScreen() {
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<SavedFile[]>([]);
  const [viewing, setViewing] = useState<SavedFile | null>(null);

  const openRef = useRef(false);
  const viewingRef = useRef<SavedFile | null>(null);
  useEffect(() => { openRef.current = open; viewingRef.current = viewing; }, [open, viewing]);

  useEffect(() => {
    // Each step is on the app's back stack, so the phone's Back closes the file, then the screen.
    const show = () => {
      setFiles(listDownloads()); setViewing(null);
      if (openRef.current) return;
      openRef.current = true;
      setOpen(true);
      pushBack(() => { setOpen(false); setViewing(null); }, () => openRef.current);
    };
    const refresh = () => setFiles(listDownloads());
    window.addEventListener(OPEN_DOWNLOADS_EVENT, show);
    const off = onDownloadsChanged(refresh);
    return () => { window.removeEventListener(OPEN_DOWNLOADS_EVENT, show); off(); };
  }, []);

  const view = (f: SavedFile) => {
    setViewing(f);
    viewingRef.current = f;
    pushBack(() => setViewing(null), () => openRef.current && viewingRef.current === f);
  };

  if (!open) return null;

  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 1500, background: "var(--app-bg, #eef1fb)", overflowY: "auto",
      paddingTop: "env(safe-area-inset-top)", paddingBottom: "calc(20px + env(safe-area-inset-bottom))",
    }}>
      <div style={{ maxWidth: 640, margin: "0 auto", padding: "12px 16px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
          <button type="button" aria-label="Back" onClick={() => goBack(() => (viewing ? setViewing(null) : setOpen(false)))}
            style={{ width: 38, height: 38, borderRadius: 12, border: "none", background: "white", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
            <AppIcon name="chevronRight" size={18} color="var(--ink, #0f1729)" style={{ transform: "rotate(180deg)" }} />
          </button>
          <h1 style={{ margin: 0, fontSize: 19, fontWeight: 800, color: "var(--ink, #0f1729)", flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {viewing ? viewing.title : "Downloads"}
          </h1>
        </div>

        {viewing ? (
          viewing.kind === "pdf"
            ? <PdfViewer key={viewing.url} url={viewing.url} title={viewing.title} allowDownload={false} />
            // eslint-disable-next-line @next/next/no-img-element
            : <img src={viewing.url} alt={viewing.title} draggable={false} onContextMenu={(e) => e.preventDefault()} style={{ display: "block", width: "100%", borderRadius: 12, background: "white" }} />
        ) : files.length === 0 ? (
          <div style={{ background: "white", borderRadius: 18, padding: "22px 18px", textAlign: "center" }}>
            <AppIcon name="download" size={28} color="var(--blue, #0b5cff)" />
            <p style={{ margin: "10px 0 4px", fontSize: 15, fontWeight: 800, color: "var(--ink, #0f1729)" }}>Nothing saved yet</p>
            <p style={{ margin: 0, fontSize: 13, color: "var(--ink-mute, #64748b)", lineHeight: 1.5 }}>
              Open any notes PDF and tap <b>Save offline</b>. Saved notes open here even without internet.
            </p>
          </div>
        ) : (
          <>
            <p style={{ margin: "0 2px 10px", fontSize: 12.5, color: "var(--ink-mute, #64748b)" }}>
              {files.length} saved · {formatSize(files.reduce((n, f) => n + f.size, 0))} · these open without internet
            </p>
            <div style={{ background: "white", borderRadius: 18, padding: "4px 14px" }}>
              {files.map((f, i) => (
                <div key={f.url} style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 0", borderTop: i ? "1px solid var(--line, #e6eaf2)" : "none" }}>
                  <button type="button" onClick={() => view(f)} style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 12, background: "none", border: "none", padding: 0, textAlign: "left", cursor: "pointer" }}>
                    <span style={{ width: 38, height: 44, borderRadius: 8, background: "var(--red, #dc2626)", color: "white", fontSize: 10, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{f.kind === "pdf" ? "PDF" : "IMG"}</span>
                    <span style={{ minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: 14, fontWeight: 700, color: "var(--ink, #0f1729)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.title}</span>
                      <span style={{ display: "block", fontSize: 11.5, color: "var(--ink-mute, #64748b)" }}>{formatSize(f.size)} · saved {new Date(f.savedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
                    </span>
                  </button>
                  <button type="button" aria-label={`Delete ${f.title}`} onClick={() => removeDownload(f.url)}
                    style={{ width: 34, height: 34, borderRadius: 10, border: "none", background: "var(--app-bg, #eef1fb)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}>
                    <AppIcon name="trash" size={16} color="var(--ink-mute, #64748b)" />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
