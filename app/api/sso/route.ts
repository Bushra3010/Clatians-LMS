import { NextResponse, type NextRequest } from "next/server";
import { redirect } from "next/navigation";
import { db } from "@/app/lib/db";
import { createSession, type User } from "@/app/lib/auth";
import { logAudit } from "@/app/lib/audit";
import { ssoSecret, verifySsoToken, verifyViaWebsite } from "@/app/lib/sso";

export const dynamic = "force-dynamic";

/**
 * GET /api/sso?token=… — sign-in handed over from the website admin.
 * See app/lib/sso.ts for the token format.
 */
export async function GET(req: NextRequest) {
  const fail = () => NextResponse.redirect(new URL("/admin/login?sso=failed", req.url));
  const token = req.nextUrl.searchParams.get("token") ?? "";
  if (!token || token.length > 2000) return fail();

  const secret = ssoSecret();
  const payload = secret ? verifySsoToken(token, secret) : await verifyViaWebsite(token);
  if (!payload) return fail();

  // One use per token: claim the nonce; a replay hits the primary key.
  const claimed = await db.prepare("INSERT INTO meta (key) VALUES (?) ON CONFLICT (key) DO NOTHING").run(`sso:${payload.n}`);
  if (!claimed.changes) return fail();

  // Sign in as the configured admin, else the earliest active admin account.
  const email = process.env.LMS_SSO_ADMIN_EMAIL?.trim().toLowerCase();
  const admin = (email
    ? await db.prepare("SELECT id, name, email, role, status, created_at FROM users WHERE email = ? AND role = 'admin' AND status = 'active'").get(email)
    : await db.prepare("SELECT id, name, email, role, status, created_at FROM users WHERE role = 'admin' AND status = 'active' ORDER BY created_at LIMIT 1").get()
  ) as User | undefined;
  if (!admin) return fail();

  await createSession(admin.id);
  await logAudit(admin, "sso.login", "Signed in from the CLATians website admin");
  redirect(payload.to);
}
