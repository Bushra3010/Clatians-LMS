import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/app/lib/auth";
import { emailConfigured } from "@/app/lib/email";
import { LoginPanel } from "@/app/login/AuthScreen";

export const dynamic = "force-dynamic";

/**
 * The admin's own login page. Only admin accounts get in here, and admins
 * can't use the student / parent / teacher login at /login.
 */
export default async function AdminLoginPage() {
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
          <LoginPanel otp={otp} scope="admin" />
        </div>

        <p style={{ margin: "16px 0 0", textAlign: "center", fontSize: 13, color: "rgba(255,255,255,0.7)" }}>
          Not an admin? <Link href="/login" style={{ color: "white", fontWeight: 700, textDecoration: "none" }}>Go to the main login</Link>
        </p>
      </div>
    </div>
  );
}
