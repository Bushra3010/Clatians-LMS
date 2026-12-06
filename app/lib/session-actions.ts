"use server";

import { redirect, RedirectType } from "next/navigation";
import {
  createSession,
  destroySession,
  findUserByEmail,
  verifyPassword,
  hashPassword,
  auth,
  HOME_BY_ROLE,
} from "./auth";
import { db, newId } from "./db";
import { notify, notifyMany } from "./notify";
import { sendEmail, otpEmail, emailConfigured } from "./email";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { isStudentApp } from "./student-app";

export type LoginState = { error?: string };

/**
 * Admins have their own login page (/admin/login); everyone else uses /login.
 * Each page only lets its own people in.
 */
export type LoginScope = "admin" | "main";
const scopeOf = (fd: FormData): LoginScope => (fd.get("scope") === "admin" ? "admin" : "main");
function wrongDoor(role: string, scope: LoginScope): string | null {
  if (scope === "admin" && role !== "admin") return "This login is for admins only. Students, parents and teachers, please use the main login.";
  if (scope === "main" && role === "admin") return "Admins log in on the admin login page.";
  return null;
}

/**
 * Common login for every role. Authenticates against the shared users table,
 * then routes the user to the area for their role.
 */
export async function loginAction(
  _prev: LoginState,
  formData: FormData
): Promise<LoginState> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");

  const user = await findUserByEmail(email);
  if (!user || !verifyPassword(password, user.password)) {
    return { error: "Invalid email or password." };
  }
  if (user.status === "suspended") {
    return { error: "This account is suspended. Contact your administrator." };
  }
  const door = wrongDoor(user.role, scopeOf(formData));
  if (door) return { error: door };
  if (user.role !== "student" && await isStudentApp()) {
    return { error: "This app is for students. Teachers and admins, please sign in on the website." };
  }

  await createSession(user.id);
  // Replace, not push: a /login entry left in history is where the phone's
  // back gesture would take the user — it looks like being logged out.
  redirect(HOME_BY_ROLE[user.role as keyof typeof HOME_BY_ROLE] ?? "/", RedirectType.replace);
}

export async function logoutAction() {
  const user = await auth();
  await destroySession();
  redirect(user?.role === "admin" ? "/admin/login" : "/login", RedirectType.replace);
}

/** The fixed code for the app-store review account, or null for everyone else. */
function reviewLogin(email: string): string | null {
  const reviewEmail = (process.env.REVIEW_LOGIN_EMAIL ?? "").trim().toLowerCase();
  const reviewCode = (process.env.REVIEW_LOGIN_CODE ?? "").replace(/\D/g, "");
  return reviewEmail && reviewCode.length === 6 && email === reviewEmail ? reviewCode : null;
}

/** Email codes work once Resend is set up (and always in local development). */
function otpEnabled(): boolean {
  return emailConfigured() || process.env.NODE_ENV !== "production";
}

export type CodeLoginState = { error?: string; step?: "verify"; email?: string; info?: string; /** Signed in — the page loads this address. */ done?: string };

/**
 * Login with an email code, step 1 — for every role. Checks the account and
 * emails a 6-digit code (valid 10 minutes, one new code a minute).
 */
export async function sendLoginCodeAction(_prev: CodeLoginState, formData: FormData): Promise<CodeLoginState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Please enter a valid email address." };
  return issueLoginCode(email, scopeOf(formData));
}

export async function resendLoginCodeAction(email: string, scope: LoginScope = "main"): Promise<CodeLoginState> {
  return issueLoginCode(String(email ?? "").trim().toLowerCase(), scope === "admin" ? "admin" : "main");
}

