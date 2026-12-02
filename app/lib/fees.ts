import "server-only";
import { db } from "./db";
import { notify } from "./notify";
import { sendEmail, emailConfigured } from "./email";

/**
 * Fee dues (installments the admin sets per student) and the late fine.
 * Fine = per-day amount × days past the due date, capped. Both amounts are
 * admin settings. Dates are calendar days in India time.
 */
export type FineRule = { perDay: number; cap: number };
export type Due = {
  id: string; userId: string; title: string; amount: number; dueDate: string;
  daysLate: number; fine: number; total: number; overdue: boolean; dueSoon: boolean; course: string | null;
};

const DEFAULT_RULE: FineRule = { perDay: 50, cap: 1000 };

export async function fineRule(): Promise<FineRule> {
  const rows = await db.prepare("SELECT key, value FROM app_settings WHERE key IN ('late_fine_per_day','late_fine_cap')").all() as { key: string; value: string }[];
  const get = (k: string, d: number) => { const v = Number(rows.find((r) => r.key === k)?.value); return Number.isFinite(v) && v >= 0 ? v : d; };
  return { perDay: get("late_fine_per_day", DEFAULT_RULE.perDay), cap: get("late_fine_cap", DEFAULT_RULE.cap) };
}

/** Today's date in India, YYYY-MM-DD. */
export function todayIST(now = Date.now()): string {
  return new Date(now + 5.5 * 3600_000).toISOString().slice(0, 10);
}
const dayNum = (ymd: string) => Math.floor(Date.parse(`${ymd}T00:00:00Z`) / 86_400_000);

export function computeDue(row: { id: string; user_id: string; title: string; amount: number; due_date: string; course?: string | null }, rule: FineRule, today = todayIST()): Due {
  const late = Math.max(0, dayNum(today) - dayNum(row.due_date));
  const fine = late > 0 ? Math.min(rule.perDay * late, rule.cap) : 0;
  const until = dayNum(row.due_date) - dayNum(today);
  return {
    id: row.id, userId: row.user_id, title: row.title, amount: row.amount, dueDate: row.due_date,
    daysLate: late, fine, total: row.amount + fine, overdue: late > 0, dueSoon: until >= 0 && until <= 3, course: row.course ?? null,
  };
}

/** A student's unpaid dues, soonest first, with today's fine. */
export async function pendingDues(userId: string): Promise<Due[]> {
  const rule = await fineRule();
  const rows = await db.prepare(
    `SELECT f.id, f.user_id, f.title, f.amount, f.due_date, c.name AS course
     FROM fee_installments f LEFT JOIN courses c ON c.id = f.course_id
     WHERE f.user_id = ? AND f.status = 'pending' ORDER BY f.due_date`
  ).all(userId) as { id: string; user_id: string; title: string; amount: number; due_date: string; course: string | null }[];
  const today = todayIST();
  return rows.map((r) => computeDue(r, rule, today));
}

/**
 * Fee reminders, sent at most once a day per installment: 3 days before, on
 * the day, and every day it stays overdue (with the fine so far). They go to
 * the student and every linked parent — in the app, and by email once
 * email is set up. Runs when the student or a parent opens the app.
 */
export async function sendFeeReminders(userId: string): Promise<void> {
  const dues = await pendingDues(userId);
  const today = todayIST();
  const need = dues.filter((d) => d.overdue || d.dueSoon);
  if (!need.length) return;

  const student = await db.prepare("SELECT name, email FROM users WHERE id = ?").get(userId) as { name: string; email: string } | undefined;
  if (!student) return;
  const parents = await db.prepare(
    "SELECT u.id, u.email FROM guardian_links g JOIN users u ON u.id = g.guardian_id WHERE g.student_id = ?"
  ).all(userId) as { id: string; email: string }[];

  for (const d of need) {
    const claim = await db.prepare("UPDATE fee_installments SET last_reminded = ? WHERE id = ? AND last_reminded <> ?").run(today, d.id, today);
    if (claim.changes !== 1) continue; // already reminded today
    const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
    const title = d.overdue ? `Fee overdue: ${d.title}` : d.daysLate === 0 && d.dueDate === today ? `Fee due today: ${d.title}` : `Fee due soon: ${d.title}`;
    const body = d.overdue
      ? `${inr(d.amount)} was due on ${d.dueDate}. Late fine so far: ${inr(d.fine)} — pay ${inr(d.total)} now to stop it growing.`
      : `${inr(d.amount)} is due on ${d.dueDate}. Pay on time to avoid a late fine.`;
    await notify(userId, "payment", title, body);
    for (const p of parents) await notify(p.id, "payment", `${student.name}: ${title}`, body);

    if (emailConfigured()) {
      const html = `<p>${body}</p><p>Open the CLATians app to pay.</p>`;
      await sendEmail({ to: student.email, subject: title, text: body, html });
      for (const p of parents) await sendEmail({ to: p.email, subject: `${student.name}: ${title}`, text: body, html });
    }
  }
}
