"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { AppIcon, type IconName } from "../components/AppIcon";
import {
  loginAction, sendLoginCodeAction, verifyLoginCodeAction, resendLoginCodeAction,
  signupAction, verifySignupAction, resendSignupCodeAction,
  type LoginState,
} from "../lib/session-actions";

export type AuthTab = "login" | "register";

/**
 * The one auth screen. Everyone — students, parents, teachers, admins — logs
 * in with their email and a 6-digit code sent to it. New students register
 * from the button at the bottom (name + email, then the code).
 *
 * `otp` is false only on the live site before email (Resend) is set up: then
 * login and registration fall back to a password so nobody is locked out.
 */
export default function AuthScreen({ initialTab = "login", studentApp = false, otp = true }: {
  initialTab?: AuthTab; studentApp?: boolean; otp?: boolean;
}) {
  const [tab, setTab] = useState<AuthTab>(initialTab);
  const go = (t: AuthTab) => {
    setTab(t);
    try { window.history.replaceState(null, "", t === "register" ? "/signup" : "/login"); } catch { /* ignore */ }
  };

  return (
    <div style={{ minHeight: "100dvh", background: "white", display: "flex", justifyContent: "center" }}>
      <div style={{ width: "100%", maxWidth: 440, padding: "28px 20px 24px", display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", justifyContent: "center" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/clatians-logo.png" alt="CLATians" style={{ height: 58, width: "auto" }} />
        </div>

        <Slides />

        <div style={{ marginTop: 26 }}>
          {tab === "login"
            ? <LoginPanel otp={otp} />
            : <RegisterPanel otp={otp} />}

          <div style={{ display: "flex", alignItems: "center", gap: 14, margin: "22px 0" }}>
            <span style={{ flex: 1, height: 1, background: "#D9DEE7" }} />
            <span style={{ fontSize: 14, color: "#6B7487" }}>OR</span>
            <span style={{ flex: 1, height: 1, background: "#D9DEE7" }} />
          </div>

          {tab === "login" ? (
            <button type="button" onClick={() => go("register")} style={outlineBtn}>New student? Register</button>
          ) : (
            <button type="button" onClick={() => go("login")} style={outlineBtn}>Already have an account? Login</button>
          )}
        </div>

        <p style={{ margin: "auto 0 0", paddingTop: 26, fontSize: 12.5, lineHeight: 1.5, color: "#7A8296" }}>
          {studentApp ? "" : "Students, parents and teachers all log in here. "}
          By continuing you accept the CLATians Privacy Policy and Terms &amp; Conditions.
        </p>
        {!studentApp && (
          <p style={{ margin: "12px 0 0", display: "flex", justifyContent: "center", gap: 18, fontSize: 13, fontWeight: 700 }}>
            <a href="/teacher" style={{ color: "var(--blue)", textDecoration: "none" }}>Teacher panel</a>
            <a href="/parent" style={{ color: "var(--blue)", textDecoration: "none" }}>Parent panel</a>
          </p>
        )}
      </div>
    </div>
  );
}

/* ---------------- Login ---------------- */

export function LoginPanel({ otp, scope = "main" }: { otp: boolean; scope?: "admin" | "main" }) {
  if (!otp) return <PasswordLogin scope={scope} />;
  return (
    <CodeFlow
      send={sendLoginCodeAction}
      verify={verifyLoginCodeAction}
      resend={(email) => resendLoginCodeAction(email, scope)}
      hidden={{ scope }}
      verifyLabel="Verify & login"
      fields={(email, setEmail) => (
        <input name="email" type="email" required autoComplete="email" inputMode="email" value={email}
          onChange={(e) => setEmail(e.target.value)} placeholder="Enter your email address" aria-label="Email address" style={inputStyle} />
      )}
      canSend={(email) => /^\S+@\S+\.\S+$/.test(email.trim())}
    />
  );
}

/** Only used before email is set up on the live site. */
function PasswordLogin({ scope }: { scope: "admin" | "main" }) {
  const [state, action, pending] = useActionState(loginAction, {} as LoginState);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const ready = /^\S+@\S+\.\S+$/.test(email.trim()) && password.length > 0;
  return (
    <form action={action} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <input type="hidden" name="scope" value={scope} />
      <input name="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter your email address" aria-label="Email address" style={inputStyle} />
      <input name="password" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" aria-label="Password" style={inputStyle} />
      {state.error && <Note kind="error" text={state.error} />}
      <SubmitBtn ready={ready} busy={pending} label="Continue" busyLabel="Logging in…" />
    </form>
  );
}

/* ---------------- Register ---------------- */

function RegisterPanel({ otp }: { otp: boolean }) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  return (
    <>
      <p style={{ margin: "0 0 12px", fontSize: 15, fontWeight: 700, color: "#141B2D" }}>Create your free student account</p>
      <CodeFlow
        send={signupAction}
        verify={verifySignupAction}
        resend={resendSignupCodeAction}
        verifyLabel="Verify & create account"
        sendLabel={otp ? "Continue" : "Create account"}
        fields={(email, setEmail) => (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <input name="name" required minLength={2} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" aria-label="Full name" style={inputStyle} />
            <input name="email" type="email" required autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter your email address" aria-label="Email address" style={inputStyle} />
            {!otp && <input name="password" type="password" required minLength={6} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Create a password (6+ characters)" aria-label="Password" style={inputStyle} />}
          </div>
        )}
        canSend={(email) => name.trim().length >= 2 && /^\S+@\S+\.\S+$/.test(email.trim()) && (otp || password.length >= 6)}
      />
    </>
  );
}

/* ---------------- Shared: email → code ---------------- */

type Step = { error?: string; step?: "verify"; email?: string; info?: string; done?: string };

function CodeFlow({ send, verify, resend, fields, canSend, verifyLabel, sendLabel = "Continue", hidden = {} }: {
  send: (prev: Step, fd: FormData) => Promise<Step>;
  verify: (prev: Step, fd: FormData) => Promise<Step>;
  resend: (email: string) => Promise<Step>;
  fields: (email: string, setEmail: (v: string) => void) => React.ReactNode;
  canSend: (email: string) => boolean;
  verifyLabel: string;
  sendLabel?: string;
  /** Extra hidden fields sent with both steps (e.g. which login page). */
  hidden?: Record<string, string>;
}) {
  const extra = Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);
  const [sent, sendCode, sending] = useActionState(send, {} as Step);
  const [check, verifyCode, verifying] = useActionState(verify, {} as Step);
  const [email, setEmail] = useState("");
  const [editing, setEditing] = useState(false);
  const [resent, setResent] = useState<Step | null>(null);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [code, setCode] = useState("");

  // Signed in: load the user's home with a full page load.
  const done = check.done ?? sent.done;
  useEffect(() => {
    if (done) window.location.replace(done);
  }, [done]);

  // If the server doesn't answer, say so instead of spinning forever.
  const [slow, setSlow] = useState(false);
  const busyNow = verifying || sending;
  useEffect(() => {
    if (!busyNow) return;
    const t = setTimeout(() => setSlow(true), 20_000);
    return () => { clearTimeout(t); setSlow(false); };
  }, [busyNow]);
  const slowNote = slow && busyNow ? (
    <p role="alert" style={{ margin: 0, fontSize: 13, color: "var(--error-text)", background: "var(--error)", borderRadius: 10, padding: "10px 12px" }}>
      This is taking too long. Check your internet, then{" "}
      <button type="button" onClick={() => window.location.reload()} style={{ ...linkBtn, color: "var(--error-text)", textDecoration: "underline" }}>reload the page</button> and try again.
    </p>
  ) : null;

  const sentTo = sent.email ?? check.email ?? "";
  const onVerify = !editing && (sent.step === "verify" || check.step === "verify") && !!sentTo;

  // Start the one-minute resend clock whenever a code goes out.
  const [seen, setSeen] = useState(sent);
  if (sent !== seen) {
    setSeen(sent);
    if (sent.step === "verify" && !sent.error) setCooldown(60);
  }
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const doResend = async () => {
    if (resending || cooldown > 0) return;
    setResending(true);
    const r = await resend(sentTo);
    setResent(r);
    if (!r.error) { setCooldown(60); setCode(""); }
    setResending(false);
  };

  if (!onVerify) {
    const err = editing ? undefined : sent.error ?? (check.step ? undefined : check.error);
    return (
      <form action={(fd) => { setEditing(false); setResent(null); setCode(""); sendCode(fd); }} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {extra}
        {fields(email, setEmail)}
        {err && <Note kind="error" text={err} />}
        {slowNote}
        <SubmitBtn ready={canSend(email)} busy={sending || !!done} label={sendLabel} busyLabel={done ? "Opening…" : "Sending code…"} />
      </form>
    );
  }

  const err = resent?.error ?? check.error ?? (sent.step === "verify" ? sent.error : undefined);
  const info = resent && !resent.error ? resent.info : sent.info;
  return (
    <form action={verifyCode} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <input type="hidden" name="email" value={sentTo} />
      {extra}
      <p style={{ margin: 0, fontSize: 14, color: "#4B5468", lineHeight: 1.5 }}>
        Enter the 6-digit code sent to <b style={{ color: "#141B2D" }}>{sentTo}</b>
      </p>
      <CodeBoxes value={code} onChange={setCode} />
      {err ? <Note kind="error" text={err} /> : info ? <Note kind="info" text={`${info} Check spam too.`} /> : null}
      {slowNote}
      <SubmitBtn ready={code.length === 6} busy={verifying || !!done} label={verifyLabel} busyLabel={done ? "Opening…" : "Verifying…"} />
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5 }}>
        <button type="button" onClick={() => { setEditing(true); setResent(null); setCode(""); }} style={linkBtn}>Change email</button>
        <button type="button" onClick={doResend} disabled={resending || cooldown > 0} style={{ ...linkBtn, color: cooldown > 0 ? "#9AA1B1" : "var(--blue)" }}>
          {resending ? "Sending…" : cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
        </button>
      </div>
    </form>
  );
}