async function issueLoginCode(email: string, scope: LoginScope): Promise<CodeLoginState> {
  if (!otpEnabled()) return { error: "Email codes aren't available yet — please log in with your password." };
  const user = await findUserByEmail(email);
  if (!user) return { error: scope === "admin" ? "No admin account with this email." : "No account with this email. New student? Tap Register below." };
  if (user.status === "suspended") return { error: "This account is suspended. Contact your administrator." };
  const door = wrongDoor(user.role, scope);
  if (door) return { error: door };
  if (user.role !== "student" && await isStudentApp()) {
    return { error: "This app is for students. Teachers, parents and admins, please log in on the website." };
  }
  const now = Date.now();
  const prev = await db.prepare("SELECT sent_at FROM login_otps WHERE email = ?").get(email) as { sent_at: number } | undefined;
  if (prev && now - Number(prev.sent_at) < OTP_RESEND_MS) {
    const wait = Math.ceil((OTP_RESEND_MS - (now - Number(prev.sent_at))) / 1000);
    return { step: "verify", email, error: `Please wait ${wait}s before asking for a new code.` };
  }
  // App-store review account: Google's reviewers can't read our emails, so one
  // configured address logs in with a fixed code instead (REVIEW_LOGIN_EMAIL +
  // REVIEW_LOGIN_CODE, set only in the hosting dashboard). Everyone else gets a real code.
  const review = reviewLogin(email);
  const code = review ?? String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.prepare(
    `INSERT INTO login_otps (email, code_hash, expires_at, sent_at, attempts) VALUES (?, ?, ?, ?, 0)
     ON CONFLICT (email) DO UPDATE SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, sent_at = EXCLUDED.sent_at, attempts = 0`
  ).run(email, codeHash(email, code), now + OTP_TTL_MS, now);
  if (review) return { step: "verify", email, info: "Enter the 6-digit code for this account." };
  const sent = await sendEmail({ to: email, ...otpEmail(user.name, code, "login") });
  if (!sent.ok) {
    await db.prepare("DELETE FROM login_otps WHERE email = ?").run(email);
    return { error: sent.error };
  }
  return { step: "verify", email, info: `We sent a 6-digit code to ${email}.` };
}

