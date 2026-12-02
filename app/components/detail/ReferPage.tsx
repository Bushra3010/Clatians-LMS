"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { transferCreditAction } from "../../lib/credit-actions";
import { AppIcon } from "../AppIcon";
import { heroSurface, ScreenHeader, card, primaryBtn, smallBtn, goldBtn, input, page, body } from "../ui/kit";

export type Referral = { code: string; total: number; enrolled: number; credit: number };

export default function ReferPage({ onBack, referral }: { onBack: () => void; referral: Referral }) {
  const [copied, setCopied] = useState<"" | "code" | "link">("");

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const link = `${origin}/enquiry?ref=${referral.code}`;
  const shareText = `Join me at CLATians LMS for CLAT prep! Use my referral code ${referral.code} when you enquire: ${link}`;

  const copy = async (what: "code" | "link", value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(what);
      setTimeout(() => setCopied(""), 1800);
    } catch { /* clipboard unavailable */ }
  };

  const share = async () => {
    if (typeof navigator !== "undefined" && (navigator as Navigator & { share?: (d: ShareData) => Promise<void> }).share) {
      try { await (navigator as Navigator & { share: (d: ShareData) => Promise<void> }).share({ title: "CLATians LMS", text: shareText, url: link }); return; } catch { /* cancelled */ }
    }
    copy("link", shareText);
  };

  return (
    <div style={page}>
      <ScreenHeader title="Refer a Friend" onBack={onBack} />

      <div style={body}>
        {/* Hero */}
        <div style={{ ...heroSurface, padding: 22, color: "white", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center" }}>
          <span style={{ width: 56, height: 56, borderRadius: 18, background: "rgba(255,255,255,0.16)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <AppIcon name="gift" size={28} color="white" />
          </span>
          <p style={{ margin: "10px 0 0", fontSize: 17, fontWeight: 800 }}>Invite friends to CLATians</p>
          <p style={{ margin: "6px 0 16px", fontSize: 12.5, color: "rgba(255,255,255,0.8)" }}>Share your code — when a friend enquires with it, you get credit.</p>
          <div style={{ alignSelf: "stretch", background: "rgba(255,255,255,0.12)", border: "1.5px dashed rgba(255,255,255,0.4)", borderRadius: 16, padding: 14, letterSpacing: "0.15em", fontSize: 28, fontWeight: 900 }}>
            {referral.code}
          </div>
          <button onClick={() => copy("code", referral.code)} style={{ ...goldBtn, marginTop: 12, padding: "11px 20px", fontSize: 13.5 }}>
            <AppIcon name={copied === "code" ? "check" : "copy"} size={16} color="var(--ink)" strokeWidth={copied === "code" ? 3 : 2} />
            {copied === "code" ? "Copied" : "Copy code"}
          </button>
        </div>

        {/* Stats */}
        <div style={{ display: "flex", gap: 10 }}>
          {[
            { v: String(referral.total), l: "Enquiries referred" },
            { v: String(referral.enrolled), l: "Enrolled" },
            { v: `₹${referral.credit.toLocaleString("en-IN")}`, l: "Credit earned" },
          ].map((s, i) => (
            <div key={i} style={{ ...card, flex: 1, padding: "16px 10px", textAlign: "center" }}>
              <p style={{ margin: 0, fontSize: 20, fontWeight: 900, color: "var(--blue)" }}>{s.v}</p>
              <p style={{ margin: "2px 0 0", fontSize: 11, color: "var(--ink-soft)" }}>{s.l}</p>
            </div>
          ))}
        </div>

        {/* Credit explainer */}
        <div style={{ background: "var(--success)", border: "1px solid var(--success-border)", borderRadius: 18, padding: "14px 16px", display: "flex", gap: 10, alignItems: "flex-start" }}>
          <AppIcon name="wallet" size={18} color="var(--success-text)" style={{ marginTop: 1 }} />
          <p style={{ margin: 0, fontSize: 12.5, color: "var(--success-text)", lineHeight: 1.55 }}>
            <b>Earn ₹500 per enrollment.</b> When a friend you referred joins a batch, ₹500 credit lands here — it auto-applies as a discount on your next fee payment.
          </p>
        </div>

        <TransferCredit credit={referral.credit} />

        {/* Share link */}
        <div style={{ ...card, padding: 14 }}>
          <p style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 800, color: "var(--ink)" }}>Your invite link</p>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} style={{ ...input, flex: 1, minWidth: 0, width: "auto", padding: "10px 12px", fontSize: 12.5, color: "var(--ink-soft)", background: "var(--app-bg)" }} />
            <button onClick={() => copy("link", link)} style={{ ...smallBtn, padding: "10px 14px" }}>
              {copied === "link" ? <AppIcon name="check" size={15} strokeWidth={3} /> : "Copy"}
            </button>
          </div>
          <button onClick={share} style={{ ...primaryBtn, marginTop: 10, width: "100%" }}>
            <AppIcon name="share" size={16} color="white" />
            Share invite
          </button>
        </div>

        <p style={{ margin: "2px 4px 0", fontSize: 11, color: "var(--ink-mute)", textAlign: "center", lineHeight: 1.5 }}>
          Friends enter your code on the enquiry form (or open your link). You&apos;ll get a notification when a referral comes in.
        </p>
      </div>
    </div>
  );
}

