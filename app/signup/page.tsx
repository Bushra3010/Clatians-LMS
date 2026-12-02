import { redirect } from "next/navigation";
import { auth, HOME_BY_ROLE } from "../lib/auth";
import SignupForm from "./SignupForm";
import { isStudentApp } from "../lib/student-app";
import { emailConfigured } from "../lib/email";

export const dynamic = "force-dynamic";

// Someone already signed in (e.g. arriving here with the back gesture) goes
// straight to their home instead of seeing a sign-in form — which otherwise
// looks like they were logged out.
export default async function Page() {
  const user = await auth();
  if (user) redirect(HOME_BY_ROLE[user.role] ?? "/");
  // Email codes are on once Resend is configured (always on in local development).
  const verifyEmail = emailConfigured() || process.env.NODE_ENV !== "production";
  return <SignupForm studentApp={await isStudentApp()} verifyEmail={verifyEmail} />;
}