/** Login with an email code, step 2 — check it, sign in, go to the user's home. */
export async function verifyLoginCodeAction(_prev: CodeLoginState, formData: FormData): Promise<CodeLoginState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const code = String(formData.get("code") ?? "").replace(/\D/g, "");
  const row = await db.prepare("SELECT code_hash, expires_at, attempts FROM login_otps WHERE email = ?").get(email) as
    { code_hash: string; expires_at: number; attempts: number } | undefined;
  if (!row || Date.now() > Number(row.expires_at) || row.attempts >= OTP_MAX_TRIES) {
    if (row) await db.prepare("DELETE FROM login_otps WHERE email = ?").run(email);
    return { error: row && row.attempts >= OTP_MAX_TRIES ? "Too many wrong codes — please ask for a new one." : "This code has expired — please ask for a new one." };
  }
  const given = Buffer.from(codeHash(email, code), "hex");
  const stored = Buffer.from(row.code_hash, "hex");
  if (code.length !== 6 || given.length !== stored.length || !timingSafeEqual(given, stored)) {
    await db.prepare("UPDATE login_otps SET attempts = attempts + 1 WHERE email = ?").run(email);
    const left = OTP_MAX_TRIES - row.attempts - 1;
    return { step: "verify", email, error: left > 0 ? `That code isn't right — ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong codes — please ask for a new one." };
  }
  await db.prepare("DELETE FROM login_otps WHERE email = ?").run(email);
  const user = await findUserByEmail(email);
  if (!user || user.status === "suspended") return { error: "This account can't log in. Contact your administrator." };
  const door = wrongDoor(user.role, scopeOf(formData));
  if (door) return { error: door };
  await createSession(user.id);
  // The page does a full load of this address (sturdier than an in-page redirect).
  return { done: HOME_BY_ROLE[user.role as keyof typeof HOME_BY_ROLE] ?? "/" };
}

export type SignupState = { error?: string; step?: "verify"; email?: string; info?: string; /** Signed in — the page loads this address. */ done?: string };

const OTP_TTL_MS = 10 * 60_000;
const OTP_RESEND_MS = 60_000;
const OTP_MAX_TRIES = 5;
const codeHash = (email: string, code: string) => createHash("sha256").update(`${email}:${code}`).digest("hex");

/** Store a fresh code for this email (with the pending account) and email it. */
async function issueCode(email: string, name: string, passwordHash: string): Promise<SignupState> {
  const now = Date.now();
  const prev = await db.prepare("SELECT sent_at FROM email_otps WHERE email = ?").get(email) as { sent_at: number } | undefined;
  if (prev && now - Number(prev.sent_at) < OTP_RESEND_MS) {
    const wait = Math.ceil((OTP_RESEND_MS - (now - Number(prev.sent_at))) / 1000);
    return { step: "verify", email, error: `Please wait ${wait}s before asking for a new code.` };
  }
  const review = reviewLogin(email); // review account can register without an inbox too
  const code = review ?? String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.prepare(
    `INSERT INTO email_otps (email, code_hash, name, password, expires_at, sent_at, attempts) VALUES (?, ?, ?, ?, ?, ?, 0)
     ON CONFLICT (email) DO UPDATE SET code_hash = EXCLUDED.code_hash, name = EXCLUDED.name, password = EXCLUDED.password,
       expires_at = EXCLUDED.expires_at, sent_at = EXCLUDED.sent_at, attempts = 0`
  ).run(email, codeHash(email, code), name, passwordHash, now + OTP_TTL_MS, now);
  if (review) return { step: "verify", email, info: "Enter the 6-digit code for this account." };
  const sent = await sendEmail({ to: email, ...otpEmail(name, code) });
  if (!sent.ok) {
    await db.prepare("DELETE FROM email_otps WHERE email = ?").run(email);
    return { error: sent.error };
  }
  return { step: "verify", email, info: `We sent a 6-digit code to ${email}.` };
}

/**
 * PUBLIC self-signup, step 1 — checks the details and emails a 6-digit code.
 * The account is only created once the code is verified (step 2), so every
 * student account belongs to a real, reachable email address.
 */
export async function signupAction(
  _prev: SignupState,
  formData: FormData
): Promise<SignupState> {
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (name.length < 2) return { error: "Please enter your full name." };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Please enter a valid email address." };
  if (await findUserByEmail(email)) {
    return { error: "An account with this email already exists — please log in instead." };
  }
  // With email codes on, students never need a password: they log in with a
  // code each time. Until RESEND_API_KEY is set the live site can't send codes,
  // so it falls back to a password and creates the account straight away.
  if (!otpEnabled()) {
    if (password.length < 6) return { error: "Password must be at least 6 characters." };
    return createStudent(email, name, hashPassword(password));
  }
  return issueCode(email, name, hashPassword(password || randomBytes(24).toString("hex")));
}

/** Step 1b — send a new code to an email that already has a pending signup. */
export async function resendSignupCodeAction(email: string): Promise<SignupState> {
  const e = String(email ?? "").trim().toLowerCase();
  const row = await db.prepare("SELECT name, password FROM email_otps WHERE email = ?").get(e) as { name: string; password: string } | undefined;
  if (!row) return { error: "Please start again — fill in your details to get a new code." };
  return issueCode(e, row.name, row.password);
}

/** Step 2 — check the code; on success create the student account and sign in. */
export async function verifySignupAction(
  _prev: SignupState,
  formData: FormData
): Promise<SignupState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const code = String(formData.get("code") ?? "").replace(/\D/g, "");
  const row = await db.prepare("SELECT code_hash, name, password, expires_at, attempts FROM email_otps WHERE email = ?").get(email) as
    { code_hash: string; name: string; password: string; expires_at: number; attempts: number } | undefined;

  if (!row) return { error: "This code has expired — please sign up again." };
  if (Date.now() > Number(row.expires_at)) {
    await db.prepare("DELETE FROM email_otps WHERE email = ?").run(email);
    return { error: "This code has expired — please sign up again." };
  }
  if (row.attempts >= OTP_MAX_TRIES) {
    await db.prepare("DELETE FROM email_otps WHERE email = ?").run(email);
    return { error: "Too many wrong codes — please sign up again." };
  }
  const given = Buffer.from(codeHash(email, code), "hex");
  const stored = Buffer.from(row.code_hash, "hex");
  if (code.length !== 6 || given.length !== stored.length || !timingSafeEqual(given, stored)) {
    await db.prepare("UPDATE email_otps SET attempts = attempts + 1 WHERE email = ?").run(email);
    const left = OTP_MAX_TRIES - row.attempts - 1;
    return { step: "verify", email, error: left > 0 ? `That code isn't right — ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong codes — please sign up again." };
  }

  await db.prepare("DELETE FROM email_otps WHERE email = ?").run(email);
  return createStudent(email, row.name, row.password);
}

