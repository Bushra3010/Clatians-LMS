"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import ClatLogo from "../components/ClatLogo";
import { AppIcon, type IconName } from "../components/AppIcon";
import { signupAction, verifySignupAction, resendSignupCodeAction, type SignupState } from "../lib/session-actions";

const initial: SignupState = {};

const PERKS: { icon: IconName; text: string }[] = [
  { icon: "gift", text: "Free study material & scholarship mock test" },
  { icon: "bolt", text: "AI Tutor — ask any CLAT doubt, 24×7" },
  { icon: "graduation", text: "Buy a batch to unlock live classes & full course" },
];

/**
 * Student signup in two steps: details → a 6-digit code emailed to them →
 * account created. `studentApp`: opened inside the Android app (no demo link).
 */
export default function SignupForm({ studentApp = false, verifyEmail = true }: { studentApp?: boolean; verifyEmail?: boolean }) {
  const [details, sendCode, sending] = useActionState(signupAction, initial);
  const [check, verify, verifying] = useActionState(verifySignupAction, initial);
  const [editing, setEditing] = useState(false);
  const [resent, setResent] = useState<SignupState | null>(null);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [code, setCode] = useState("");

  // Step 2 shows once a code is sent (and stays while the student types it).
  const email = details.email ?? check.email ?? "";
  const onVerify = !editing && (details.step === "verify" || check.step === "verify") && !!email;

  // A new code can be asked for once a minute — start the clock when a code is sent.
  const [seenDetails, setSeenDetails] = useState(details);
  if (details !== seenDetails) {
    setSeenDetails(details);
    if (details.step === "verify" && !details.error) setCooldown(60);
  }
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const resend = async () => {
    if (resending || cooldown > 0) return;
    setResending(true);
    const r = await resendSignupCodeAction(email);
    setResent(r);
    if (!r.error) { setCooldown(60); setCode(""); }
    setResending(false);
  };

  const error = onVerify ? (resent?.error ?? check.error ?? (details.step === "verify" ? details.error : undefined)) : (editing ? undefined : details.error ?? (check.step ? undefined : check.error));
  const info = onVerify ? (resent && !resent.error ? resent.info : details.info) : undefined;

  return (
    <div style={{
      minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
      background: "radial-gradient(circle at 85% 10%, rgba(245,166,35,0.25), transparent 40%), linear-gradient(155deg,#0B1A3F 0%,#12307A 55%,#1D4ED8 100%)",
    }}>
      <div style={{ width: "100%", maxWidth: 410 }}>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 18 }}>
          <div style={{ background: "white", borderRadius: 18, padding: "12px 26px", boxShadow: "0 10px 30px rgba(0,0,0,0.25)" }}>
            <ClatLogo size="md" showTagline={true} />
          </div>
        </div>

        <div style={{ background: "white", borderRadius: 22, padding: "28px 24px 24px", boxShadow: "0 18px 50px rgba(5,15,45,0.35)" }}>
          {/* Steps */}
          {verifyEmail && <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
            {["Your details", "Verify email"].map((label, i) => {
              const active = onVerify ? i === 1 : i === 0;
              const done = onVerify && i === 0;
              return (
                <span key={label} style={{ display: "flex", alignItems: "center", gap: 8, flex: i === 0 ? "0 0 auto" : 1 }}>
                  {i > 0 && <span style={{ flex: "0 0 24px", height: 2, background: onVerify ? "var(--blue)" : "var(--line)", borderRadius: 2 }} />}
                  <span style={{ width: 22, height: 22, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 800, background: active || done ? "var(--blue)" : "var(--surface-dim)", color: active || done ? "white" : "var(--ink-mute)" }}>
                    {done ? <AppIcon name="check" size={12} strokeWidth={3} color="white" /> : i + 1}
                  </span>
                  <span style={{ fontSize: 12.5, fontWeight: active ? 800 : 600, color: active ? "var(--ink)" : "var(--ink-mute)" }}>{label}</span>
                </span>
              );
            })}
          </div>}

          {!onVerify ? (
            <>
              <h1 style={{ margin: "0 0 4px", fontSize: 22, fontWeight: 800, color: "var(--ink)" }}>Create your free account</h1>
              <p style={{ margin: "0 0 16px", fontSize: 13.5, color: "var(--ink-soft)" }}>{verifyEmail ? <>We&apos;ll email you a code to verify it&apos;s really you.</> : "Start your CLAT prep in under a minute."}</p>

              <div style={{ background: "var(--blue-tint)", borderRadius: 14, padding: "12px 14px", marginBottom: 18, display: "flex", flexDirection: "column", gap: 8 }}>
                {PERKS.map((p) => (
                  <span key={p.text} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, fontWeight: 600, color: "var(--ink)" }}>
                    <AppIcon name={p.icon} size={15} color="var(--blue)" />{p.text}
                  </span>
                ))}
              </div>

              <form action={(fd) => { setEditing(false); setResent(null); setCode(""); sendCode(fd); }}>
                <label htmlFor="su-name" style={labelStyle}>Full name</label>
                <input id="su-name" name="name" required minLength={2} autoComplete="name" defaultValue="" placeholder="e.g. Ananya Verma" style={inputStyle} />

                <label htmlFor="su-email" style={{ ...labelStyle, marginTop: 14 }}>Email</label>
                <input id="su-email" name="email" type="email" required autoComplete="email" defaultValue={email} placeholder="you@example.com" style={inputStyle} />

                <label htmlFor="su-pass" style={{ ...labelStyle, marginTop: 14 }}>Password</label>
                <input id="su-pass" name="password" type="password" required minLength={6} autoComplete="new-password" placeholder="Minimum 6 characters" style={inputStyle} />

                {error && <ErrorBox text={error} />}

                <button type="submit" disabled={sending} style={{ ...primaryBtn, opacity: sending ? 0.75 : 1, cursor: sending ? "default" : "pointer" }}>
                  {sending ? (verifyEmail ? "Sending code…" : "Creating account…") : (verifyEmail ? "Send verification code" : "Create free account")}
                </button>
              </form>
            </>
          ) : (
            <>
              <h1 style={{ margin: "0 0 4px", fontSize: 22, fontWeight: 800, color: "var(--ink)" }}>Check your email</h1>
              <p style={{ margin: "0 0 18px", fontSize: 13.5, color: "var(--ink-soft)", lineHeight: 1.5 }}>
                Enter the 6-digit code we sent to <b style={{ color: "var(--ink)" }}>{email}</b>. It expires in 10 minutes.
              </p>

              <form action={verify}>
                <input type="hidden" name="email" value={email} />
                <input
                  name="code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  inputMode="numeric" autoComplete="one-time-code" autoFocus required pattern="\d{6}" maxLength={6}
                  placeholder="••••••" aria-label="6-digit code"
                  style={{ ...inputStyle, textAlign: "center", fontSize: 26, fontWeight: 800, letterSpacing: 12, padding: "14px 10px" }}
                />
                {info && !error && <p style={{ margin: "12px 0 0", fontSize: 12.5, color: "var(--success-text)", background: "var(--success)", borderRadius: 10, padding: "9px 12px" }}>{info} Check spam too.</p>}
                {error && <ErrorBox text={error} />}
                <button type="submit" disabled={verifying || code.length !== 6} style={{ ...primaryBtn, opacity: verifying || code.length !== 6 ? 0.6 : 1, cursor: verifying || code.length !== 6 ? "default" : "pointer" }}>
                  {verifying ? "Verifying…" : "Verify & create account"}
                </button>
              </form>

              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14, fontSize: 13 }}>
                <button type="button" onClick={() => { setEditing(true); setResent(null); setCode(""); }} style={linkBtn}>← Change details</button>
                <button type="button" onClick={resend} disabled={resending || cooldown > 0} style={{ ...linkBtn, color: cooldown > 0 ? "var(--ink-mute)" : "var(--blue)" }}>
                  {resending ? "Sending…" : cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
                </button>
              </div>
            </>
          )}

          <p style={{ margin: "18px 0 0", textAlign: "center", fontSize: 13, color: "var(--ink-soft)" }}>
            Already have an account? <Link href="/login" style={{ color: "var(--blue)", fontWeight: 700, textDecoration: "none" }}>Sign in</Link>
          </p>
          {!studentApp && (
            <p style={{ margin: "8px 0 0", textAlign: "center", fontSize: 12.5, color: "var(--ink-mute)" }}>
              Prefer talking to us first? <Link href="/enquiry" style={{ color: "var(--blue)", fontWeight: 700, textDecoration: "none" }}>Book a free demo</Link>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function ErrorBox({ text }: { text: string }) {
  return (
    <p role="alert" style={{ margin: "14px 0 0", fontSize: 13, color: "var(--error-text)", background: "var(--error)", borderRadius: 10, padding: "10px 12px", display: "flex", gap: 8 }}>
      <AppIcon name="alert" size={15} style={{ marginTop: 1, flexShrink: 0 }} />{text}
    </p>
  );
}

const labelStyle: React.CSSProperties = { display: "block", fontSize: 13, fontWeight: 600, color: "var(--ink)", marginBottom: 6 };
const inputStyle: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", border: "1.5px solid var(--line)", borderRadius: 12, background: "#F8FAFD",
  padding: "13px 14px", fontSize: 15, outline: "none", color: "var(--ink)",
};
const primaryBtn: React.CSSProperties = {
  width: "100%", marginTop: 18, border: "none", borderRadius: 14, padding: 15,
  background: "linear-gradient(135deg,var(--blue-dark),var(--blue))", color: "white", fontSize: 15.5, fontWeight: 700,
  boxShadow: "0 6px 18px rgba(11,92,255,0.3)",
};
const linkBtn: React.CSSProperties = { border: "none", background: "none", padding: 0, cursor: "pointer", fontWeight: 700, color: "var(--ink-soft)", fontSize: 13 };
