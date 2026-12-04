import { db } from "@/app/lib/db";
import { requireAdmin } from "@/app/lib/auth";
import { fmtIST } from "@/app/lib/dates";

export const dynamic = "force-dynamic";

const inr = (n: number) => "₹" + n.toLocaleString("en-IN");
const day = (iso: string) => fmtIST(iso, { day: "numeric", month: "short", year: "numeric" });

/**
 * Refer & Earn, from the admin side: who referred whom, credit students hold
 * (it comes off their next batch purchase) and credit moved between students.
 */
export default async function AdminReferralsPage() {
  await requireAdmin();

  const holders = await db.prepare(
    "SELECT id, name, email, referral_credit FROM users WHERE referral_credit > 0 ORDER BY referral_credit DESC"
  ).all() as { id: string; name: string; email: string; referral_credit: number }[];

  const referrals = await db.prepare(
    `SELECT l.name, l.email, l.status, l.reward_given, l.created_at, u.name AS referrer, u.email AS referrer_email
     FROM leads l JOIN users u ON u.id = l.referred_by ORDER BY l.created_at DESC LIMIT 200`
  ).all() as { name: string; email: string; status: string; reward_given: number; created_at: string; referrer: string; referrer_email: string }[];

  const transfers = await db.prepare(
    `SELECT t.amount, t.created_at, f.name AS from_name, f.email AS from_email, r.name AS to_name, r.email AS to_email
     FROM credit_transfers t LEFT JOIN users f ON f.id = t.from_id LEFT JOIN users r ON r.id = t.to_id
     ORDER BY t.created_at DESC LIMIT 200`
  ).all() as { amount: number; created_at: string; from_name: string | null; from_email: string | null; to_name: string | null; to_email: string | null }[];

  const outstanding = holders.reduce((n, h) => n + h.referral_credit, 0);
  const rewarded = referrals.filter((r) => r.reward_given === 1).length;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">Referrals &amp; Credit</h1>
        <p className="text-sm text-slate-500">Students refer friends from Refer &amp; Earn. Credit is earned when a referral enrols and comes off the student&apos;s next batch purchase.</p>
      </header>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { l: "Referrals", v: String(referrals.length), s: "friends referred" },
          { l: "Rewarded", v: String(rewarded), s: "enrolled and credited" },
          { l: "Credit outstanding", v: inr(outstanding), s: `${holders.length} students hold credit` },
          { l: "Transfers", v: String(transfers.length), s: "between students" },
        ].map((k) => (
          <div key={k.l} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">{k.l}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{k.v}</p>
            <p className="text-xs text-slate-500 mt-0.5">{k.s}</p>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Table title="Credit balances" empty="No student holds credit right now." head={["Student", "Credit"]}
          rows={holders.map((h) => [<Who key="w" name={h.name} email={h.email} />, <b key="c" className="text-slate-900">{inr(h.referral_credit)}</b>])} />
        <Table title="Credit transfers" empty="No transfers yet." head={["From → To", "Amount", "When"]}
          rows={transfers.map((t) => [
            <span key="w" className="text-slate-800">{t.from_name ?? "Deleted user"} <span className="text-slate-400">→</span> {t.to_name ?? "Deleted user"}</span>,
            inr(t.amount), day(t.created_at),
          ])} />
      </div>

      <Table title="Referrals" empty="No referrals yet." head={["Friend", "Referred by", "Status", "Date"]}
        rows={referrals.map((r) => [
          <Who key="f" name={r.name} email={r.email} />,
          <Who key="r" name={r.referrer} email={r.referrer_email} />,
          <span key="s" className={`rounded px-2 py-0.5 text-xs font-medium ${r.reward_given ? "bg-green-50 text-green-700" : "bg-slate-100 text-slate-600"}`}>{r.reward_given ? "Credited" : r.status}</span>,
          day(r.created_at),
        ])} />
    </div>
  );
}

function Who({ name, email }: { name: string; email: string }) {
  return <span><span className="block font-medium text-slate-900">{name}</span><span className="block text-xs text-slate-500">{email}</span></span>;
}

function Table({ title, head, rows, empty }: { title: string; head: string[]; rows: React.ReactNode[][]; empty: string }) {
  return (
    <section className="rounded-xl bg-white border border-slate-200 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 font-semibold text-slate-900 text-sm">{title}</div>
      {rows.length === 0 ? <p className="px-4 py-8 text-center text-sm text-slate-400">{empty}</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{head.map((h) => <th key={h} className="text-left font-medium px-4 py-2">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="px-4 py-2.5 text-slate-600">{c}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