/** Send some of your referral credit to another registered student. */
function TransferCredit({ credit }: { credit: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const amt = Math.floor(Number(amount) || 0);
  const ready = !!email.trim() && amt >= 1 && amt <= credit && !busy;

  const send = async () => {
    if (!ready) return;
    if (!window.confirm(`Send ₹${amt.toLocaleString("en-IN")} credit to ${email.trim()}? This can't be undone.`)) return;
    setBusy(true);
    setMsg(null);
    const r = await transferCreditAction(email, amt);
    setBusy(false);
    if (r.ok) {
      setMsg({ ok: true, text: `Sent ₹${amt.toLocaleString("en-IN")} to ${r.toName}. Your balance: ₹${(r.balance ?? 0).toLocaleString("en-IN")}.` });
      setEmail(""); setAmount("");
      router.refresh();
    } else setMsg({ ok: false, text: r.error ?? "Couldn't send the credit." });
  };

  return (
    <div style={{ ...card, padding: 14 }}>
      <button onClick={() => setOpen((o) => !o)} style={{ width: "100%", border: "none", background: "none", padding: 0, cursor: "pointer", display: "flex", alignItems: "center", gap: 10, textAlign: "left" }}>
        <span style={{ width: 38, height: 38, borderRadius: 12, background: "var(--blue-tint)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <AppIcon name="gift" size={18} color="var(--blue)" />
        </span>
        <span style={{ flex: 1 }}>
          <span style={{ display: "block", fontSize: 13.5, fontWeight: 800, color: "var(--ink)" }}>Transfer credit to a friend</span>
          <span style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginTop: 2 }}>Available: ₹{credit.toLocaleString("en-IN")}</span>
        </span>
        <AppIcon name="chevronDown" size={16} color="var(--ink-mute)" style={{ transform: open ? "rotate(180deg)" : "none" }} />
      </button>
      {open && (
        <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          {credit <= 0 ? (
            <p style={{ margin: 0, fontSize: 12.5, color: "var(--ink-soft)" }}>You don&apos;t have credit to send yet — refer a friend to earn some.</p>
          ) : (
            <>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Friend's registered email" style={{ ...input, padding: "11px 12px", fontSize: 14 }} />
              <div style={{ display: "flex", gap: 8 }}>
                <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} placeholder={`Amount (max ₹${credit})`} style={{ ...input, flex: 1, width: "auto", padding: "11px 12px", fontSize: 14 }} />
                <button onClick={() => setAmount(String(credit))} style={{ ...smallBtn, padding: "0 12px" }}>All</button>
              </div>
              <button onClick={send} disabled={!ready} style={{ ...primaryBtn, width: "100%", opacity: ready ? 1 : 0.55, cursor: ready ? "pointer" : "default" }}>
                {busy ? "Sending…" : "Send credit"}
              </button>
            </>
          )}
          {msg && <p style={{ margin: 0, fontSize: 12.5, borderRadius: 10, padding: "9px 12px", background: msg.ok ? "var(--success)" : "var(--error)", color: msg.ok ? "var(--success-text)" : "var(--error-text)" }}>{msg.text}</p>}
        </div>
      )}
    </div>
  );
}
