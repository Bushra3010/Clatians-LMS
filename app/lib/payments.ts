import "server-only";
import { revalidatePath } from "next/cache";
import { db, newId } from "./db";
import { notify } from "./notify";

/**
 * What a student pays for a course or a batch, and what happens once the
 * money is confirmed. Shared by the checkout actions and the Razorpay webhook,
 * so a batch unlocks the same way whichever confirms the payment first.
 */

export type Kind = "course" | "batch";

export type Quote = {
  kind: Kind;
  targetId: string;
  courseId: string;
  label: string;
  /** Fee + 18% GST, before referral credit. */
  gross: number;
  /** Referral credit applied. */
  discount: number;
  /** What is charged. */
  amount: number;
};

/** Price a course or batch for this student, or explain why they can't buy it. */
export async function quoteFor(userId: string, kind: Kind, targetId: string): Promise<Quote | { error: string }> {
  let courseId: string, label: string, fee: number;
  if (kind === "course") {
    const c = await db.prepare("SELECT id, name, price FROM courses WHERE id = ? AND status = 'active'").get(targetId) as { id: string; name: string; price: number } | undefined;
    if (!c) return { error: "This batch is not available." };
    if (await db.prepare("SELECT 1 FROM enrollments WHERE user_id = ? AND course_id = ?").get(userId, c.id)) return { error: "You are already enrolled in this batch." };
    courseId = c.id; label = c.name; fee = c.price;
  } else {
    const b = await db.prepare("SELECT id, name, course_id, fee, seats, filled FROM batches WHERE id = ?").get(targetId) as
      { id: string; name: string; course_id: string | null; fee: number; seats: number; filled: number } | undefined;
    if (!b) return { error: "This batch is not available." };
    if (!b.course_id) return { error: "This batch isn't linked to a course yet." };
    if (b.seats > 0 && b.filled >= b.seats) return { error: "This batch is full." };
    if (await db.prepare("SELECT 1 FROM batch_enrollments WHERE user_id = ? AND batch_id = ?").get(userId, b.id)) return { error: "You are already enrolled in this batch." };
    courseId = b.course_id; label = b.name; fee = b.fee;
  }
  if (fee <= 0) return { kind, targetId, courseId, label, gross: 0, discount: 0, amount: 0 };
  const gross = fee + Math.round(fee * 0.18); // matches the checkout GST line
  const row = await db.prepare("SELECT referral_credit FROM users WHERE id = ?").get(userId) as { referral_credit: number } | undefined;
  const discount = Math.min(row?.referral_credit ?? 0, gross);
  return { kind, targetId, courseId, label, gross, discount, amount: gross - discount };
}

export const newInvoiceNo = () => "CLT-" + Date.now().toString().slice(-8);

/**
 * Unlock the purchase: invoice, enrolment, seat, notification. Call only once
 * the payment is confirmed (or for a free batch).
 */
export async function fulfil(userId: string, q: Quote, opts: { method: string; invoiceNo: string; orderId?: string; paymentId?: string }): Promise<void> {
  if (q.amount > 0 || q.discount > 0) {
    if (q.discount > 0) {
      await db.prepare("UPDATE users SET referral_credit = GREATEST(referral_credit - ?, 0) WHERE id = ?").run(q.discount, userId);
    }
    await db.prepare(
      `INSERT INTO payments (id, user_id, course_id, amount, status, method, invoice_no, gateway_order_id, gateway_payment_id)
       VALUES (?, ?, ?, ?, 'paid', ?, ?, ?, ?)`
    ).run(newId(), userId, q.courseId, q.amount, opts.method, opts.invoiceNo, opts.orderId ?? "", opts.paymentId ?? "");
  }
  if (q.kind === "batch") {
    await db.prepare(
      `INSERT INTO batch_enrollments (id, batch_id, user_id, amount, status) VALUES (?, ?, ?, ?, 'active')`
    ).run(newId(), q.targetId, userId, q.amount);
    await db.prepare("UPDATE batches SET filled = filled + 1 WHERE id = ?").run(q.targetId);
  }
  await db.prepare("INSERT INTO enrollments (user_id, course_id) VALUES (?, ?) ON CONFLICT DO NOTHING").run(userId, q.courseId);
  // A just-bought course becomes the one heading the student's home screen.
  await db.prepare("UPDATE users SET selected_course_id = ? WHERE id = ?").run(q.courseId, userId);

  await notify(
    userId,
    "payment",
    q.amount > 0 ? "Payment successful" : "Enrolled",
    q.amount > 0
      ? `Invoice ${opts.invoiceNo} · ₹${q.amount.toLocaleString("en-IN")} for ${q.label}${q.discount > 0 ? ` (₹${q.discount.toLocaleString("en-IN")} referral credit applied)` : ""}. Your batch is now unlocked.`
      : `${q.label} is now unlocked.`
  );
  revalidatePath("/");
}

