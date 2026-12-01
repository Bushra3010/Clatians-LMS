"use client";

import { useEffect, useRef, useState } from "react";
import { AppIcon } from "./AppIcon";

/**
 * Desktop top bar (≥1024px): where you are on the left, actions on the right —
 * the way a web dashboard is laid out. Hidden on phones by CSS (.desk-only).
 */
export default function DesktopHeader({
  title,
  crumbs,
  unreadCount = 0,
  name,
  onBell,
  onTests,
  onPredictor,
  onProfile,
  onSettings,
  onLogout,
}: {
  title: string;
  crumbs: string[];
  unreadCount?: number;
  name: string;
  onBell: () => void;
  onTests: () => void;
  onPredictor: () => void;
  onProfile: () => void;
  onSettings: () => void;
  onLogout: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setMenu(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "S";
  const first = name.split(" ")[0] || name;

  return (
    <header className="desk-only dh">
      <div style={{ minWidth: 0 }}>
        <div className="dh-crumbs">
          {crumbs.map((c, i) => (
            <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              {i > 0 && <AppIcon name="chevronRight" size={11} color="var(--ink-mute)" />}{c}
            </span>
          ))}
        </div>
        <h1 className="dh-title">{title}</h1>
      </div>

      <div className="dh-actions">
        <button onClick={onTests} className="dh-btn"><AppIcon name="clipboard" size={15} /> Test Series</button>
        <button onClick={onPredictor} className="dh-icon" aria-label="College Predictor" title="College Predictor"><AppIcon name="graduation" size={19} /></button>
        <button onClick={onBell} className="dh-icon" aria-label="Notifications" title="Notifications">
          <AppIcon name="bell" size={19} />
          {unreadCount > 0 && <span className="dh-badge">{unreadCount > 9 ? "9+" : unreadCount}</span>}
        </button>
        <span className="dh-sep" />
        <div ref={ref} style={{ position: "relative" }}>
          <button onClick={() => setMenu((m) => !m)} className="dh-user" aria-haspopup="menu" aria-expanded={menu}>
            <span className="dh-avatar">{initials}</span>
            <span className="dh-uname">{first}</span>
            <AppIcon name="chevronDown" size={14} color="var(--ink-soft)" />
          </button>
          {menu && (
            <div role="menu" className="dh-menu">
              {[
                { label: "My Profile", icon: "user" as const, on: onProfile },
                { label: "Settings", icon: "settings" as const, on: onSettings },
              ].map((m) => (
                <button key={m.label} role="menuitem" onClick={() => { setMenu(false); m.on(); }} className="dh-menu-item">
                  <AppIcon name={m.icon} size={15} color="var(--ink-soft)" />{m.label}
                </button>
              ))}
              <div style={{ height: 1, background: "var(--line)", margin: "4px 0" }} />
              <button role="menuitem" onClick={() => { setMenu(false); onLogout(); }} className="dh-menu-item" style={{ color: "var(--error-text)" }}>
                <AppIcon name="logout" size={15} color="var(--error-text)" />Log out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
