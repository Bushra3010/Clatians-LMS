"use client";

import { useState } from "react";
import { reportAiContentAction } from "@/app/lib/ai-report-actions";
import { AppIcon } from "./AppIcon";

const REASONS = [
  { key: "wrong", label: "Wrong or misleading" },
  { key: "offensive", label: "Offensive or harmful" },
  { key: "other", label: "Something else" },
];

/**
 * A small "Report" link under any AI-generated text. Opens a short form
 * (reason + optional note) and sends the text to the admins for review.
 */
export default function ReportAiButton({ source, content, light = false }: { source: string; content: string; light?: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("wrong");
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const muted = light ? "rgba(255,255,255,0.75)" : "var(--text-muted)";

  if (state === "done") {
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11.5, fontWeight: 700, color: light ? "white" : "var(--success-text)", padding: "2px 4px" }}>
        <AppIcon name="check" size={12} /> Reported. Thanks, we&apos;ll review it.
      </span>
    );
  }

  if (!open) {
    return (
      <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(true); }} style={{ background: "none", border: "none", padding: "2px 4px", cursor: "pointer", fontSize: 11.5, fontWeight: 700, color: muted, display: "inline-flex", alignItems: "center", gap: 4 }}>
        <AppIcon name="flag" size={12} /> Report
      </button>
    );
  }

  const send = async () => {
    setState("sending");
    try {
      const res = await reportAiContentAction({ source, reason, note, content });
      setState(res.ok ? "done" : "error");
    } catch {
      setState("error");
    }
  };

  return (
    <div onClick={(e) => e.stopPropagation()} style={{ marginTop: 6, background: "white", color: "var(--ink)", border: "1px solid var(--line)", borderRadius: 12, padding: 10, display: "flex", flexDirection: "column", gap: 8, fontSize: 12.5, textAlign: "left" }}>
      <strong style={{ fontSize: 12.5 }}>Report this AI content</strong>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {REASONS.map((r) => (
          <button key={r.key} type="button" onClick={() => setReason(r.key)} style={{ borderRadius: 20, padding: "5px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer", border: reason === r.key ? "1.5px solid var(--blue)" : "1px solid var(--line)", background: reason === r.key ? "var(--blue-tint)" : "white", color: reason === r.key ? "var(--blue)" : "var(--ink)" }}>
            {r.label}
          </button>
        ))}
      </div>
      <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} placeholder="What's wrong? (optional)" style={{ resize: "none", border: "1px solid var(--line)", borderRadius: 10, padding: "7px 9px", fontSize: 12.5, fontFamily: "inherit", color: "var(--ink)" }} />
      {state === "error" && <span style={{ color: "var(--error-text)", fontSize: 12 }}>Couldn&apos;t send the report. Please try again.</span>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button type="button" onClick={() => { setOpen(false); setState("idle"); }} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 12.5, fontWeight: 700, color: "var(--text-muted)" }}>Cancel</button>
        <button type="button" onClick={send} disabled={state === "sending"} style={{ border: "none", borderRadius: 10, padding: "7px 14px", fontSize: 12.5, fontWeight: 800, cursor: "pointer", background: "var(--blue)", color: "white", opacity: state === "sending" ? 0.7 : 1 }}>
          {state === "sending" ? "Sending…" : "Send report"}
        </button>
      </div>
    </div>
  );
}