type OrderRow = { order_id: string; user_id: string; kind: Kind | "installment"; target_id: string; course_id: string; amount: number; discount: number; fine: number; method: string; status: string; invoice_no: string };

/** Mark a fee installment paid (fine included) and tell the student and parents. */
export async function payInstallment(installmentId: string, total: number, fine: number, opts: { method: string; invoiceNo: string; orderId?: string; paymentId?: string }): Promise<boolean> {
  const inst = await db.prepare("SELECT id, user_id, title, course_id FROM fee_installments WHERE id = ?").get(installmentId) as { id: string; user_id: string; title: string; course_id: string | null } | undefined;
  if (!inst) return false;
  const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
  const claimed = await db.prepare(
    "UPDATE fee_installments SET status = 'paid', fine_paid = ?, paid_at = ?, invoice_no = ? WHERE id = ? AND status = 'pending'"
  ).run(fine, today, opts.invoiceNo, installmentId);
  if (claimed.changes !== 1) return false;
  await db.prepare(
    `INSERT INTO payments (id, user_id, course_id, amount, status, method, invoice_no, gateway_order_id, gateway_payment_id)
     VALUES (?, ?, ?, ?, 'paid', ?, ?, ?, ?)`
  ).run(newId(), inst.user_id, inst.course_id, total, opts.method, opts.invoiceNo, opts.orderId ?? "", opts.paymentId ?? "");
  const body = `${inst.title}: ₹${total.toLocaleString("en-IN")}${fine ? ` (incl. ₹${fine.toLocaleString("en-IN")} late fine)` : ""} · Invoice ${opts.invoiceNo}.`;
  await notify(inst.user_id, "payment", "Fee paid", body);
  const parents = await db.prepare("SELECT guardian_id FROM guardian_links WHERE student_id = ?").all(inst.user_id) as { guardian_id: string }[];
  for (const p of parents) await notify(p.guardian_id, "payment", "Fee paid", body);
  revalidatePath("/");
  revalidatePath("/parent");
  return true;
}

/**
 * Mark a Razorpay order paid and unlock it — exactly once, however many times
 * it is called (checkout callback and webhook can both arrive).
 */
export async function completeOrder(orderId: string, paymentId: string): Promise<{ ok: true; invoiceNo: string; amount: number } | { ok: false; error: string }> {
  const invoiceNo = newInvoiceNo();
  const claimed = await db.prepare(
    "UPDATE payment_orders SET status = 'paid', payment_id = ?, invoice_no = ? WHERE order_id = ? AND status = 'created'"
  ).run(paymentId, invoiceNo, orderId);
  const row = await db.prepare("SELECT * FROM payment_orders WHERE order_id = ?").get(orderId) as OrderRow | undefined;
  if (!row) return { ok: false, error: "Order not found." };
  if (claimed.changes !== 1) {
    // Already completed by the other path — report it as done.
    return row.status === "paid" ? { ok: true, invoiceNo: row.invoice_no, amount: row.amount } : { ok: false, error: "This order can't be completed." };
  }
  if (row.kind === "installment") {
    await payInstallment(row.target_id, row.amount, row.fine, { method: row.method, invoiceNo, orderId, paymentId });
    return { ok: true, invoiceNo, amount: row.amount };
  }
  const label = row.kind === "batch"
    ? ((await db.prepare("SELECT name FROM batches WHERE id = ?").get(row.target_id) as { name: string } | undefined)?.name ?? "your batch")
    : ((await db.prepare("SELECT name FROM courses WHERE id = ?").get(row.target_id) as { name: string } | undefined)?.name ?? "your course");
  await fulfil(row.user_id, {
    kind: row.kind as Kind, targetId: row.target_id, courseId: row.course_id, label,
    gross: row.amount + row.discount, discount: row.discount, amount: row.amount,
  }, { method: row.method, invoiceNo, orderId, paymentId });
  return { ok: true, invoiceNo, amount: row.amount };
}
