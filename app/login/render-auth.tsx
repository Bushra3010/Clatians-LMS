import { redirect } from "next/navigation";
import { auth, HOME_BY_ROLE } from "../lib/auth";
import AuthScreen from "./AuthScreen";
import { isStudentApp } from "../lib/student-app";
import { emailConfigured } from "../lib/email";

/** Shared by /login and /signup: one screen, Login and Register tabs. */
export async function renderAuth(tab: "login" | "register") {
  // Someone already signed in (e.g. arriving here with the back gesture) goes
  // straight to their home instead of seeing a sign-in form.
  const user = await auth();
  if (user) redirect(HOME_BY_ROLE[user.role] ?? "/");
  // Email codes are on once Resend is configured (always on in local development).
  const verifyEmail = emailConfigured() || process.env.NODE_ENV !== "production";
  return <AuthScreen initialTab={tab} studentApp={await isStudentApp()} verifyEmail={verifyEmail} />;
}

