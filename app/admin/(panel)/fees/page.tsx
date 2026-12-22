import ConfirmButton from "@/app/components/ConfirmButton";
import { db } from "@/app/lib/db";
import { requireAdmin } from "@/app/lib/auth";
import { fineRule, computeDue, todayIST } from "@/app/lib/fees";
import { saveFineRuleAction, addInstallmentsAction, markInstallmentPaidAction, deleteInstallmentAction, editInstallmentAction } from "@/app/lib/fee-actions";

export const dynamic = "force-dynamic";

const inputCls = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none";
const inr = (n: number) => "₹" + n.toLocaleString("en-IN");

type Row = { id: string; user_id: string; title: string; amount: number; due_date: string; status: string; fine_paid: number; paid_at: string; invoice_no: string; student: string; email: string; course: string | null };

export default async function AdminFeesPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  await requireAdmin();
  const show = (await searchParams).show ?? "pending";
  const rule = await fineRule();
  const today = todayIST();

  const students = await db.prepare("SELECT id, name, email FROM users WHERE role = 'student' AND status = 'active' ORDER BY name").all() as { id: string; name: string; email: string }[];
  const courses = await db.prepare("SELECT id, name FROM courses WHERE status = 'active' ORDER BY name").all() as { id: string; name: string }[];
  const rows = await db.prepare(
    `SELECT f.id, f.user_id, f.title, f.amount, f.due_date, f.status, f.fine_paid, f.paid_at, f.invoice_no, u.name AS student, u.email, c.name AS course
     FROM fee_installments f JOIN users u ON u.id = f.user_id LEFT JOIN courses c ON c.id = f.course_id
     ORDER BY f.status = 'paid', f.due_date, u.name`
  ).all() as Row[];

  const withDue = rows.map((r) => ({ ...r, due: computeDue(r, rule, today) }));
  const pending = withDue.filter((r) => r.status === "pending");
  const overdue = pending.filter((r) => r.due.overdue);
  const shown = show === "overdue" ? overdue : show === "paid" ? withDue.filter((r) => r.status === "paid") : show === "all" ? withDue : pending;
  const sum = (xs: typeof withDue, f: (x: (typeof withDue)[number]) => number) => xs.reduce((n, x) => n + f(x), 0);

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Fee Dues</h1>
        <p className="text-sm text-slate-500 mt-1">Installments per student. Students and parents get reminders 3 days before, on the day, and daily once overdue — with the late fine added automatically.</p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { l: "Pending", v: inr(sum(pending, (r) => r.amount)), s: `${pending.length} installments` },
          { l: "Overdue", v: inr(sum(overdue, (r) => r.due.total)), s: `${overdue.length} installments · incl. fines` },
          { l: "Fines so far", v: inr(sum(overdue, (r) => r.due.fine)), s: `₹${rule.perDay}/day · cap ₹${rule.cap}` },
          { l: "Collected", v: inr(sum(withDue.filter((r) => r.status === "paid"), (r) => r.amount + r.fine_paid)), s: "via installments" },
        ].map((k) => (
          <div key={k.l} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">{k.l}</p>
            <p className={`mt-1 text-2xl font-bold ${k.l === "Overdue" && overdue.length ? "text-red-600" : "text-slate-900"}`}>{k.v}</p>
            <p className="text-xs text-slate-500 mt-0.5">{k.s}</p>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Add installments */}
        <form action={addInstallmentsAction} className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="font-semibold text-slate-900">Add fee installments</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">Student</span>
              <select name="userId" required className={inputCls} defaultValue="">
                <option value="" disabled>Choose a student…</option>
                {students.map((s) => <option key={s.id} value={s.id}>{s.name} — {s.email}</option>)}
              </select>
            </label>
            <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">Course (optional)</span>
              <select name="courseId" className={inputCls} defaultValue="">
                <option value="">—</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">Title</span>
              <input name="title" placeholder="Fee installment" className={inputCls} />
            </label>
            <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">Amount per installment (₹)</span>
              <input name="amount" type="number" min={1} required className={inputCls} />
            </label>
            <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">First due date</span>
              <input name="dueDate" type="date" required defaultValue={today} className={inputCls} />
            </label>
            <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">Number of installments (monthly)</span>
              <input name="count" type="number" min={1} max={24} defaultValue={1} className={inputCls} />
            </label>
          </div>
          <button className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2">Add installments</button>
        </form>

        {/* Late fine rule */}
        <form action={saveFineRuleAction} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="font-semibold text-slate-900">Late fine</h2>
          <p className="text-xs text-slate-500">Added automatically for each day after the due date, up to the cap.</p>
          <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">Fine per day (₹)</span>
            <input name="perDay" type="number" min={0} defaultValue={rule.perDay} className={inputCls} />
          </label>
          <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">Maximum fine (₹)</span>
            <input name="cap" type="number" min={0} defaultValue={rule.cap} className={inputCls} />
          </label>
          <button className="rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold px-4 py-2">Save fine rule</button>
        </form>
      </div>

      {/* List */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2 text-sm">
          {[["pending", "Pending"], ["overdue", `Overdue (${overdue.length})`], ["paid", "Paid"], ["all", "All"]].map(([k, l]) => (
            <a key={k} href={`?show=${k}`} className={`rounded-full px-3 py-1 font-medium ${show === k ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{l}</a>
          ))}
        </div>
        {shown.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-slate-500">Nothing here.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr><th className="text-left px-4 py-2">Student</th><th className="text-left px-4 py-2">Installment</th><th className="text-left px-4 py-2">Due</th><th className="text-right px-4 py-2">Amount</th><th className="text-right px-4 py-2">Fine</th><th className="text-right px-4 py-2">Total</th><th className="px-4 py-2" /></tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const paid = r.status === "paid";
                  const fine = paid ? r.fine_paid : r.due.fine;
                  return (
                    <tr key={r.id} className="border-t border-slate-100 align-top">
                      <td className="px-4 py-3"><span className="font-medium text-slate-900">{r.student}</span><span className="block text-xs text-slate-500">{r.email}</span></td>
                      <td className="px-4 py-3"><span className="text-slate-800">{r.title}</span>{r.course && <span className="block text-xs text-slate-500">{r.course}</span>}</td>
                      <td className="px-4 py-3">
                        <span className="text-slate-800">{r.due_date}</span>
                        <span className={`block text-xs font-medium ${paid ? "text-green-600" : r.due.overdue ? "text-red-600" : r.due.dueSoon ? "text-amber-600" : "text-slate-500"}`}>
                          {paid ? `Paid ${r.paid_at} · ${r.invoice_no}` : r.due.overdue ? `${r.due.daysLate} day${r.due.daysLate > 1 ? "s" : ""} late` : r.due.dueSoon ? "Due soon" : "Upcoming"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right text-slate-800">{inr(r.amount)}</td>
                      <td className={`px-4 py-3 text-right ${fine ? "text-red-600" : "text-slate-400"}`}>{fine ? inr(fine) : "—"}</td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900">{inr(r.amount + fine)}</td>
                      <td className="px-4 py-3">
                        {!paid && (
                          <div className="flex flex-col items-end gap-1.5">
                            <form action={markInstallmentPaidAction} className="flex items-center gap-1.5">
                              <input type="hidden" name="id" value={r.id} />
                              <select name="method" className="rounded-md border border-slate-300 text-xs px-1.5 py-1"><option value="cash">Cash</option><option value="bank">Bank</option><option value="upi">UPI</option><option value="cheque">Cheque</option></select>
                              {r.due.fine > 0 && <label className="text-xs text-slate-600 flex items-center gap-1"><input type="checkbox" name="waiveFine" value="1" />waive fine</label>}
                              <button className="rounded-md bg-green-600 hover:bg-green-700 text-white text-xs font-semibold px-2.5 py-1">Mark paid</button>
                            </form>
                            <details className="text-right">
                              <summary className="cursor-pointer text-xs font-semibold text-blue-600">Edit</summary>
                              <form action={editInstallmentAction} className="mt-2 flex flex-wrap items-end justify-end gap-1.5">
                                <input type="hidden" name="id" value={r.id} />
                                <input name="title" defaultValue={r.title} className="rounded-md border border-slate-300 text-xs px-2 py-1 w-36" aria-label="Title" />
                                <input name="amount" type="number" min={1} defaultValue={r.amount} className="rounded-md border border-slate-300 text-xs px-2 py-1 w-24" aria-label="Amount" />
                                <input name="dueDate" type="date" defaultValue={r.due_date} className="rounded-md border border-slate-300 text-xs px-2 py-1" aria-label="Due date" />
                                <button className="rounded-md bg-blue-600 text-white text-xs font-semibold px-2.5 py-1">Save</button>
                              </form>
                            </details>
                            <form action={deleteInstallmentAction}>
                              <input type="hidden" name="id" value={r.id} />
                              <ConfirmButton message="Delete this installment? The student will no longer owe it." className="text-xs text-red-600 hover:underline">Delete</ConfirmButton>
                            </form>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
