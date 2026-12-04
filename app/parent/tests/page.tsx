import { requireRole } from "@/app/lib/auth";
import { childrenOf, pickChild, testsOf } from "@/app/lib/parent-data";
import { Pill } from "@/app/components/ui/kit";
import { ParentPage, ChildSwitch, NoChild, Stat, Grid, ListCard, Row, pctTone, fmtDay } from "../ui";

export const dynamic = "force-dynamic";

export default async function ParentTests({ searchParams }: { searchParams: Promise<{ child?: string }> }) {
  const parent = await requireRole(["parent"]);
  const kids = await childrenOf(parent.id);
  const child = pickChild(kids, (await searchParams).child);
  if (!child) return <ParentPage title="Tests & Results"><NoChild /></ParentPage>;
  const t = await testsOf(child.id, 60);

  return (
    <ParentPage title="Tests & Results" sub={`Every mock and practice test ${child.name.split(" ")[0]} has submitted.`}>
      <ChildSwitch kids={kids} current={child} path="/parent/tests" />
      <Grid min={150}>
        <Stat icon="clipboard" label="Tests taken" value={String(t.taken)} />
        <Stat icon="chart" tone="purple" label="Average score" value={t.avg === null ? "—" : `${t.avg}%`} />
        <Stat icon="trophy" tone="gold" label="Best score" value={t.best === null ? "—" : `${t.best}%`} />
      </Grid>
      <ListCard title="Results" empty="No tests taken yet.">
        {t.recent.map((r, i) => (
          <Row key={i} title={r.title} sub={`${fmtDay(r.at)} · ${r.score} / ${r.total}`} right={<Pill tone={pctTone(r.pct)}>{r.pct === null ? "—" : `${r.pct}%`}</Pill>} />
        ))}
      </ListCard>
    </ParentPage>
  );
}
