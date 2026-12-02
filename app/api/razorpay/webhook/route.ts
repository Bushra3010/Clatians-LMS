import { NextResponse } from "next/server";
import { db } from "@/app/lib/db";
import { verifyWebhookSignature } from "@/app/lib/razorpay";
import { completeOrder } from "@/app/lib/payments";

/**
 * Razorpay webhook — set it up in the Razorpay dashboard pointing at
 * https://<site>/api/razorpay/webhook, with events payment.captured and
 * order.paid, and the same secret as RAZORPAY_WEBHOOK_SECRET.
 *
 * It completes an order whose student closed the page before the checkout
 * callback reached us. Completing is idempotent, so it doesn't matter which
 * arrives first.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyWebhookSignature(raw, request.headers.get("x-razorpay-signature") ?? "")) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  let event: { event?: string; payload?: { payment?: { entity?: { id?: string; order_id?: string; amount?: number; status?: string } } } };
  try { event = JSON.parse(raw); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }

  if (event.event !== "payment.captured" && event.event !== "order.paid") return NextResponse.json({ ok: true, ignored: event.event });
  const p = event.payload?.payment?.entity;
  if (!p?.id || !p.order_id || p.status !== "captured") return NextResponse.json({ ok: true, ignored: "not captured" });

  const row = await db.prepare("SELECT amount FROM payment_orders WHERE order_id = ?").get(p.order_id) as { amount: number } | undefined;
  if (!row) return NextResponse.json({ ok: true, ignored: "unknown order" });
  if (p.amount !== row.amount * 100) {
    console.error("Razorpay webhook: amount mismatch for", p.order_id);
    return NextResponse.json({ ok: false, error: "amount mismatch" }, { status: 400 });
  }
  const r = await completeOrder(p.order_id, p.id);
  return NextResponse.json({ ok: r.ok });
}
