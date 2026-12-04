"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { AppIcon, type IconName } from "./AppIcon";
import { logoutAction } from "../lib/session-actions";

export type PanelItem = { href: string; label: string; icon: IconName; badge?: number };
export type PanelGroup = { title: string; items: PanelItem[] };

/**
 * The shell for the admin and parent panels: the same dark CLATians sidebar
 * students see on desktop, a drawer on phones, and (for parents) a bottom tab
 * bar like the student app.
 */
export default function PanelShell({ role, groups, user, search, tabs, children }: {
  role: string;
  groups: PanelGroup[];
  user: { name: string; sub: string };
  /** Admin: a "find a student" box at the top of the sidebar. */
  search?: { action: string; placeholder: string };
  /** Phone bottom tabs (parent panel). */
  tabs?: PanelItem[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  // Close the drawer whenever the page changes (adjusting state during render).
  const [seenPath, setSeenPath] = useState(pathname);
  if (pathname !== seenPath) { setSeenPath(pathname); setOpen(false); }

  const all = groups.flatMap((g) => g.items).concat(tabs ?? []);
  const isOn = (href: string) => {
    const path = href.split("?")[0];
    // The longest matching link wins, so /admin doesn't light up on every admin page.
    const best = all.map((i) => i.href.split("?")[0]).filter((h) => pathname === h || pathname.startsWith(h + "/")).sort((a, b) => b.length - a.length)[0];
    return best === path;
  };
  const initials = user.name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();

  return (
    <div className={`ps-root${tabs ? " ps-has-tabs" : ""}`}>
      <header className="ps-top">
        <button className="ps-menu-btn" onClick={() => setOpen(true)} aria-label="Open menu"><AppIcon name="list" size={22} /></button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/clatians-logo.png" alt="CLATians" />
        <span className="ps-top-role">{role}</span>
      </header>

      {open && <div className="ps-backdrop" onClick={() => setOpen(false)} aria-hidden />}
      <aside className={`ps-side${open ? " open" : ""}`}>
        <Link href={groups[0]?.items[0]?.href ?? "/"} className="ps-brand" aria-label="CLATians home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/clatians-logo.png" alt="CLATians" />
        </Link>
        <p className="ps-role">{role}</p>

        {search && (
          <form action={search.action} method="get" className="ps-search">
            <span><AppIcon name="search" size={15} color="rgba(255,255,255,0.55)" /></span>
            <input name="q" placeholder={search.placeholder} aria-label={search.placeholder} />
          </form>
        )}

        <nav className="ps-scroll">
          {groups.map((g) => (
            <div key={g.title} className="ps-group">
              <p className="ps-title">{g.title}</p>
              {g.items.map((it) => (
                <Link key={it.href} href={it.href} className={`ps-item${isOn(it.href) ? " on" : ""}`}>
                  <AppIcon name={it.icon} size={17} />
                  <span>{it.label}</span>
                  {!!it.badge && <span className="ps-badge">{it.badge > 99 ? "99+" : it.badge}</span>}
                </Link>
              ))}
            </div>
          ))}
        </nav>

        <div className="ps-foot">
          <div className="ps-user">
            <span className="ps-avatar">{initials}</span>
            <span style={{ minWidth: 0 }}><span className="ps-name">{user.name}</span><span className="ps-sub">{user.sub}</span></span>
          </div>
          <form action={logoutAction}>
            <button className="ps-out"><AppIcon name="logout" size={15} /> Log out</button>
          </form>
        </div>
      </aside>

      <main className="ps-main">{children}</main>

      {tabs && (
        <nav className="ps-tabs" aria-label="Sections">
          {tabs.map((t) => (
            <Link key={t.href} href={t.href} className={`ps-tab${isOn(t.href) ? " on" : ""}`}>
              <AppIcon name={t.icon} size={21} />{t.label}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