/** Create the student account (password already hashed), welcome them and sign in. */
async function createStudent(email: string, name: string, passwordHash: string): Promise<SignupState> {
  if (await findUserByEmail(email)) {
    return { error: "An account with this email already exists — please log in instead." };
  }
  const id = newId();
  await db.prepare(
    "INSERT INTO users (id, name, email, password, role, status) VALUES (?, ?, ?, ?, 'student', 'active')"
  ).run(id, name, email, passwordHash);

  // Warm welcome + a heads-up to the admissions team.
  await notify(
    id,
    "announcement",
    "Welcome to CLATians! 🎉",
    "Explore your free study material, attempt the scholarship mock test, and enroll in a batch to unlock live classes & the full course."
  );
  const admins = (await db.prepare("SELECT id FROM users WHERE role='admin'").all() as { id: string }[]).map((a) => a.id);
  await notifyMany(admins, "info", "New student signup", `${name} (${email}) just created an account.`);

  await createSession(id);
  return { done: "/" };
}

/** Self-service password change for the signed-in user (any role). */
export async function changePasswordAction(current: string, next: string): Promise<{ ok: boolean; error?: string }> {
  const user = await auth();
  if (!user) return { ok: false, error: "Please sign in again." };
  if (String(next).length < 6) return { ok: false, error: "New password must be at least 6 characters." };

  const row = await db.prepare("SELECT password FROM users WHERE id = ?").get(user.id) as { password: string } | undefined;
  if (!row || !verifyPassword(String(current), row.password)) {
    return { ok: false, error: "Your current password is incorrect." };
  }

  await db.prepare("UPDATE users SET password = ? WHERE id = ?").run(hashPassword(String(next)), user.id);
  return { ok: true };
}

export type NotifyPrefs = { push: boolean; email: boolean; sms: boolean };

/** Persist the signed-in user's notification preferences (Settings toggles). */
export async function updateNotifyPrefsAction(prefs: NotifyPrefs): Promise<{ ok: boolean }> {
  const user = await auth();
  if (!user) return { ok: false };
  const clean: NotifyPrefs = { push: !!prefs.push, email: !!prefs.email, sms: !!prefs.sms };
  await db.prepare("UPDATE users SET notify_prefs = ? WHERE id = ?").run(JSON.stringify(clean), user.id);
  return { ok: true };
}

/** A student picks the course that heads their home screen (null clears it). */
export async function selectCourseAction(courseId: string | null): Promise<{ ok: boolean }> {
  const user = await auth();
  if (!user || user.role !== "student") return { ok: false };
  const id = courseId ? String(courseId) : null;
  if (id) {
    const exists = await db.prepare("SELECT 1 FROM courses WHERE id = ? AND status = 'active'").get(id);
    if (!exists) return { ok: false };
  }
  await db.prepare("UPDATE users SET selected_course_id = ? WHERE id = ?").run(id, user.id);
  return { ok: true };
}

/**
 * A student deletes their own account (Google Play requires in-app deletion).
 * They confirm by typing DELETE. The user row goes; rows that belong to the
 * student cascade away, and payment/attendance records keep only a null user
 * (ON DELETE SET NULL) for the institute's accounts.
 */
export async function deleteMyAccountAction(confirm: string): Promise<{ ok: boolean; error?: string }> {
  const user = await auth();
  if (!user) return { ok: false, error: "Please log in again." };
  if (user.role !== "student") return { ok: false, error: "Staff accounts are removed by an administrator." };
  if (String(confirm ?? "").trim().toUpperCase() !== "DELETE") return { ok: false, error: "Type DELETE to confirm." };
  await db.prepare("DELETE FROM users WHERE id = ?").run(user.id);
  await destroySession();
  return { ok: true };
}
