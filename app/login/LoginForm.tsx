"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { AppIcon, type IconName } from "../components/AppIcon";
import { loginAction, type LoginState } from "../lib/session-actions";

const initial: LoginState = {};

const ROLES: { icon: IconName; label: string }[] = [
  { icon: "graduation", label: "Student" },
  { icon: "users", label: "Parent" },
  { icon: "user", label: "Teacher" },
];

/**
 * The Login tab of the auth screen. One sign-in for everyone — students,
 * parents, teachers and admins — and each lands on their own home.
 * `studentApp`: opened inside the Android student app — students only.
 */
export default function LoginForm({ studentApp = false, onRegister }: { studentApp?: boolean; onRegister: () => void }) {
  const [state, action, pending] = useActionState(loginAction, initial);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);

  return (
    <>
          <h1 style={{ margin: "0 0 4px", fontSize: 22, fontWeight: 800, color: "var(--ink)" }}>Welcome back</h1>
          <p style={{ margin: "0 0 14px", fontSize: 13.5, color: "var(--ink-soft)" }}>
            {studentApp ? "Continue your CLAT prep" : "One login for everyone — use the email and password of your account."}
          </p>
          {!studentApp && (
            <div style={{ display: "flex", gap: 8, marginBottom: 18 }}>
              {ROLES.map((r) => (
                <span key={r.label} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4, background: "var(--blue-tint)", borderRadius: 12, padding: "9px 4px", fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>
                  <AppIcon name={r.icon} size={17} color="var(--blue)" />{r.label}
                </span>
              ))}
            </div>
          )}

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
            <span style={{ fontSize: 12, color: "var(--ink-mute)" }}>Registration is for students only</span>
            <div style={{ flex: 1, height: 1, background: "var(--line)" }} />
          </div>

          <button type="button" onClick={onRegister} style={{ width: "100%", cursor: "pointer",
            display: "flex", alignItems: "center", justifyContent: "center", gap: 8, textDecoration: "none",
            background: "var(--blue-tint)", border: "1.5px solid #C9D8FF", borderRadius: 14,
            padding: 13, fontSize: 14, fontWeight: 700, color: "var(--blue)",
          }}>
            <AppIcon name="graduation" size={17} color="var(--blue)" /> New student? Register here
          </button>
          {!studentApp && (
            <p style={{ margin: "12px 0 0", textAlign: "center", fontSize: 12.5, color: "var(--ink-mute)" }}>
              Prefer talking to us first?{" "}
              <Link href="/enquiry" style={{ color: "var(--blue)", fontWeight: 700, textDecoration: "none" }}>Book a free demo</Link>
            </p>
          )}
    </>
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
