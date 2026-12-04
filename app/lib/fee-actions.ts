"use server";

import { revalidatePath } from "next/cache";
import { db, newId } from "./db";
import { requireAdmin } from "./auth";
import { notify } from "./notify";
import { logAudit } from "./audit";
import { fineRule, computeDue, todayIST } from "./fees";

const back = () => { revalidatePath("/admin/fees"); revalidatePath("/admin/payments"); revalidatePath("/"); revalidatePath("/parent"); };

/** Late fine rule: ₹ per day after the due date, and the most it can reach. */
export async function saveFineRuleAction(formData: FormData) {
  const admin = await requireAdmin();
  const perDay = Math.max(0, Math.floor(Number(formData.get("perDay") ?? 0)));
  const cap = Math.max(0, Math.floor(Number(formData.get("cap") ?? 0)));
  for (const [k, v] of [["late_fine_per_day", perDay], ["late_fine_cap", cap]] as const) {
    await db.prepare("INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value").run(k, String(v));
  }
  await logAudit(admin, "Updated late fine", `₹${perDay}/day, cap ₹${cap}`);
  back();
}

/** Add one or more installments for a student (count > 1 repeats monthly). */
export async function addInstallmentsAction(formData: FormData) {
  const admin = await requireAdmin();
  const userId = String(formData.get("userId") ?? "");
  const courseId = String(formData.get("courseId") ?? "") || null;
  const title = String(formData.get("title") ?? "").trim() || "Fee installment";
  const amount = Math.floor(Number(formData.get("amount") ?? 0));
  const first = String(formData.get("dueDate") ?? "");
  const count = Math.min(24, Math.max(1, Math.floor(Number(formData.get("count") ?? 1))));
  if (!userId || !(amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(first)) return;

  const student = await db.prepare("SELECT name FROM users WHERE id = ? AND role = 'student'").get(userId) as { name: string } | undefined;
  if (!student) return;

  const [y, m, d] = first.split("-").map(Number);
  for (let i = 0; i < count; i++) {
    // Same day each month (clamped to the month's last day).
    const last = new Date(Date.UTC(y, m - 1 + i + 1, 0)).getUTCDate();
    const due = new Date(Date.UTC(y, m - 1 + i, Math.min(d, last))).toISOString().slice(0, 10);
    await db.prepare(
      "INSERT INTO fee_installments (id, user_id, course_id, title, amount, due_date, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).run(newId(), userId, courseId, count > 1 ? `${title} ${i + 1}/${count}` : title, amount, due, admin.id);
  }
  await notify(userId, "payment", "New fee schedule", `${count} fee ${count > 1 ? "installments" : "installment"} of ₹${amount.toLocaleString("en-IN")} added — first due ${first}. See Profile → Payments.`);
  await logAudit(admin, "Added fee installments", `${student.name}: ${count} × ₹${amount} from ${first}`);
  back();
}

/** Record an installment paid at the office (cash / bank transfer), fine included. */
export async function markInstallmentPaidAction(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const method = ["cash", "bank", "upi", "cheque"].includes(String(formData.get("method"))) ? String(formData.get("method")) : "cash";
  const waive = formData.get("waiveFine") === "1";
  const row = await db.prepare("SELECT id, user_id, title, amount, due_date, course_id FROM fee_installments WHERE id = ? AND status = 'pending'").get(id) as
    { id: string; user_id: string; title: string; amount: number; due_date: string; course_id: string | null } | undefined;
  if (!row) return;
  const due = computeDue(row, await fineRule());
  const fine = waive ? 0 : due.fine;
  const invoiceNo = "CLT-" + Date.now().toString().slice(-8);
  const claimed = await db.prepare(
    "UPDATE fee_installments SET status = 'paid', fine_paid = ?, paid_at = ?, invoice_no = ? WHERE id = ? AND status = 'pending'"
  ).run(fine, todayIST(), invoiceNo, id);
  if (claimed.changes !== 1) return;
  await db.prepare(
    "INSERT INTO payments (id, user_id, course_id, amount, status, method, invoice_no) VALUES (?, ?, ?, ?, 'paid', ?, ?)"
  ).run(newId(), row.user_id, row.course_id, row.amount + fine, method, invoiceNo);
  await notify(row.user_id, "payment", "Fee received", `${row.title}: ₹${(row.amount + fine).toLocaleString("en-IN")}${fine ? ` (incl. ₹${fine} late fine)` : ""} · Invoice ${invoiceNo}.`);
  await logAudit(admin, "Marked installment paid", `${row.title} · ₹${row.amount + fine} (${method})${waive && due.fine ? " · fine waived" : ""}`);
  back();
}

export async function deleteInstallmentAction(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const row = await db.prepare("SELECT title FROM fee_installments WHERE id = ? AND status = 'pending'").get(id) as { title: string } | undefined;
  if (!row) return;
  await db.prepare("DELETE FROM fee_installments WHERE id = ? AND status = 'pending'").run(id);
  await logAudit(admin, "Deleted installment", row.title);
  back();
}

/** Change a pending installment's title, amount or due date. */
export async function editInstallmentAction(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const title = String(formData.get("title") ?? "").trim() || "Fee installment";
  const amount = Math.floor(Number(formData.get("amount") ?? 0));
  const dueDate = String(formData.get("dueDate") ?? "");
  if (!id || !(amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return;
  const r = await db.prepare(
    "UPDATE fee_installments SET title = ?, amount = ?, due_date = ?, last_reminded = '' WHERE id = ? AND status = 'pending'"
  ).run(title, amount, dueDate, id);
  if (r.changes) await logAudit(admin, "Edited installment", `${title} · ₹${amount} · due ${dueDate}`);
  back();
}