/** Six boxes over one real input, so paste and SMS/email autofill both work. */
function CodeBoxes({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [focused, setFocused] = useState(false);
  return (
    <div style={{ position: "relative" }}>
      <div style={{ display: "flex", gap: 8 }} aria-hidden>
        {Array.from({ length: 6 }, (_, i) => {
          const active = focused && (i === value.length || (i === 5 && value.length === 6));
          return (
            <span key={i} style={{
              flex: 1, height: 54, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 22, fontWeight: 700, color: "#141B2D",
              border: `1.5px solid ${active ? "var(--blue)" : value[i] ? "#9FB3DA" : "#CDD3DE"}`,
            }}>{value[i] ?? ""}</span>
          );
        })}
      </div>
      <input
        name="code" value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        inputMode="numeric" autoComplete="one-time-code" autoFocus required pattern="\d{6}" maxLength={6} aria-label="6-digit code"
        style={{ position: "absolute", inset: 0, width: "100%", opacity: 0, fontSize: 16, cursor: "text" }}
      />
    </div>
  );
}

/* ---------------- Slides ---------------- */

const SLIDES: { tag: string; title: string; sub: string; icon: IconName; from: string; to: string; chips: [IconName, string][] }[] = [
  { tag: "CLAT 2027", title: "Crack CLAT with CLATians", sub: "Live classes. Mock tests. Mentors.", icon: "graduation", from: "#E8EEFF", to: "#F6E9FF", chips: [["video", "Live classes"], ["trophy", "Top ranks"]] },
  { tag: "AI PREP", title: "Stuck on a doubt?", sub: "Ask the AI Tutor, any time.", icon: "sparkle", from: "#E6F6FF", to: "#EAF0FF", chips: [["chat", "Instant answers"], ["bulb", "Study coach"]] },
  { tag: "MOCK TESTS", title: "Practice like the real exam", sub: "Timed mocks with instant analysis.", icon: "clipboard", from: "#FFF3E3", to: "#FFEAF0", chips: [["clock", "Timed"], ["chart", "Analysis"]] },
  { tag: "FOR PARENTS", title: "Track progress, live", sub: "Attendance, tests and fees in one place.", icon: "users", from: "#E7F8EF", to: "#E8F1FF", chips: [["calendar", "Attendance"], ["checkCircle", "Results"]] },
];

function Slides() {
  const ref = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);

  // Move on every few seconds; a swipe by the user just changes where it continues from.
  useEffect(() => {
    const t = setInterval(() => {
      const el = ref.current;
      if (!el) return;
      const next = (Math.round(el.scrollLeft / el.clientWidth) + 1) % SLIDES.length;
      el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
    }, 4000);
    return () => clearInterval(t);
  }, []);

  return (
    <div style={{ marginTop: 18 }}>
      <div ref={ref} className="auth-slides"
        onScroll={(e) => { const el = e.currentTarget; setIndex(Math.round(el.scrollLeft / el.clientWidth)); }}
        style={{ display: "flex", overflowX: "auto", scrollSnapType: "x mandatory", scrollbarWidth: "none" }}>
        {SLIDES.map((s) => (
          <div key={s.tag} style={{ flex: "0 0 100%", scrollSnapAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
            <span style={{ background: "linear-gradient(135deg,#6D5BF6,#8B7BFF)", color: "white", borderRadius: 999, padding: "5px 14px", fontSize: 12.5, fontWeight: 800, letterSpacing: "0.04em" }}>{s.tag}</span>
            <p style={{ margin: "10px 0 2px", fontSize: 22, fontWeight: 800, color: "#141B2D", lineHeight: 1.2 }}>{s.title}</p>
            <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: "#4B5468" }}>{s.sub}</p>
            <div style={{ position: "relative", width: "100%", height: 170, marginTop: 14, borderRadius: 22, background: `linear-gradient(135deg,${s.from},${s.to})`, overflow: "hidden" }}>
              <span style={{ position: "absolute", width: 180, height: 180, borderRadius: "50%", background: "rgba(255,255,255,0.55)", left: "50%", top: "50%", transform: "translate(-50%,-50%)" }} />
              <span style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%,-50%)", width: 92, height: 92, borderRadius: 26, background: "linear-gradient(135deg,var(--blue-dark),var(--blue))", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 12px 28px rgba(11,92,255,0.3)" }}>
                <AppIcon name={s.icon} size={44} color="white" />
              </span>
              {s.chips.map(([icon, label], i) => (
                <span key={label} style={{
                  position: "absolute", ...(i === 0 ? { left: 14, top: 22 } : { right: 14, bottom: 22 }),
                  display: "flex", alignItems: "center", gap: 6, background: "white", borderRadius: 999, padding: "7px 12px",
                  fontSize: 12.5, fontWeight: 700, color: "#141B2D", boxShadow: "0 6px 16px rgba(20,27,45,0.1)",
                }}>
                  <AppIcon name={icon} size={14} color="var(--blue)" />{label}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 14 }}>
        {SLIDES.map((s, i) => (
          <span key={s.tag} style={{ width: 8, height: 8, borderRadius: "50%", background: i === index ? "#141B2D" : "#D9DEE7", transition: "background .2s" }} />
        ))}
      </div>
    </div>
  );
}

/* ---------------- Bits ---------------- */

function SubmitBtn({ ready, busy, label, busyLabel }: { ready: boolean; busy: boolean; label: string; busyLabel: string }) {
  const on = ready && !busy;
  return (
    <button type="submit" disabled={!on} style={{
      width: "100%", border: "none", borderRadius: 999, padding: "16px 0", fontSize: 16, fontWeight: 700,
      background: on ? "var(--blue)" : "#E6E8EC", color: on ? "white" : "#7A8296", cursor: on ? "pointer" : "default",
      transition: "background .15s",
    }}>{busy ? busyLabel : label}</button>
  );
}

function Note({ kind, text }: { kind: "error" | "info"; text: string }) {
  return (
    <p role={kind === "error" ? "alert" : "status"} style={{
      margin: 0, fontSize: 13, borderRadius: 10, padding: "10px 12px", display: "flex", gap: 8,
      color: kind === "error" ? "var(--error-text)" : "var(--success-text)", background: kind === "error" ? "var(--error)" : "var(--success)",
    }}>
      <AppIcon name={kind === "error" ? "alert" : "checkCircle"} size={15} style={{ marginTop: 1, flexShrink: 0 }} />{text}
    </p>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", border: "1.5px solid #CDD3DE", borderRadius: 14, background: "white",
  padding: "17px 16px", fontSize: 16, outline: "none", color: "#141B2D",
};
const outlineBtn: React.CSSProperties = {
  width: "100%", border: "2px solid var(--blue)", borderRadius: 999, background: "white", padding: "14px 0",
  fontSize: 15.5, fontWeight: 700, color: "#141B2D", cursor: "pointer",
};
const linkBtn: React.CSSProperties = { border: "none", background: "none", padding: 0, cursor: "pointer", fontWeight: 700, color: "#4B5468", fontSize: 13.5 };
