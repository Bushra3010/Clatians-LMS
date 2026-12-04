import "server-only";

/**
 * Transactional email through Resend (https://resend.com) — no SDK, just its
 * REST API. Needs RESEND_API_KEY; RESEND_FROM sets the sender, e.g.
 * "CLATians <noreply@clatians.com>" (the domain must be verified in Resend —
 * until it is, Resend's test sender only delivers to your own Resend email).
 *
 * Without a key in development the message is printed to the server log, so
 * signup can be tested locally. In production a missing key is an error.
 */
export type SendResult = { ok: true } | { ok: false; error: string };

export function emailConfigured(): boolean {
  return !!process.env.RESEND_API_KEY?.trim();
}

export async function sendEmail(msg: { to: string; subject: string; html: string; text: string }): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) {
    if (process.env.NODE_ENV !== "production") {
      console.log(`\n[email:dev] To: ${msg.to}\nSubject: ${msg.subject}\n${msg.text}\n`);
      return { ok: true };
    }
    return { ok: false, error: "Email isn't set up yet — please try again later." };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: process.env.RESEND_FROM?.trim() || "CLATians <onboarding@resend.dev>",
        to: [msg.to],
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) return { ok: true };
    const body = await res.text().catch(() => "");
    console.error("Resend error", res.status, body.slice(0, 300));
    return { ok: false, error: "We couldn't send the email. Check the address and try again." };
  } catch (e) {
    console.error("Resend request failed", e);
    return { ok: false, error: "We couldn't send the email right now. Please try again." };
  }
}

/** The signup / login code email: a big, copyable 6-digit code. */
export function otpEmail(name: string, code: string, purpose: "signup" | "login" = "signup"): { subject: string; html: string; text: string } {
  const first = name.split(" ")[0] || "there";
  const login = purpose === "login";
  const subject = login ? `${code} is your CLATians login code` : `${code} is your CLATians verification code`;
  const why = login ? "Use this code to log in to CLATians." : "Use this code to verify your email and finish creating your CLATians account.";
  const ignore = login ? "If you didn't try to log in, you can ignore this email." : "If you didn't try to sign up, you can ignore this email.";
  const text = `Hi ${first},\n\n${why}\n\nYour code is ${code}. It expires in 10 minutes.\n\n${ignore}\n\n— Team CLATians`;
  const html = `<!doctype html><html><body style="margin:0;background:#F4F6FB;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#0F1729">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:460px;background:#ffffff;border-radius:16px;border:1px solid #E6EAF2">
      <tr><td style="background:#0B1A3F;border-radius:16px 16px 0 0;padding:20px 24px;color:#ffffff;font-size:18px;font-weight:800">CLATians</td></tr>
      <tr><td style="padding:24px">
        <p style="margin:0 0 8px;font-size:15px">Hi ${escapeHtml(first)},</p>
        <p style="margin:0 0 18px;font-size:14px;color:#4B5875">${why}</p>
        <div style="text-align:center;font-size:32px;font-weight:800;letter-spacing:10px;background:#EEF3FF;color:#0B5CFF;border-radius:12px;padding:16px 0">${code}</div>
        <p style="margin:18px 0 0;font-size:12.5px;color:#7A869E">The code expires in 10 minutes. ${ignore}</p>
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
  return { subject, html, text };
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}
