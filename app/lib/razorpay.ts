import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Razorpay (https://razorpay.com/docs/api/) over its REST API — no SDK.
 * Needs RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET; RAZORPAY_WEBHOOK_SECRET is
 * optional and only used by /api/razorpay/webhook. Keys live in the
 * deployment's settings, never in code.
 */
const keyId = () => process.env.RAZORPAY_KEY_ID?.trim() ?? "";
const keySecret = () => process.env.RAZORPAY_KEY_SECRET?.trim() ?? "";

export function razorpayConfigured(): boolean {
  return !!keyId() && !!keySecret();
}
export function razorpayKeyId(): string {
  return keyId();
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    ...init,
    headers: {
      authorization: "Basic " + Buffer.from(`${keyId()}:${keySecret()}`).toString("base64"),
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(15_000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (body as { error?: { description?: string } }).error?.description ?? `Razorpay error ${res.status}`;
    throw new Error(msg);
  }
  return body as T;
}

export type RzpOrder = { id: string; amount: number; currency: string; status: string };
export type RzpPayment = { id: string; order_id: string; amount: number; status: string; method?: string };

/** An order for `rupees` (whole rupees); captured automatically on success. */
export function createOrder(rupees: number, receipt: string, notes: Record<string, string>): Promise<RzpOrder> {
  return api<RzpOrder>("/orders", {
    method: "POST",
    body: JSON.stringify({ amount: Math.round(rupees * 100), currency: "INR", receipt, notes, payment_capture: 1 }),
  });
}

export function fetchPayment(paymentId: string): Promise<RzpPayment> {
  return api<RzpPayment>(`/payments/${encodeURIComponent(paymentId)}`);
}

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Checkout's signature: HMAC-SHA256(order_id|payment_id, key secret). */
export function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string): boolean {
  if (!keySecret() || !orderId || !paymentId || !signature) return false;
  const expected = createHmac("sha256", keySecret()).update(`${orderId}|${paymentId}`).digest("hex");
  return safeEqual(expected, signature);
}

/** Webhook signature: HMAC-SHA256(raw body, webhook secret). */
export function verifyWebhookSignature(rawBody: string, signature: string): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  return safeEqual(expected, signature);
}
