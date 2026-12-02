"use client";

/**
 * Opens Razorpay Checkout (https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/)
 * for an order made on the server, and resolves with what Razorpay returns —
 * which the server then verifies before unlocking anything.
 */
export type CheckoutOrder = { id: string; amount: number; currency: string; keyId: string; description: string; name: string; email: string };
export type CheckoutOutcome =
  | { status: "paid"; orderId: string; paymentId: string; signature: string }
  | { status: "dismissed" }
  | { status: "failed"; error: string };

type RazorpayCtor = new (options: Record<string, unknown>) => { open: () => void; on: (event: string, cb: (r: { error?: { description?: string } }) => void) => void };
declare global { interface Window { Razorpay?: RazorpayCtor } }

const SRC = "https://checkout.razorpay.com/v1/checkout.js";
let loading: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = SRC;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { loading = null; reject(new Error("Couldn't load the payment window. Check your connection.")); };
      document.body.appendChild(s);
    });
  }
  return loading;
}

export async function openRazorpayCheckout(order: CheckoutOrder, method?: string): Promise<CheckoutOutcome> {
  try {
    await loadScript();
  } catch (e) {
    return { status: "failed", error: (e as Error).message };
  }
  const Razorpay = window.Razorpay;
  if (!Razorpay) return { status: "failed", error: "Couldn't load the payment window." };

  return new Promise<CheckoutOutcome>((resolve) => {
    let settled = false;
    const done = (o: CheckoutOutcome) => { if (!settled) { settled = true; resolve(o); } };
    const rzp = new Razorpay({
      key: order.keyId,
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      name: "CLATians",
      description: order.description,
      prefill: { name: order.name, email: order.email, ...(method ? { method } : {}) },
      theme: { color: "#0B5CFF" },
      handler: (r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) =>
        done({ status: "paid", orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature }),
      modal: { ondismiss: () => done({ status: "dismissed" }) },
    });
    rzp.on("payment.failed", (r) => done({ status: "failed", error: r.error?.description ?? "Payment failed. Please try again." }));
    rzp.open();
  });
}
