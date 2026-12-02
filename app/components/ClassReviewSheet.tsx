"use client";

import { useState } from "react";
import { AppIcon } from "./AppIcon";
import { submitClassReviewAction } from "../lib/review-actions";

const LABELS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

/** Bottom sheet: rate a finished class 1–5 stars, with an optional comment. */
export default function ClassReviewSheet({ cls, onClose, onDone, prompt = false }: {
  cls: { id: string; title: string; teacher: string | null; myRating?: number };
  onClose: () => void;
  onDone: () => void;
  /** Shown on its own after a class (vs. opened by the student). */
  prompt?: boolean;
}) {
  const [rating, setRating] = useState(cls.myRating ?? 0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const submit = async () => {
    if (!rating || busy) return;
    setBusy(true);
    setErr("");
    const r = await submitClassReviewAction(cls.id, rating, comment);
    setBusy(false);
    if (r.ok) onDone(); else setErr(r.error ?? "Couldn't save your review.");
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Rate this class" onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(10,20,45,0.5)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 460, background: "white", borderRadius: "22px 22px 0 0", padding: "18px 18px calc(18px + env(safe-area-inset-bottom))", boxShadow: "0 -10px 40px rgba(0,0,0,0.2)" }}>
        <div style={{ width: 40, height: 4, borderRadius: 2, background: "var(--line)", margin: "0 auto 14px" }} />
        <p style={{ margin: 0, fontSize: 12, fontWeight: 800, color: "var(--blue)", textTransform: "uppercase", letterSpacing: "0.05em" }}>{prompt ? "How was today's class?" : "Rate this class"}</p>
        <p style={{ margin: "4px 0 2px", fontSize: 16.5, fontWeight: 800, color: "var(--ink)", lineHeight: 1.3 }}>{cls.title}</p>
        <p style={{ margin: 0, fontSize: 12.5, color: "var(--ink-soft)" }}>with {cls.teacher ?? "your faculty"}</p>

        <div style={{ display: "flex", justifyContent: "center", gap: 8, margin: "18px 0 4px" }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} onClick={() => setRating(n)} aria-label={`${n} star${n > 1 ? "s" : ""}`} style={{ border: "none", background: "none", padding: 4, cursor: "pointer" }}>
              <svg width="38" height="38" viewBox="0 0 24 24" fill={n <= rating ? "#F5A623" : "none"} stroke={n <= rating ? "#F5A623" : "#C5CDDD"} strokeWidth="1.6" strokeLinejoin="round">
                <path d="M12 2.8l2.83 5.73 6.32.92-4.57 4.46 1.08 6.3L12 17.2l-5.66 2.98 1.08-6.3-4.57-4.46 6.32-.92z" />
              </svg>
            </button>
          ))}
        </div>
        <p style={{ margin: 0, textAlign: "center", fontSize: 13, fontWeight: 700, color: rating ? "var(--ink)" : "var(--ink-mute)", minHeight: 18 }}>{LABELS[rating] || "Tap a star"}</p>

        <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} rows={3}
          placeholder="Anything the teacher should know? (optional)"
          style={{ width: "100%", boxSizing: "border-box", marginTop: 14, border: "1.5px solid var(--line)", borderRadius: 12, padding: "10px 12px", fontSize: 14, fontFamily: "inherit", resize: "none", outline: "none", background: "#F8FAFD", color: "var(--ink)" }} />

        {err && <p style={{ margin: "10px 0 0", fontSize: 12.5, color: "var(--error-text)" }}>{err}</p>}

        <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
          <button onClick={onClose} style={{ flex: "0 0 auto", border: "1px solid var(--line)", background: "white", borderRadius: 12, padding: "12px 16px", fontSize: 13.5, fontWeight: 700, color: "var(--ink-soft)", cursor: "pointer" }}>
            {prompt ? "Later" : "Cancel"}
          </button>
          <button onClick={submit} disabled={!rating || busy} style={{ flex: 1, border: "none", borderRadius: 12, padding: 12, fontSize: 14, fontWeight: 800, color: "white", cursor: rating && !busy ? "pointer" : "default", opacity: rating && !busy ? 1 : 0.55, background: "linear-gradient(135deg,var(--blue-dark),var(--blue))", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            {busy ? "Saving…" : <><AppIcon name="check" size={15} color="white" strokeWidth={2.6} /> Submit review</>}
          </button>
        </div>
      </div>
    </div>
  );
}
