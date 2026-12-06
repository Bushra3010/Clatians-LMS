"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppIcon } from "./AppIcon";
import { startInstallmentCheckoutAction, verifyCheckoutAction } from "../lib/payment-actions";
import { openRazorpayCheckout } from "../lib/razorpay-checkout";
import { useInStudentApp } from "../lib/in-app";

/** A fee installment as the student / parent sees it (fine worked out on the server). */
export type FeeDue = {
  id: string; title: string; amount: number; dueDate: string; daysLate: number;
  fine: number; total: number; overdue: boolean; dueSoon: boolean; course: string | null;
  /** Parent portal: whose fee it is. */
  student?: string;
};

const inr = (n: number) => "₹" + n.toLocaleString("en-IN");
const fmtDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Pay one installment: Razorpay order → Checkout → server verification. */
async function payDue(id: string): Promise<{ ok: boolean; error?: string }> {
  const start = await startInstallmentCheckoutAction(id);
  if (!start.ok) return { ok: false, error: start.error };
  if (start.done) return { ok: true };
  const outcome = await openRazorpayCheckout(start.order);
  if (outcome.status === "dismissed") return { ok: false, error: "Payment cancelled." };
  if (outcome.status === "failed") return { ok: false, error: outcome.error };
  const res = await verifyCheckoutAction({ orderId: outcome.orderId, paymentId: outcome.paymentId, signature: outcome.signature });
  return { ok: res.ok, error: res.error };
}

function DueRow({ d, onPaid }: { d: FeeDue; onPaid: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const inApp = useInStudentApp(); // Play Store build: no in-app payments
  const pay = async () => {
    setBusy(true); setErr("");
    const r = await payDue(d.id);
    setBusy(false);
    if (r.ok) onPaid(); else setErr(r.error ?? "Payment failed.");
  };
  return (
    <div style={{ border: `1.5px solid ${d.overdue ? "#FECACA" : "var(--line)"}`, background: d.overdue ? "#FEF6F6" : "white", borderRadius: 14, padding: "12px 13px" }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          {d.student && <span style={{ display: "block", fontSize: 11, fontWeight: 800, color: "var(--blue)", textTransform: "uppercase", letterSpacing: "0.04em" }}>{d.student}</span>}
          <span style={{ display: "block", fontSize: 14, fontWeight: 800, color: "var(--ink)" }}>{d.title}</span>
          <span style={{ display: "block", fontSize: 12, marginTop: 2, fontWeight: 600, color: d.overdue ? "#DC2626" : d.dueSoon ? "#B45309" : "var(--ink-soft)" }}>
            {d.overdue ? `Was due ${fmtDate(d.dueDate)} · ${d.daysLate} day${d.daysLate > 1 ? "s" : ""} late` : `Due ${fmtDate(d.dueDate)}`}
          </span>
        </span>
        <span style={{ textAlign: "right", flexShrink: 0 }}>
          <span style={{ display: "block", fontSize: 17, fontWeight: 900, color: "var(--ink)" }}>{inr(d.total)}</span>
          {d.fine > 0 && <span style={{ display: "block", fontSize: 11, color: "#DC2626", fontWeight: 700 }}>incl. {inr(d.fine)} fine</span>}
        </span>
      </div>
      {!inApp && <button onClick={pay} disabled={busy} style={{ width: "100%", marginTop: 10, border: "none", borderRadius: 11, padding: 11, fontSize: 13.5, fontWeight: 800, color: "white", cursor: busy ? "default" : "pointer", opacity: busy ? 0.7 : 1, background: d.overdue ? "linear-gradient(135deg,#DC2626,#B91C1C)" : "linear-gradient(135deg,var(--blue-dark),var(--blue))" }}>
        {busy ? "Opening payment…" : `Pay ${inr(d.total)} now`}
      </button>}
      {err && <p style={{ margin: "8px 0 0", fontSize: 12, color: "var(--error-text)" }}>{err}</p>}
    </div>
  );
}

/** All dues as a list — for the Payments page and the parent portal. */
export function FeeDuesList({ dues }: { dues: FeeDue[] }) {
  const router = useRouter();
  if (dues.length === 0) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {dues.map((d) => <DueRow key={d.id} d={d} onPaid={() => router.refresh()} />)}
    </div>
  );
}

/**
 * The blocking reminder: while any fee is overdue it covers the screen on
 * every visit. "Remind me later" closes it until the next visit.
 */
export function FeeDuePopup({ dues, who = "your" }: { dues: FeeDue[]; who?: string }) {
  const router = useRouter();
  const overdue = dues.filter((d) => d.overdue);
  const key = "fee-popup-later:" + overdue.map((d) => d.id).join(",");
  const [hidden, setHidden] = useState(true);
  const inApp = useInStudentApp();

  useEffect(() => {
    const t = setTimeout(() => {
      let later = false;
      try { later = sessionStorage.getItem(key) === "1"; } catch { /* storage blocked */ }
      setHidden(later);
    }, 0);
    return () => clearTimeout(t);
  }, [key]);

  if (!overdue.length || hidden || inApp) return null;
  const total = overdue.reduce((n, d) => n + d.total, 0);
  const fines = overdue.reduce((n, d) => n + d.fine, 0);
  const later = () => { try { sessionStorage.setItem(key, "1"); } catch { /* storage blocked */ } setHidden(true); };

  return (
    <div role="alertdialog" aria-modal="true" aria-label="Fee overdue" style={{ position: "fixed", inset: 0, zIndex: 300, background: "rgba(10,20,45,0.6)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div style={{ width: "100%", maxWidth: 420, maxHeight: "90vh", overflowY: "auto", background: "white", borderRadius: 22, boxShadow: "0 20px 60px rgba(0,0,0,0.35)" }}>
        <div style={{ background: "linear-gradient(135deg,#B91C1C,#DC2626)", color: "white", padding: "18px 18px 16px", borderRadius: "22px 22px 0 0" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "rgba(255,255,255,0.18)", borderRadius: 20, padding: "4px 10px", fontSize: 11.5, fontWeight: 800 }}>
            <AppIcon name="alert" size={13} color="white" /> Fee overdue
          </span>
          <p style={{ margin: "10px 0 2px", fontSize: 20, fontWeight: 800 }}>{inr(total)} to pay</p>
          <p style={{ margin: 0, fontSize: 12.5, color: "rgba(255,255,255,0.85)" }}>
            {fines > 0 ? `Includes ${inr(fines)} late fine, which grows every day.` : `Please clear ${who} fee to avoid a late fine.`}
          </p>
        </div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          {overdue.map((d) => <DueRow key={d.id} d={d} onPaid={() => router.refresh()} />)}
          <button onClick={later} style={{ border: "none", background: "none", padding: 8, cursor: "pointer", fontSize: 13, fontWeight: 700, color: "var(--ink-soft)" }}>
            Remind me later
          </button>
        </div>
      </div>
    </div>
  );
}
