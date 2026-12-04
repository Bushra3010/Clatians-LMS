import Link from "next/link";
import { AppIcon, type IconName } from "@/app/components/AppIcon";
import { EmptyState, IconTile, type Tone } from "@/app/components/ui/kit";
import { fmtIST } from "@/app/lib/dates";
import type { Child } from "@/app/lib/parent-data";

/** Building blocks shared by the parent panel pages (student-app look). */

// Plain style objects can't be imported from the client-only UI kit into
// these server pages (they arrive as client references), so they live here.
export const card: React.CSSProperties = { background: "white", borderRadius: 18, boxShadow: "var(--shadow-md)", border: "1px solid var(--line)" };
export const heroStrip: React.CSSProperties = { background: "rgba(255,255,255,0.09)", border: "1px solid rgba(255,255,255,0.16)", borderRadius: 16 };
export const smallBtn: React.CSSProperties = {
  background: "var(--blue-tint)", color: "var(--blue)", border: "none", borderRadius: 10, padding: "8px 14px",
  fontSize: 12.5, fontWeight: 800, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 5,
};

export const inr = (n: number) => "₹" + n.toLocaleString("en-IN");
export const fmtDT = (iso: string) => fmtIST(iso, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
export const fmtDay = (iso: string) => fmtIST(iso, { day: "numeric", month: "short", year: "numeric" });

export function ParentPage({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div style={{ maxWidth: 1040, margin: "0 auto", padding: "20px 16px 32px", display: "flex", flexDirection: "column", gap: 14 }}>
      <div>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: "var(--ink)", letterSpacing: "-0.02em" }}>{title}</h1>
        {sub && <p style={{ margin: "3px 0 0", fontSize: 13, color: "var(--ink-soft)" }}>{sub}</p>}
      </div>
      {children}
    </div>
  );
}

/** Pills to switch child, shown only when more than one is linked. */
export function ChildSwitch({ kids, current, path }: { kids: Child[]; current: Child; path: string }) {
  if (kids.length < 2) return null;
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {kids.map((k) => {
        const on = k.id === current.id;
        return (
          <Link key={k.id} href={`${path}?child=${k.id}`} style={{
            display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 999, textDecoration: "none",
            fontSize: 13, fontWeight: on ? 800 : 600, color: on ? "white" : "var(--ink)",
            background: on ? "linear-gradient(135deg,var(--blue-dark),var(--blue))" : "white", border: on ? "none" : "1px solid var(--line)",
          }}>
            <AppIcon name="graduation" size={14} />{k.name}
          </Link>
        );
      })}
    </div>
  );
}

export function NoChild() {
  return (
    <EmptyState icon="users" title="No student linked yet"
      text="Ask the CLATians office to link your child's account to this login. Then their attendance, tests, schedule and fees show up here." />
  );
}

export function Stat({ icon, tone = "blue", label, value, sub, warn }: { icon: IconName; tone?: Tone; label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div style={{ ...card, padding: 14, display: "flex", gap: 12, alignItems: "center" }}>
      <IconTile icon={icon} tone={warn ? "red" : tone} size={42} />
      <span style={{ minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 20, fontWeight: 800, color: warn ? "var(--error-text)" : "var(--ink)", lineHeight: 1.1 }}>{value}</span>
        <span style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--ink)", marginTop: 2 }}>{label}</span>
        {sub && <span style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginTop: 1 }}>{sub}</span>}
      </span>
    </div>
  );
}

export function Grid({ min = 220, children }: { min?: number; children: React.ReactNode }) {
  return <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))`, gap: 12 }}>{children}</div>;
}

/** A white card with a heading and a list of rows. */
export function ListCard({ title, href, empty, children }: { title: string; href?: string; empty?: string; children?: React.ReactNode }) {
  const has = Array.isArray(children) ? children.length > 0 : !!children;
  return (
    <section style={{ ...card, padding: "14px 16px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: "var(--ink)" }}>{title}</h2>
        {href && <Link href={href} style={{ fontSize: 12.5, fontWeight: 700, color: "var(--blue)", textDecoration: "none" }}>See all</Link>}
      </div>
      {has ? <div style={{ display: "flex", flexDirection: "column" }}>{children}</div> : <p style={{ margin: "6px 0", fontSize: 13, color: "var(--ink-mute)" }}>{empty}</p>}
    </section>
  );
}

export function Row({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderTop: "1px solid var(--line)" }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 13.5, fontWeight: 700, color: "var(--ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</span>
        {sub && <span style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginTop: 1 }}>{sub}</span>}
      </span>
      {right}
    </div>
  );
}

export function pctTone(p: number | null): Tone {
  return p === null ? "grey" : p >= 70 ? "green" : p >= 40 ? "gold" : "red";
}
