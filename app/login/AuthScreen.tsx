"use client";

import { useState } from "react";
import ClatLogo from "../components/ClatLogo";
import LoginForm from "./LoginForm";
import SignupForm from "../signup/SignupForm";

export type AuthTab = "login" | "register";

/**
 * The single auth screen: a Login tab for everyone (students, parents,
 * teachers, admins) and a Register tab for new students, who verify their
 * email with a 6-digit code before the account is created.
 */
export default function AuthScreen({ initialTab = "login", studentApp = false, verifyEmail = true }: {
  initialTab?: AuthTab; studentApp?: boolean; verifyEmail?: boolean;
}) {
  const [tab, setTab] = useState<AuthTab>(initialTab);
  const go = (t: AuthTab) => {
    setTab(t);
    // Keep the address in step so a refresh or a shared link opens the same tab.
    try { window.history.replaceState(null, "", t === "register" ? "/signup" : "/login"); } catch { /* ignore */ }
  };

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

        <div style={{ background: "white", borderRadius: 22, padding: "20px 24px 24px", boxShadow: "0 18px 50px rgba(5,15,45,0.35)" }}>
          <div role="tablist" aria-label="Login or register" style={{ display: "flex", background: "var(--surface-dim, #EEF2F8)", borderRadius: 14, padding: 4, marginBottom: 20 }}>
            {([["login", "Login"], ["register", "Register"]] as const).map(([k, label]) => {
              const on = tab === k;
              return (
                <button key={k} type="button" role="tab" aria-selected={on} onClick={() => go(k)} style={{
                  flex: 1, border: "none", borderRadius: 11, padding: "10px 0", cursor: "pointer",
                  fontSize: 14.5, fontWeight: 800, background: on ? "white" : "transparent",
                  color: on ? "var(--blue)" : "var(--ink-soft)", boxShadow: on ? "0 2px 8px rgba(15,35,80,0.12)" : "none",
                }}>{label}</button>
              );
            })}
          </div>

          {/* Both stay mounted so switching tabs never loses what was typed. */}
          <div role="tabpanel" hidden={tab !== "login"}>
            <LoginForm studentApp={studentApp} onRegister={() => go("register")} />
          </div>
          <div role="tabpanel" hidden={tab !== "register"}>
            <SignupForm verifyEmail={verifyEmail} onLogin={() => go("login")} />
          </div>
        </div>
      </div>
    </div>
  );
}
