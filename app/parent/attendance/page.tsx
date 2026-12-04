import { requireRole } from "@/app/lib/auth";
import { childrenOf, pickChild, attendanceOf } from "@/app/lib/parent-data";
import { Pill, Progress } from "@/app/components/ui/kit";
import { card, ParentPage, ChildSwitch, NoChild, ListCard, Row, fmtDT } from "../ui";

export const dynamic = "force-dynamic";

export default async function ParentAttendance({ searchParams }: { searchParams: Promise<{ child?: string }> }) {
  const parent = await requireRole(["parent"]);
  const kids = await childrenOf(parent.id);
  const child = pickChild(kids, (await searchParams).child);
  if (!child) return <ParentPage title="Attendance"><NoChild /></ParentPage>;
  const att = await attendanceOf(child.id, 60);
  const low = att.pct !== null && att.pct < 75;

  return (
    <ParentPage title="Attendance" sub={`${child.name}'s live classes, present or absent.`}>
      <ChildSwitch kids={kids} current={child} path="/parent/attendance" />
      <div style={{ ...card, padding: 16 }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
          <span style={{ fontSize: 28, fontWeight: 800, color: low ? "var(--error-text)" : "var(--ink)" }}>{att.pct === null ? "—" : `${att.pct}%`}</span>
          <span style={{ fontSize: 13, color: "var(--ink-soft)" }}>{att.attended} attended · {att.held - att.attended} missed · {att.held} held</span>
        </div>
        <div style={{ marginTop: 10 }}><Progress pct={att.pct ?? 0} height={8} /></div>
        {low && <p style={{ margin: "10px 0 0", fontSize: 12.5, color: "var(--error-text)", fontWeight: 600 }}>Below 75% — regular attendance makes a big difference before CLAT.</p>}
      </div>
      <ListCard title="Class by class" empty="No classes held yet.">
        {att.recent.map((c, i) => (
          <Row key={i} title={c.title} sub={`${fmtDT(c.startAt)}${c.teacher ? ` · ${c.teacher}` : ""}${c.course ? ` · ${c.course}` : ""}`}
            right={<Pill tone={c.present ? "green" : "red"}>{c.present ? "Present" : "Absent"}</Pill>} />
        ))}
      </ListCard>
    </ParentPage>
  );
}
