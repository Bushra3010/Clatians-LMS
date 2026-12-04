import { requireRole } from "@/app/lib/auth";
import { childrenOf, pickChild, duesOf, paymentsOf } from "@/app/lib/parent-data";
import { FeeDuesList } from "@/app/components/FeeDues";
import { EmptyState } from "@/app/components/ui/kit";
import { ParentPage, ChildSwitch, NoChild, Stat, Grid, ListCard, Row, inr, fmtDay } from "../ui";

export const dynamic = "force-dynamic";

export default async function ParentFees({ searchParams }: { searchParams: Promise<{ child?: string }> }) {
  const parent = await requireRole(["parent"]);
  const kids = await childrenOf(parent.id);
  const child = pickChild(kids, (await searchParams).child);
  if (!child) return <ParentPage title="Fees & Payments"><NoChild /></ParentPage>;
  const [dues, pay] = await Promise.all([duesOf(child), paymentsOf(child.id, 50)]);
  const dueTotal = dues.reduce((n, d) => n + d.total, 0);
  const overdue = dues.filter((d) => d.overdue);

  return (
    <ParentPage title="Fees & Payments" sub={`Pay ${child.name.split(" ")[0]}'s installments online and see every receipt.`}>
      <ChildSwitch kids={kids} current={child} path="/parent/fees" />
      <Grid min={150}>
        <Stat icon="wallet" label="Due now" value={inr(dueTotal)} sub={dues.length ? `${dues.length} installment${dues.length > 1 ? "s" : ""}` : "Nothing due"} warn={overdue.length > 0} />
        <Stat icon="receipt" tone="green" label="Paid so far" value={inr(pay.total)} sub={`${pay.rows.length} payment${pay.rows.length === 1 ? "" : "s"}`} />
      </Grid>
      {dues.length > 0
        ? <ListCard title="Installments due"><div style={{ paddingTop: 4 }}><FeeDuesList dues={dues} /></div></ListCard>
        : <EmptyState icon="checkCircle" title="All fees are paid" text="Upcoming installments will show here with their due dates." />}
      <ListCard title="Payment history" empty="No payments yet.">
        {pay.rows.map((p) => (
          <Row key={p.invoice_no + p.created_at} title={p.course ?? "Fee payment"} sub={`${fmtDay(p.created_at)} · Invoice ${p.invoice_no} · ${p.method}`}
            right={<b style={{ fontSize: 14, color: "var(--ink)" }}>{inr(p.amount)}</b>} />
        ))}
      </ListCard>
    </ParentPage>
  );
}
