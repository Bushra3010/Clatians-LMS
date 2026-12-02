"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import ClatLogo from "../components/ClatLogo";
import { AppIcon } from "../components/AppIcon";
import { loginAction, type LoginState } from "../lib/session-actions";

const initial: LoginState = {};

/**
 * One sign-in for everyone: students, teachers and admins sign in with their
 * own email and password, and each lands on their own home (app / teacher
 * panel / admin panel). No shared demo accounts are shown here.
 *
 * `studentApp`: opened inside the Android student app — students only.
 */
export default function LoginForm({ studentApp = false }: { studentApp?: boolean }) {
  const [state, action, pending] = useActionState(loginAction, initial);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);

  return (
    <div style={{
      minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
      background: "radial-gradient(circle at 85% 10%, rgba(245,166,35,0.25), transparent 40%), linear-gradient(155deg,#0B1A3F 0%,#12307A 55%,#1D4ED8 100%)",
    }}>
      <div style={{ width: "100%", maxWidth: 410 }}>
        {/* Brand */}
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 18 }}>
          <div style={{ background: "white", borderRadius: 18, padding: "12px 26px", boxShadow: "0 10px 30px rgba(0,0,0,0.25)" }}>
            <ClatLogo size="md" showTagline={true} />
          </div>
        </div>

        {/* Card */}
        <div style={{ background: "white", borderRadius: 22, padding: "28px 24px 24px", boxShadow: "0 18px 50px rgba(5,15,45,0.35)" }}>
          <h1 style={{ margin: "0 0 4px", fontSize: 22, fontWeight: 800, color: "var(--ink)" }}>Sign in</h1>
          <p style={{ margin: "0 0 22px", fontSize: 13.5, color: "var(--ink-soft)" }}>
            {studentApp ? "Welcome back — continue your CLAT prep" : "Students, teachers and admins — use your own email and password."}
          </p>

          <form action={action}>
            <label htmlFor="login-email" style={labelStyle}>Email</label>
            <div style={fieldWrap}>
              <AppIcon name="mail" size={17} color="var(--ink-mute)" />
              <input id="login-email" name="email" type="email" autoComplete="email" required value={email}
                onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" style={inputStyle} />
            </div>

            <label htmlFor="login-password" style={{ ...labelStyle, marginTop: 14 }}>Password</label>
            <div style={fieldWrap}>
              <AppIcon name="lock" size={17} color="var(--ink-mute)" />
              <input id="login-password" name="password" type={show ? "text" : "password"} autoComplete="current-password" required value={password}
                onChange={(e) => setPassword(e.target.value)} placeholder="Your password" style={inputStyle} />
              <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}
                style={{ border: "none", background: "none", padding: 4, cursor: "pointer", display: "flex", color: "var(--ink-soft)", fontSize: 12, fontWeight: 700 }}>
                {show ? "Hide" : <AppIcon name="eye" size={17} color="var(--ink-soft)" />}
              </button>
            </div>

            {state.error && (
              <p role="alert" style={{ margin: "14px 0 0", fontSize: 13, color: "var(--error-text)", background: "var(--error)", borderRadius: 10, padding: "10px 12px", display: "flex", gap: 8, alignItems: "flex-start" }}>
                <AppIcon name="alert" size={15} style={{ marginTop: 1, flexShrink: 0 }} />{state.error}
              </p>
            )}

            <button type="submit" disabled={pending} style={{
              width: "100%", marginTop: 18, border: "none", borderRadius: 14, padding: 15,
              background: "linear-gradient(135deg,var(--blue-dark),var(--blue))", color: "white",
              fontSize: 15.5, fontWeight: 700, cursor: pending ? "default" : "pointer", opacity: pending ? 0.75 : 1,
              boxShadow: "0 6px 18px rgba(11,92,255,0.3)",
            }}>
              {pending ? "Signing in…" : "Sign in"}
            </button>
          </form>

          <p style={{ margin: "14px 0 0", fontSize: 12, color: "var(--ink-mute)", textAlign: "center", lineHeight: 1.5 }}>
            Forgot your password? Ask your CLATians admin to reset it.
          </p>

          <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "18px 0 14px" }}>
            <div style={{ flex: 1, height: 1, background: "var(--line)" }} />
            <span style={{ fontSize: 12, color: "var(--ink-mute)" }}>New here?</span>
            <div style={{ flex: 1, height: 1, background: "var(--line)" }} />
          </div>

          <Link href="/signup" style={{
            display: "flex", alignItems: "center", justifyContent: "center", gap: 8, textDecoration: "none",
            background: "var(--blue-tint)", border: "1.5px solid #C9D8FF", borderRadius: 14,
            padding: 13, fontSize: 14, fontWeight: 700, color: "var(--blue)",
          }}>
            <AppIcon name="graduation" size={17} color="var(--blue)" /> Create a free student account
          </Link>
          {!studentApp && (
            <p style={{ margin: "12px 0 0", textAlign: "center", fontSize: 12.5, color: "var(--ink-mute)" }}>
              Prefer talking to us first?{" "}
              <Link href="/enquiry" style={{ color: "var(--blue)", fontWeight: 700, textDecoration: "none" }}>Book a free demo</Link>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

const labelStyle: React.CSSProperties = { display: "block", fontSize: 13, fontWeight: 600, color: "var(--ink)", marginBottom: 6 };
const fieldWrap: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: 10, border: "1.5px solid var(--line)", borderRadius: 12,
  background: "#F8FAFD", padding: "0 12px",
};
const inputStyle: React.CSSProperties = {
  flex: 1, minWidth: 0, border: "none", outline: "none", background: "transparent",
  padding: "13px 0", fontSize: 15, color: "var(--ink)",
};
