import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Single sign-on from the CLATians website admin (clatians.com/admin).
 *
 * The website signs a short-lived token. /api/sso checks it and opens an admin
 * session here, so someone signed in to the website admin never sees the LMS
 * login. With LMS_SSO_SECRET set (same value on both apps) the signature is
 * checked locally; without it the LMS asks the website to check its own token
 * (POST {WEBSITE_URL}/api/lms-sso/verify) — no shared secret to configure.
 *
 * Token: base64url(JSON { to, exp, n }) + "." + base64url(HMAC-SHA256)
 *   to  — LMS path to land on (same-origin only)
 *   exp — unix seconds; tokens live 60s
 *   n   — random nonce; each token works once
 */
export type SsoPayload = { to: string; exp: number; n: string };

const WEBSITE = "https://clatians.com";

/** Website-admin login that lands in this admin panel. */
export const WEBSITE_ADMIN_LOGIN = `${WEBSITE}/api/admin/lms-sso?to=/admin`;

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

/** No shared secret: let the website confirm the token it issued. */
export async function verifyViaWebsite(token: string): Promise<SsoPayload | null> {
  // Ask the configured website first, then the main address: a wrong or moved
  // WEBSITE_URL must not lock admins out.
  const bases = new Set([process.env.WEBSITE_URL?.trim() || WEBSITE, WEBSITE].map((b) => b.replace(/\/+$/, "")));
  for (const base of bases) {
    const payload = await askWebsite(base, token);
    if (payload) return payload;
  }
  return null;
}

async function askWebsite(base: string, token: string): Promise<SsoPayload | null> {
  try {
    const res = await fetch(`${base}/api/lms-sso/verify`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ token }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      console.error("SSO: website did not accept the token", new URL(base).host, res.status);
      return null;
    }
    const p = (await res.json()) as Partial<SsoPayload> & { ok?: boolean };
    if (!p.ok || typeof p.exp !== "number" || p.exp < Math.floor(Date.now() / 1000)) return null;
    if (typeof p.n !== "string" || p.n.length < 16) return null;
    return { to: safePath(p.to), exp: p.exp, n: p.n };
  } catch (e) {
    console.error("SSO: website could not be asked", base, e instanceof Error ? e.message : e);
    return null;
  }
}

/** For tests / tooling — the website has its own copy of this signer. */
export function signSsoToken(payload: SsoPayload, secret: string): string {
  const body = b64url(Buffer.from(JSON.stringify(payload)));
  return `${body}.${b64url(createHmac("sha256", secret).update(body).digest())}`;
}
