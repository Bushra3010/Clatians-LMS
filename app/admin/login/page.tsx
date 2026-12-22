import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/app/lib/auth";
import { emailConfigured } from "@/app/lib/email";
import { WEBSITE_ADMIN_LOGIN } from "@/app/lib/sso";
import { LoginPanel } from "@/app/login/AuthScreen";

export const dynamic = "force-dynamic";

/**
 * The admin's own login page. Only admin accounts get in here, and admins
 * can't use the student / parent / teacher login at /login.
 */
export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ sso?: string }> }) {
  const ssoFailed = (await searchParams).sso === "failed";
  const user = await auth();
  if (user?.role === "admin") redirect("/admin");
  const otp = emailConfigured() || process.env.NODE_ENV !== "production";

  return (
    <div style={{
      minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
      background: "radial-gradient(circle at 85% 0%, rgba(245,166,35,0.22), transparent 45%), linear-gradient(160deg,#0B1A3F 0%,#0F2257 60%,#12307A 100%)",
    }}>
      <div style={{ width: "100%", maxWidth: 400 }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginBottom: 18 }}>
          <span style={{ background: "white", borderRadius: 16, padding: "10px 22px", boxShadow: "0 10px 30px rgba(0,0,0,0.3)" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/clatians-logo.png" alt="CLATians" style={{ height: 50, width: "auto", display: "block" }} />
          </span>
          <span style={{ marginTop: 12, fontSize: 11.5, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--gold)" }}>Admin Panel</span>
        </div>

        <div style={{ background: "white", borderRadius: 22, padding: "24px 22px", boxShadow: "0 18px 50px rgba(0,0,0,0.35)" }}>
          <h1 style={{ margin: "0 0 4px", fontSize: 21, fontWeight: 800, color: "var(--ink)" }}>Admin login</h1>
          <p style={{ margin: "0 0 18px", fontSize: 13.5, color: "var(--ink-soft)" }}>
            {otp ? "Enter your admin email — we'll send you a 6-digit code." : "Log in with your admin email and password."}
          </p>
          {ssoFailed && (
            <p role="alert" style={{ margin: "0 0 14px", padding: "10px 12px", borderRadius: 12, background: "#FEF3F2", color: "#B42318", fontSize: 13, lineHeight: 1.5 }}>
              The login from the website didn&apos;t go through. Try it once more, or log in with your admin email.
            </p>
          )}
          <LoginPanel otp={otp} scope="admin" />
          <div style={{ display: "flex", alignItems: "center", gap: 14, margin: "18px 0" }}>
            <span style={{ flex: 1, height: 1, background: "#D9DEE7" }} />
            <span style={{ fontSize: 13, color: "#6B7487" }}>OR</span>
            <span style={{ flex: 1, height: 1, background: "#D9DEE7" }} />
          </div>
          <a href={WEBSITE_ADMIN_LOGIN} style={{ display: "block", textAlign: "center", padding: "13px 16px", borderRadius: 12, border: "1.5px solid var(--blue)", color: "var(--blue)", fontWeight: 700, fontSize: 15, textDecoration: "none" }}>
            Log in with the website admin password
          </a>
        </div>

        <p style={{ margin: "16px 0 0", textAlign: "center", fontSize: 13, color: "rgba(255,255,255,0.7)" }}>
          Not an admin? <Link href="/login" style={{ color: "white", fontWeight: 700, textDecoration: "none" }}>Go to the main login</Link>
        </p>
      </div>
    </div>
  );
}
