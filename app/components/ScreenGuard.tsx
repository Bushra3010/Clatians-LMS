"use client";

import { useEffect, useState } from "react";

/**
 * Best-effort screen protection for the student app in a browser. A web page
 * can't truly stop screenshots or screen recording (the Android app does, with
 * FLAG_SECURE), so this makes capturing it harder:
 *   - the screen goes blank while the tab is hidden or the window loses focus
 *     (screen-capture tools, app switchers, other windows on top);
 *   - Print Screen blanks the screen and clears the clipboard; printing,
 *     saving the page and the right-click menu are blocked.
 */
export default function ScreenGuard() {
  const [covered, setCovered] = useState(false);

  useEffect(() => {
    let flash: ReturnType<typeof setTimeout> | undefined;
    const cover = () => setCovered(true);
    const uncover = () => { if (!document.hidden && document.hasFocus()) setCovered(false); };

    const onVisibility = () => (document.hidden ? cover() : uncover());
    // Clicking into an embedded player (YouTube / Instagram) also "blurs" the
    // window — that's not leaving the app, so don't blank the screen for it.
    const onBlur = () => setTimeout(() => {
      if (document.activeElement?.tagName !== "IFRAME") cover();
    }, 0);
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      if (k === "printscreen") {
        cover();
        void navigator.clipboard?.writeText(" ").catch(() => {});
        clearTimeout(flash);
        flash = setTimeout(uncover, 1500);
        return;
      }
      // Print, save page, view source.
      if (mod && (k === "p" || k === "s" || k === "u")) e.preventDefault();
      // Mac screenshot shortcuts (Cmd+Shift+3/4/5): blank the screen right away.
      if (e.metaKey && e.shiftKey && ["3", "4", "5"].includes(k)) {
        cover();
        clearTimeout(flash);
        flash = setTimeout(uncover, 1500);
      }
    };
    const noMenu = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, [contenteditable='true']")) return;
      e.preventDefault();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", uncover);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    document.addEventListener("contextmenu", noMenu);
    return () => {
      clearTimeout(flash);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", uncover);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
      document.removeEventListener("contextmenu", noMenu);
    };
  }, []);

  return (
    <>
      <style>{GUARD_CSS}</style>
      {covered && (
        <div role="presentation" style={{ position: "fixed", inset: 0, zIndex: 2147483001, background: "#0b1020", color: "white", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: 24 }}>
          <p style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>CLATians</p>
          <p style={{ margin: "6px 0 0", fontSize: 13, opacity: 0.75 }}>Content is hidden while the app is in the background.</p>
        </div>
      )}
    </>
  );
}

/** No text selection, image dragging or printing inside the student app. */
const GUARD_CSS = `
.app-frame { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.app-frame input, .app-frame textarea, .app-frame [contenteditable="true"] { -webkit-user-select: text; user-select: text; }
@media print { body { display: none !important; } }
`;
