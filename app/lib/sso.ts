import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Single sign-on from the CLATians website admin (clatians.com/admin).
 *
 * The website signs a short-lived token with LMS_SSO_SECRET (set to the same
 * value on both apps). /api/sso verifies it and opens an admin session here,
 * so someone signed in to the website admin never sees the LMS login.
 *
 * Token: base64url(JSON { to, exp, n }) + "." + base64url(HMAC-SHA256)
 *   to  — LMS path to land on (same-origin only)
 *   exp — unix seconds; tokens live 60s
 *   n   — random nonce; each token works once
 */
export type SsoPayload = { to: string; exp: number; n: string };

export function ssoSecret(): string | null {
  const s = process.env.LMS_SSO_SECRET?.trim();
  return s && s.length >= 32 ? s : null;
}

const b64url = (b: Buffer) => b.toString("base64url");

/** Only paths inside this app — never another host. */
export function safePath(to: unknown): string {
  if (typeof to !== "string" || !to.startsWith("/") || to.startsWith("//") || to.includes("\\")) return "/admin";
  return to;
}

export function verifySsoToken(token: string, secret: string): SsoPayload | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", secret).update(body).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SsoPayload;
    if (typeof p.exp !== "number" || p.exp < Math.floor(Date.now() / 1000)) return null;
    if (typeof p.n !== "string" || p.n.length < 16) return null;
    return { to: safePath(p.to), exp: p.exp, n: p.n };
  } catch {
    return null;
  }
}

/** For tests / tooling — the website has its own copy of this signer. */
export function signSsoToken(payload: SsoPayload, secret: string): string {
  const body = b64url(Buffer.from(JSON.stringify(payload)));
  return `${body}.${b64url(createHmac("sha256", secret).update(body).digest())}`;
}
