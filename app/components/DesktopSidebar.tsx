"use client";

import { AppIcon, type IconName } from "./AppIcon";

type Screen = "home" | "courses" | "study" | "ai" | "reels";
export type DeskNavKey = Screen | "profile" | "tests" | "live" | "free" | "predictor" | "planner" | "doubts" | "help" | "settings";

/**
 * Desktop navigation (≥1024px) — a CRM-style dark rail: brand, grouped
 * sections, and the signed-in student at the foot. Hidden on phones by CSS.
 */
export default function DesktopSidebar({ active, onNav, name, email }: {
  active: DeskNavKey | null;
  onNav: (key: DeskNavKey) => void;
  name: string;
  email: string;
}) {
  const groups: { title: string; items: { key: DeskNavKey; label: string; icon: IconName }[] }[] = [
    { title: "Main", items: [
      { key: "home", label: "Dashboard", icon: "home" },
      { key: "study", label: "My Learning", icon: "book" },
      { key: "courses", label: "Courses", icon: "library" },
      { key: "ai", label: "AI Prep", icon: "sparkle" },
      { key: "reels", label: "Reels", icon: "video" },
    ] },
    { title: "Practice", items: [
      { key: "tests", label: "Test Series", icon: "clipboard" },
      { key: "live", label: "Live Classes", icon: "video" },
      { key: "free", label: "Free Resources", icon: "gift" },
    ] },
    { title: "Tools", items: [
      { key: "predictor", label: "College Predictor", icon: "graduation" },
      { key: "planner", label: "Study Planner", icon: "calendar" },
      { key: "doubts", label: "My Doubts", icon: "chat" },
    ] },
  ];
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "S";

  const item = (k: DeskNavKey, label: string, icon: IconName) => {
    const on = active === k;
    return (
      <button key={k} onClick={() => onNav(k)} aria-current={on ? "page" : undefined} className={on ? "dsb-item on" : "dsb-item"}>
        <AppIcon name={icon} size={18} color={on ? "#FFFFFF" : "rgba(255,255,255,0.62)"} strokeWidth={on ? 2.3 : 2} />
        <span>{label}</span>
      </button>
    );
  };

  return (
    <aside className="app-sidebar">
      <button onClick={() => onNav("home")} aria-label="CLATians home" className="dsb-brand">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/clatians-logo-tight.png" alt="CLATians — Learn | Practice | Achieve" />
      </button>

      <div className="dsb-scroll">
        {groups.map((g) => (
          <div key={g.title} className="dsb-group">
            <p className="dsb-title">{g.title}</p>
            {g.items.map((it) => item(it.key, it.label, it.icon))}
          </div>
        ))}
      </div>

      <div className="dsb-foot">
        {item("help", "Help & Support", "help")}
        {item("settings", "Settings", "settings")}
        <button onClick={() => onNav("profile")} className={active === "profile" ? "dsb-user on" : "dsb-user"}>
          <span className="dsb-avatar">{initials}</span>
          <span style={{ minWidth: 0, flex: 1 }}>
            <span className="dsb-name">{name}</span>
            <span className="dsb-email">{email}</span>
          </span>
          <AppIcon name="chevronRight" size={15} color="rgba(255,255,255,0.5)" />
        </button>
      </div>
    </aside>
  );
}
