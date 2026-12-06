"use server";

import { db } from "./db";
import { requireRole } from "./auth";
import { quoteFor, fulfil, newInvoiceNo, completeOrder, payInstallment, type Kind } from "./payments";
import { fineRule, computeDue } from "./fees";
import { isStudentApp } from "./student-app";
import { razorpayConfigured, razorpayKeyId, createOrder, fetchPayment, verifyCheckoutSignature } from "./razorpay";

/**
 * Buying a course or batch with Razorpay:
 *   1. startCheckoutAction  — prices it and creates a Razorpay order
 *   2. the browser opens Razorpay Checkout; the student pays
 *   3. verifyCheckoutAction — checks Razorpay's signature and the payment,
 *      then unlocks the batch. Nothing unlocks without a verified payment.
 * Free batches unlock at step 1. The webhook (/api/razorpay/webhook) completes
 * an order if the student closes the page before step 3.
 */

export type CheckoutStart =
  | { ok: true; done: true; invoiceNo: string; amount: number }
  | { ok: true; done: false; order: { id: string; amount: number; currency: string; keyId: string; description: string; name: string; email: string } }
  | { ok: false; error: string };

const METHODS = new Set(["upi", "card", "netbanking", "wallet"]);

export async function startCheckoutAction(kind: Kind, targetId: string, method = "upi"): Promise<CheckoutStart> {
  const user = await requireRole(["student"]);
  if (kind !== "course" && kind !== "batch") return { ok: false, error: "Unknown purchase." };
  const q = await quoteFor(user.id, kind, String(targetId ?? ""));
  if ("error" in q) return { ok: false, error: q.error };
  const pay = METHODS.has(method) ? method : "upi";

  // Free (or fully covered by referral credit): unlock straight away.
  if (q.amount > 0 && await isStudentApp()) return { ok: false, error: "Enrolment isn't available in the app." };
  if (q.amount === 0) {
    const invoiceNo = newInvoiceNo();
    await fulfil(user.id, q, { method: q.discount > 0 ? "referral" : "free", invoiceNo });
    return { ok: true, done: true, invoiceNo, amount: 0 };
  }

  if (!razorpayConfigured()) {
    // Local development without keys: a clearly-labelled test purchase.
    if (process.env.NODE_ENV !== "production") {
      const invoiceNo = newInvoiceNo();
      await fulfil(user.id, q, { method: "test", invoiceNo });
      return { ok: true, done: true, invoiceNo, amount: q.amount };
    }
    return { ok: false, error: "Online payment isn't available right now. Please contact CLATians to enrol." };
  }

  try {
    const order = await createOrder(q.amount, newInvoiceNo(), { user_id: user.id, kind, target_id: q.targetId });
    await db.prepare(
      `INSERT INTO payment_orders (order_id, user_id, kind, target_id, course_id, amount, discount, method)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(order.id, user.id, kind, q.targetId, q.courseId, q.amount, q.discount, pay);
    return {
      ok: true, done: false,
      order: { id: order.id, amount: order.amount, currency: order.currency, keyId: razorpayKeyId(), description: q.label, name: user.name, email: user.email },
    };
  } catch (e) {
    console.error("Razorpay order failed", e);
    return { ok: false, error: "Couldn't start the payment. Please try again." };
  }
}

export type CheckoutResult = { ok: boolean; invoiceNo?: string; amount?: number; error?: string };

export async function verifyCheckoutAction(input: { orderId: string; paymentId: string; signature: string }): Promise<CheckoutResult> {
  const user = await requireRole(["student", "parent"]);
  const orderId = String(input?.orderId ?? ""), paymentId = String(input?.paymentId ?? ""), signature = String(input?.signature ?? "");

  const row = await db.prepare("SELECT user_id, amount, status, invoice_no FROM payment_orders WHERE order_id = ?").get(orderId) as
    { user_id: string; amount: number; status: string; invoice_no: string } | undefined;
  if (!row || row.user_id !== user.id) return { ok: false, error: "We couldn't find this payment." };
  if (row.status === "paid") return { ok: true, invoiceNo: row.invoice_no, amount: row.amount };

  if (!verifyCheckoutSignature(orderId, paymentId, signature)) {
    return { ok: false, error: "We couldn't verify this payment. If money was deducted, contact us with your payment ID." };
  }
  // Belt and braces: ask Razorpay what actually happened to this payment.
  try {
    const p = await fetchPayment(paymentId);
    if (p.order_id !== orderId || p.amount !== row.amount * 100 || !["captured", "authorized"].includes(p.status)) {
      return { ok: false, error: "This payment isn't complete yet. If money was deducted, it will reflect shortly." };
    }
  } catch (e) {
    console.error("Razorpay payment lookup failed", e);
    return { ok: false, error: "We couldn't confirm the payment right now. If money was deducted, your batch unlocks shortly." };
  }
  return completeOrder(orderId, paymentId);
}

/**
 * Pay a fee installment (plus today's late fine). The student or any parent
 * linked to them can pay. Same Razorpay flow: order here, verify afterwards.
 */
export async function startInstallmentCheckoutAction(installmentId: string): Promise<CheckoutStart> {
  const user = await requireRole(["student", "parent"]);
  if (await isStudentApp()) return { ok: false, error: "Fee payment isn't available in the app." };
  const inst = await db.prepare("SELECT id, user_id, title, amount, due_date, course_id, status FROM fee_installments WHERE id = ?").get(String(installmentId ?? "")) as
    { id: string; user_id: string; title: string; amount: number; due_date: string; course_id: string | null; status: string } | undefined;
  if (!inst || inst.status !== "pending") return { ok: false, error: "This fee is already paid or no longer due." };
  const mine = user.role === "student"
    ? inst.user_id === user.id
    : !!(await db.prepare("SELECT 1 FROM guardian_links WHERE guardian_id = ? AND student_id = ?").get(user.id, inst.user_id));
  if (!mine) return { ok: false, error: "You can't pay this fee." };

  const due = computeDue(inst, await fineRule());
  if (!razorpayConfigured()) {
    if (process.env.NODE_ENV !== "production") {
      const invoiceNo = newInvoiceNo();
      await payInstallment(inst.id, due.total, due.fine, { method: "test", invoiceNo });
      return { ok: true, done: true, invoiceNo, amount: due.total };
    }
    return { ok: false, error: "Online payment isn't available right now. Please pay at the CLATians office." };
  }
  try {
    const order = await createOrder(due.total, newInvoiceNo(), { user_id: inst.user_id, kind: "installment", target_id: inst.id });
    await db.prepare(
      `INSERT INTO payment_orders (order_id, user_id, kind, target_id, course_id, amount, discount, fine, method)
       VALUES (?, ?, 'installment', ?, ?, ?, 0, ?, 'upi')`
    ).run(order.id, user.id, inst.id, inst.course_id ?? "", due.total, due.fine);
    return {
      ok: true, done: false,
      order: { id: order.id, amount: order.amount, currency: order.currency, keyId: razorpayKeyId(), description: inst.title + (due.fine ? ` + ₹${due.fine} late fine` : ""), name: user.name, email: user.email },
    };
  } catch (e) {
    console.error("Razorpay order failed", e);
    return { ok: false, error: "Couldn't start the payment. Please try again." };
  }
}
