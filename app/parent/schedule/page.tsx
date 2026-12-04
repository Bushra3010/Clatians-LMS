import { requireRole } from "@/app/lib/auth";
import { childrenOf, pickChild, scheduleOf } from "@/app/lib/parent-data";
import { Pill } from "@/app/components/ui/kit";
import { ParentPage, ChildSwitch, NoChild, ListCard, Row, fmtDT } from "../ui";

export const dynamic = "force-dynamic";

export default async function ParentSchedule({ searchParams }: { searchParams: Promise<{ child?: string }> }) {
  const parent = await requireRole(["parent"]);
  const kids = await childrenOf(parent.id);
  const child = pickChild(kids, (await searchParams).child);
  if (!child) return <ParentPage title="Class Schedule"><NoChild /></ParentPage>;
  const list = await scheduleOf(child.id, 60);

  return (
    <ParentPage title="Class Schedule" sub={`Upcoming live classes in ${child.name.split(" ")[0]}'s batches.`}>
      <ChildSwitch kids={kids} current={child} path="/parent/schedule" />
      <ListCard title="Upcoming classes" empty="Nothing scheduled right now.">
        {list.map((c, i) => (
          <Row key={i} title={c.title} sub={`${c.live ? "Happening now" : fmtDT(c.startAt)}${c.teacher ? ` · ${c.teacher}` : ""}${c.course ? ` · ${c.course}` : ""}`}
            right={c.live ? <Pill tone="red">LIVE</Pill> : undefined} />
        ))}
      </ListCard>
    </ParentPage>
  );
}
