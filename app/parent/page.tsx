import { requireRole } from "@/app/lib/auth";
import { childrenOf, pickChild, batchesOf, attendanceOf, testsOf, scheduleOf, studyOf, duesOf, paymentsOf } from "@/app/lib/parent-data";
import { HeroCard, Pill } from "@/app/components/ui/kit";
import { FeeDuesList } from "@/app/components/FeeDues";
import { heroStrip, ParentPage, ChildSwitch, NoChild, Stat, Grid, ListCard, Row, pctTone, inr, fmtDT, fmtDay } from "./ui";

export const dynamic = "force-dynamic";

export default async function ParentHome({ searchParams }: { searchParams: Promise<{ child?: string }> }) {
  const parent = await requireRole(["parent"]);
  const kids = await childrenOf(parent.id);
  const child = pickChild(kids, (await searchParams).child);
  const first = parent.name.split(" ")[0];
  if (!child) return <ParentPage title={`Hello, ${first}`}><NoChild /></ParentPage>;

  const q = kids.length > 1 ? `?child=${child.id}` : "";
  const [batches, att, tests, schedule, study, dues, pay] = await Promise.all([
    batchesOf(child.id), attendanceOf(child.id, 4), testsOf(child.id, 4), scheduleOf(child.id, 4), studyOf(child.id), duesOf(child), paymentsOf(child.id, 1),
  ]);
  const next = schedule[0];

  return (
    <ParentPage title={`Hello, ${first}`} sub={`Here's how ${child.name.split(" ")[0]} is doing at CLATians.`}>
      <ChildSwitch kids={kids} current={child} path="/parent" />

      <HeroCard>
        <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: "rgba(255,255,255,0.7)", textTransform: "uppercase", letterSpacing: "0.06em" }}>Student</p>
        <p style={{ margin: "2px 0 0", fontSize: 22, fontWeight: 800 }}>{child.name}</p>
        <p style={{ margin: "2px 0 0", fontSize: 13, color: "rgba(255,255,255,0.8)" }}>{batches.length ? batches.join(" · ") : "Not enrolled in a batch yet"}</p>
        <div style={{ ...heroStrip, marginTop: 14, padding: "10px 12px", display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 11, fontWeight: 700, color: "rgba(255,255,255,0.65)", textTransform: "uppercase" }}>{next?.live ? "Live now" : "Next class"}</span>
            <span style={{ display: "block", fontSize: 14, fontWeight: 700 }}>{next ? next.title : "Nothing scheduled"}</span>
            {next && !next.live && <span style={{ display: "block", fontSize: 12, color: "rgba(255,255,255,0.75)" }}>{fmtDT(next.startAt)}{next.teacher ? ` · ${next.teacher}` : ""}</span>}
          </span>
          {next?.live && <span style={{ background: "var(--red)", color: "white", fontSize: 11, fontWeight: 800, borderRadius: 6, padding: "3px 8px" }}>LIVE</span>}
        </div>
      </HeroCard>

      <Grid min={150}>
        <Stat icon="checkCircle" label="Attendance" value={att.pct === null ? "—" : `${att.pct}%`} sub={att.held ? `${att.attended} of ${att.held} classes` : "No classes yet"} warn={att.pct !== null && att.pct < 75} />
        <Stat icon="clipboard" tone="purple" label="Test average" value={tests.avg === null ? "—" : `${tests.avg}%`} sub={tests.taken ? `${tests.taken} tests · best ${tests.best}%` : "No tests yet"} />
        <Stat icon="book" tone="teal" label="Study material" value={study.pct === null ? "—" : `${study.pct}%`} sub={`${study.done} of ${study.total} done`} />
        <Stat icon="chat" tone="gold" label="Open doubts" value={String(study.openDoubts)} sub={study.openDoubts ? "waiting for faculty" : "all answered"} />
      </Grid>

      {dues.length > 0 && (
        <ListCard title="Fees due" href={`/parent/fees${q}`}>
          <div style={{ paddingTop: 4 }}><FeeDuesList dues={dues} /></div>
        </ListCard>
      )}

      <Grid min={300}>
        <ListCard title="Recent classes" href={`/parent/attendance${q}`} empty="No classes yet.">
          {att.recent.map((c, i) => <Row key={i} title={c.title} sub={fmtDT(c.startAt)} right={<Pill tone={c.present ? "green" : "red"}>{c.present ? "Present" : "Absent"}</Pill>} />)}
        </ListCard>
        <ListCard title="Recent tests" href={`/parent/tests${q}`} empty="No tests taken yet.">
          {tests.recent.map((t, i) => <Row key={i} title={t.title} sub={fmtDay(t.at)} right={<Pill tone={pctTone(t.pct)}>{t.pct === null ? "—" : `${t.pct}%`}</Pill>} />)}
        </ListCard>
        <ListCard title="Coming up" href={`/parent/schedule${q}`} empty="Nothing scheduled.">
          {schedule.map((c, i) => <Row key={i} title={c.title} sub={c.live ? "Happening now" : `${fmtDT(c.startAt)}${c.teacher ? ` · ${c.teacher}` : ""}`} right={c.live ? <Pill tone="red">LIVE</Pill> : undefined} />)}
        </ListCard>
      </Grid>

      <p style={{ margin: 0, fontSize: 12, color: "var(--ink-mute)", textAlign: "center" }}>
        Fees paid so far: <b style={{ color: "var(--ink)" }}>{inr(pay.total)}</b> · Read-only view, updated live from the classroom.
      </p>
    </ParentPage>
  );
}
