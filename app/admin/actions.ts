"use server";

import { revalidatePath } from "next/cache";
import { db, newId } from "@/app/lib/db";
import {
  requireAdmin,
  requireRole,
  findUserByEmail,
  hashPassword,
  type Role,
} from "@/app/lib/auth";
import { notify } from "@/app/lib/notify";
import { logAudit } from "@/app/lib/audit";
import { isOurFileUrl } from "@/app/lib/storage";
import { awardReferralIfDue } from "@/app/lib/referral-server";
import { syncCatalog } from "@/app/lib/catalog/sync";

// ────────────────────────────────────────────────────────────
// User management
// ────────────────────────────────────────────────────────────
export async function createUserAction(formData: FormData) {
  const admin = await requireAdmin();
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const role = String(formData.get("role") ?? "student") as Role;
  const password = String(formData.get("password") ?? "");

  if (!name || !email || !password) return;
  if (!["student", "teacher", "admin"].includes(role)) return;
  if (await findUserByEmail(email)) return; // email already exists — ignored silently

  await db.prepare(
    "INSERT INTO users (id, name, email, password, role, status) VALUES (?, ?, ?, ?, ?, 'active')"
  ).run(newId(), name, email, hashPassword(password), role);

  await logAudit(admin, "Created user", `${name} (${role})`);
  revalidatePath("/admin", "layout");
  revalidatePath("/admin");
}

/**
 * Convert an admissions lead into a student account. Creates the user (unless
 * the email already exists), optionally enrolls them in a batch, and marks the
 * lead 'enrolled'. The admin sets the login password to share with the student.
 */
export async function convertLeadAction(formData: FormData) {
  const admin = await requireAdmin();
  const leadId = String(formData.get("leadId") ?? "");
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const courseId = String(formData.get("courseId") ?? "") || null;
  if (!leadId || !email || password.length < 6) return;

  const lead = await db.prepare("SELECT name FROM leads WHERE id = ?").get(leadId) as { name: string } | undefined;
  if (!lead) return;

  if (!(await findUserByEmail(email))) {
    await db.prepare(
      "INSERT INTO users (id, name, email, password, role, status) VALUES (?, ?, ?, ?, 'student', 'active')"
    ).run(newId(), lead.name, email, hashPassword(password));
  }

  const student = await findUserByEmail(email);
  if (student && courseId) {
    await db.prepare(
      "INSERT INTO enrollments (user_id, course_id) VALUES (?, ?) ON CONFLICT DO NOTHING"
    ).run(student.id, courseId);
  }

  await db.prepare("UPDATE leads SET status='enrolled' WHERE id = ?").run(leadId);
  await awardReferralIfDue(leadId); // referrer earns credit exactly once
  await logAudit(admin, "Converted lead to student", `${lead.name} (${email})`);
  revalidatePath("/admin/leads");
  revalidatePath("/admin", "layout");
  revalidatePath("/admin");
  revalidatePath("/");
}

/**
 * Create (or link) a parent/guardian account for a student. If the email
 * already belongs to a parent account, it's simply linked to this student too
 * (one parent can follow several children).
 */
export async function createParentAction(formData: FormData) {
  const admin = await requireAdmin();
  const studentId = String(formData.get("studentId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!studentId || !email) return;

  const student = await db.prepare("SELECT id, name FROM users WHERE id = ? AND role = 'student'").get(studentId) as { id: string; name: string } | undefined;
  if (!student) return;

  let parent = await findUserByEmail(email);
  if (!parent) {
    if (!name || password.length < 6) return; // creating anew needs name + password
    await db.prepare(
      "INSERT INTO users (id, name, email, password, role, status) VALUES (?, ?, ?, ?, 'parent', 'active')"
    ).run(newId(), name, email, hashPassword(password));
    parent = await findUserByEmail(email);
  }
  if (!parent || parent.role !== "parent") return; // never link a non-parent account

  await db.prepare(
    "INSERT INTO guardian_links (guardian_id, student_id) VALUES (?, ?) ON CONFLICT DO NOTHING"
  ).run(parent.id, studentId);

  await notify(parent.id, "info", "Guardian access ready", `You can now follow ${student.name}'s progress, attendance and fees on the parent portal.`);
  await logAudit(admin, "Linked parent to student", `${parent.name} → ${student.name}`);
  revalidatePath("/admin", "layout");
}

/** Edit a user's name and role. An admin can't demote their own account. */
export async function editUserAction(formData: FormData) {
  const admin = await requireAdmin();
  const userId = String(formData.get("userId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const role = String(formData.get("role") ?? "") as Role;
  if (!userId || !name || !["student", "teacher", "admin", "parent"].includes(role)) return;
  if (userId === admin.id && role !== "admin") return; // don't lock yourself out
  // Parents stay parents (their links depend on it); nobody else becomes one here.
  const current = await db.prepare("SELECT role FROM users WHERE id = ?").get(userId) as { role: string } | undefined;
  if (!current || (current.role === "parent") !== (role === "parent")) return;

  // Email is the login (codes are sent to it), so it must be valid and unused.
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (email) {
    if (!/^\S+@\S+\.\S+$/.test(email)) return;
    const taken = await findUserByEmail(email);
    if (taken && taken.id !== userId) return;
    await db.prepare("UPDATE users SET email = ? WHERE id = ?").run(email, userId);
  }
  await db.prepare("UPDATE users SET name = ?, role = ? WHERE id = ?").run(name, role, userId);
  await logAudit(admin, "Edited user", `${name} → ${role}${email ? ` · ${email}` : ""}`);
  revalidatePath("/admin", "layout");
  revalidatePath("/admin");
}

/** Reset a user's password. Signs them out everywhere (unless it's yourself). */
export async function resetUserPasswordAction(formData: FormData) {
  const admin = await requireAdmin();
  const userId = String(formData.get("userId") ?? "");
  const password = String(formData.get("password") ?? "");
  if (!userId || password.length < 6) return;

  const target = await db.prepare("SELECT name FROM users WHERE id = ?").get(userId) as { name: string } | undefined;
  if (!target) return;

  await db.prepare("UPDATE users SET password = ? WHERE id = ?").run(hashPassword(password), userId);
  if (userId !== admin.id) {
    await db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId); // force re-login with the new password
  }
  await logAudit(admin, "Reset password", target.name);
  revalidatePath("/admin", "layout");
}

export async function setUserStatusAction(formData: FormData) {
  const admin = await requireAdmin();
  const userId = String(formData.get("userId") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!["active", "suspended"].includes(status)) return;
  if (userId === admin.id) return; // never suspend yourself

  const target = await db.prepare("SELECT name FROM users WHERE id = ?").get(userId) as { name: string } | undefined;
  await db.prepare("UPDATE users SET status = ? WHERE id = ?").run(status, userId);
  if (status === "suspended") {
    await db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId); // force sign-out
  }
  await logAudit(admin, status === "suspended" ? "Suspended user" : "Reactivated user", target?.name ?? userId);
  revalidatePath("/admin", "layout");
}

// ────────────────────────────────────────────────────────────
// Course / batch management
// ────────────────────────────────────────────────────────────
export async function createCourseAction(formData: FormData) {
  const admin = await requireAdmin();
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const price = Math.max(0, Math.round(Number(formData.get("price") ?? 0) || 0));
  if (!name) return;

  await db.prepare(
    "INSERT INTO courses (id, name, description, status, price) VALUES (?, ?, ?, 'active', ?)"
  ).run(newId(), name, description, price);

  await logAudit(admin, "Created course", `${name}${price ? ` · ₹${price}` : " · free"}`);
  revalidatePath("/admin/courses");
  revalidatePath("/admin");
  revalidatePath("/");
}

export async function editCourseAction(formData: FormData) {
  const admin = await requireAdmin();
  const courseId = String(formData.get("courseId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const price = Math.max(0, Math.round(Number(formData.get("price") ?? 0) || 0));
  if (!courseId || !name) return;

  const existing = await db.prepare("SELECT id FROM courses WHERE id = ?").get(courseId);
  if (!existing) return;

  await db.prepare(
    "UPDATE courses SET name = ?, description = ?, price = ? WHERE id = ?"
  ).run(name, description, price, courseId);

  // What the student app shows on the course page (each saved only when the form sends it).
  for (const [field, col] of [["tagline", "tagline"], ["overview", "overview"], ["duration", "duration"], ["batchSize", "batch_size"], ["mode", "mode"], ["feeText", "fee_text"], ["emi", "emi"]] as const) {
    if (formData.has(field)) await db.prepare(`UPDATE courses SET ${col} = ? WHERE id = ?`).run(String(formData.get(field) ?? "").trim(), courseId);
  }
  if (formData.has("features")) {
    const list = String(formData.get("features") ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
    await db.prepare("UPDATE courses SET features = ? WHERE id = ?").run(JSON.stringify(list), courseId);
  }

  await logAudit(admin, "Edited course", `${name}${price ? ` · ₹${price}` : " · free"}`);
  revalidatePath("/admin/courses");
  revalidatePath("/admin");
  revalidatePath("/");
}

export async function setCourseStatusAction(formData: FormData) {
  await requireAdmin();
  const courseId = String(formData.get("courseId") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!["active", "archived"].includes(status)) return;

  await db.prepare("UPDATE courses SET status = ? WHERE id = ?").run(status, courseId);
  revalidatePath("/admin/courses");
  revalidatePath("/");
}

export async function enrollStudentAction(formData: FormData) {
  await requireAdmin();
  const userId = String(formData.get("userId") ?? "");
  const courseId = String(formData.get("courseId") ?? "");
  if (!userId || !courseId) return;

  const res = await db.prepare(
    "INSERT INTO enrollments (user_id, course_id) VALUES (?, ?) ON CONFLICT DO NOTHING"
  ).run(userId, courseId);
  if (res.changes > 0) {
    const c = await db.prepare("SELECT name FROM courses WHERE id = ?").get(courseId) as { name: string } | undefined;
    await notify(userId, "info", "Enrolled in a batch", `You now have access to ${c?.name ?? "a new batch"} — its classes, notes and tests are unlocked.`);
  }
  revalidatePath("/admin/courses");
  revalidatePath("/");
}

/** Enroll many students into a batch at once. Notifies each newly-added student. */
export async function bulkEnrollAction(formData: FormData) {
  const admin = await requireAdmin();
  const courseId = String(formData.get("courseId") ?? "");
  const userIds = formData.getAll("userIds").map(String).filter(Boolean).slice(0, 500);
  if (!courseId || userIds.length === 0) return;

  const course = await db.prepare("SELECT name FROM courses WHERE id = ?").get(courseId) as { name: string } | undefined;
  if (!course) return;

  let added = 0;
  for (const userId of userIds) {
    const res = await db.prepare(
      "INSERT INTO enrollments (user_id, course_id) VALUES (?, ?) ON CONFLICT DO NOTHING"
    ).run(userId, courseId);
    if (res.changes > 0) {
      added++;
      await notify(userId, "info", "Enrolled in a batch", `You now have access to ${course.name} — its classes, notes and tests are unlocked.`);
    }
  }

  await logAudit(admin, "Bulk enrolled students", `${added} student(s) → ${course.name}`);
  revalidatePath("/admin/courses");
  revalidatePath("/");
}

/**
 * Record a manual / offline fee payment (cash, cheque, bank transfer, UPI).
 * Creates a paid invoice and enrolls the student in the batch if not already.
 */
export async function recordPaymentAction(formData: FormData) {
  const admin = await requireAdmin();
  const userId = String(formData.get("userId") ?? "");
  const courseId = String(formData.get("courseId") ?? "") || null;
  const amount = Math.max(0, Math.round(Number(formData.get("amount") ?? 0) || 0));
  const method = String(formData.get("method") ?? "cash").trim() || "cash";
  if (!userId) return;

  const invoiceNo = "CLT-" + Date.now().toString().slice(-8);
  await db.prepare(
    `INSERT INTO payments (id, user_id, course_id, amount, status, method, invoice_no)
     VALUES (?, ?, ?, ?, 'paid', ?, ?)`
  ).run(newId(), userId, courseId, amount, method, invoiceNo);

  // A recorded fee usually means the student should have batch access.
  if (courseId) {
    await db.prepare(
      "INSERT INTO enrollments (user_id, course_id) VALUES (?, ?) ON CONFLICT DO NOTHING"
    ).run(userId, courseId);
  }

  await notify(userId, "payment", "Payment recorded", `Invoice ${invoiceNo} · ₹${amount.toLocaleString("en-IN")} (${method}) recorded by the office.`);
  await logAudit(admin, "Recorded payment", `${invoiceNo} · ₹${amount} · ${method}`);
  revalidatePath("/admin/payments");
  revalidatePath("/admin");
  revalidatePath("/");
}

/** Correct a payment record: amount, method, or mark it refunded / void (record only). */
export async function editPaymentAction(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("paymentId") ?? "");
  const amount = Math.max(0, Math.round(Number(formData.get("amount") ?? 0) || 0));
  const method = String(formData.get("method") ?? "").trim() || "cash";
  const status = String(formData.get("status") ?? "paid");
  if (!id || !["paid", "refunded", "void"].includes(status)) return;
  const row = await db.prepare("SELECT invoice_no FROM payments WHERE id = ?").get(id) as { invoice_no: string } | undefined;
  if (!row) return;
  await db.prepare("UPDATE payments SET amount = ?, method = ?, status = ? WHERE id = ?").run(amount, method, status, id);
  await logAudit(admin, "Edited payment", `${row.invoice_no} · ₹${amount} · ${method} · ${status}`);
  revalidatePath("/admin/payments");
  revalidatePath("/admin");
  revalidatePath("/");
}

export async function unenrollStudentAction(formData: FormData) {
  const admin = await requireAdmin();
  const userId = String(formData.get("userId") ?? "");
  const courseId = String(formData.get("courseId") ?? "");
  if (!userId || !courseId) return;

  await db.prepare("DELETE FROM enrollments WHERE user_id = ? AND course_id = ?").run(userId, courseId);
  await logAudit(admin, "Removed enrollment", `student ${userId} from course ${courseId}`);
  revalidatePath("/admin/courses");
  revalidatePath("/");
}

// ────────────────────────────────────────────────────────────
// Content approval
// ────────────────────────────────────────────────────────────
/** Approve or reject many content items at once. Notifies each author. */
export async function bulkSetContentStatusAction(ids: string[], status: string) {
  const admin = await requireAdmin();
  if (!["approved", "rejected", "pending"].includes(status)) return;
  const list = (Array.isArray(ids) ? ids : []).map(String).filter(Boolean).slice(0, 200);
  if (list.length === 0) return;

  for (const id of list) {
    const item = await db.prepare("SELECT title, author_id FROM content WHERE id = ?").get(id) as { title: string; author_id: string | null } | undefined;
    if (!item) continue;
    await db.prepare("UPDATE content SET status = ? WHERE id = ?").run(status, id);
    if (item.author_id && (status === "approved" || status === "rejected")) {
      await notify(
        item.author_id,
        "content",
        status === "approved" ? "Content approved" : "Content needs changes",
        status === "approved" ? `“${item.title}” is now live for students.` : `“${item.title}” was sent back for changes.`
      );
    }
  }

  await logAudit(admin, `Bulk content ${status}`, `${list.length} item(s)`);
  revalidatePath("/admin/content");
  revalidatePath("/");
}

export async function setContentStatusAction(formData: FormData) {
  const admin = await requireAdmin();
  const contentId = String(formData.get("contentId") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!["pending", "approved", "rejected"].includes(status)) return;

  const item = await db.prepare("SELECT title, author_id FROM content WHERE id = ?").get(contentId) as { title: string; author_id: string | null } | undefined;

  await db.prepare("UPDATE content SET status = ? WHERE id = ?").run(status, contentId);
  if (item) await logAudit(admin, `Content ${status}`, item.title);

  if (item?.author_id && (status === "approved" || status === "rejected")) {
    await notify(
      item.author_id,
      "content",
      status === "approved" ? "Content approved" : "Content needs changes",
      status === "approved" ? `“${item.title}” is now live for students.` : `“${item.title}” was sent back for changes.`
    );
  }

  revalidatePath("/admin/content");
  revalidatePath("/admin");
  revalidatePath("/teacher");
}

// ────────────────────────────────────────────────────────────
// Catalog — courses, batches, subjects and faculty mirrored from the website.
// These are the FormData server actions the admin panel's forms post to;
// app/lib/course-actions.ts holds the typed helpers used by server components.
// ────────────────────────────────────────────────────────────

const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** Pull the website's catalog into the LMS. Safe to run repeatedly. */
export async function syncCatalogAction() {
  const admin = await requireAdmin();
  const result = await syncCatalog();
  await logAudit(
    admin,
    "Synced catalog",
    `${result.courses} courses · ${result.batches} batches · from ${result.source}`
  );
  revalidatePath("/admin/courses");
  revalidatePath("/admin/batches");
  revalidatePath("/admin");
  revalidatePath("/");
}

// ── Batches ─────────────────────────────────────────────────

export async function createBatchAction(formData: FormData) {
  const admin = await requireAdmin();
  const courseId = String(formData.get("courseId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!courseId || !name) return;

  const course = await db.prepare("SELECT id FROM courses WHERE id = ?").get(courseId);
  if (!course) return;

  // Batch slugs are unique; suffix if the obvious one is taken.
  const base = slugify(name) || "batch";
  let slug = base;
  for (let i = 2; await db.prepare("SELECT 1 FROM batches WHERE slug = ?").get(slug); i++) {
    slug = `${base}-${i}`;
  }

  await db.prepare(
    `INSERT INTO batches (id, slug, name, course_id, category, exam, batch_code,
       start_date, end_date, duration, schedule, mode, seats, fee, original_fee,
       emi, offer, status, language, batch_type, description)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    newId(), slug, name, courseId,
    String(formData.get("category") ?? "offline"),
    String(formData.get("exam") ?? "").trim(),
    String(formData.get("batchCode") ?? "").trim(),
    String(formData.get("startDate") ?? ""),
    String(formData.get("endDate") ?? ""),
    String(formData.get("duration") ?? "").trim(),
    String(formData.get("schedule") ?? "").trim(),
    String(formData.get("mode") ?? "").trim(),
    Math.max(0, Math.round(Number(formData.get("seats") ?? 30) || 0)),
    Math.max(0, Math.round(Number(formData.get("fee") ?? 0) || 0)),
    Math.max(0, Math.round(Number(formData.get("originalFee") ?? 0) || 0)),
    String(formData.get("emi") ?? "").trim(),
    String(formData.get("offer") ?? "").trim(),
    String(formData.get("status") ?? "upcoming"),
    String(formData.get("language") ?? "Hinglish"),
    String(formData.get("batchType") ?? "").trim(),
    String(formData.get("description") ?? "").trim(),
  );

  await logAudit(admin, "Created batch", name);
  revalidatePath("/admin/batches");
  revalidatePath("/admin/courses");
  revalidatePath("/");
}

export async function editBatchAction(formData: FormData) {
  const admin = await requireAdmin();
  const batchId = String(formData.get("batchId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!batchId || !name) return;

  await db.prepare(
    `UPDATE batches SET name = ?, start_date = ?, end_date = ?, duration = ?, schedule = ?,
       mode = ?, seats = ?, fee = ?, original_fee = ?, emi = ?, offer = ?,
       language = ?, batch_type = ?, description = ?
     WHERE id = ?`
  ).run(
    name,
    String(formData.get("startDate") ?? ""),
    String(formData.get("endDate") ?? ""),
    String(formData.get("duration") ?? "").trim(),
    String(formData.get("schedule") ?? "").trim(),
    String(formData.get("mode") ?? "").trim(),
    Math.max(0, Math.round(Number(formData.get("seats") ?? 0) || 0)),
    Math.max(0, Math.round(Number(formData.get("fee") ?? 0) || 0)),
    Math.max(0, Math.round(Number(formData.get("originalFee") ?? 0) || 0)),
    String(formData.get("emi") ?? "").trim(),
    String(formData.get("offer") ?? "").trim(),
    String(formData.get("language") ?? "Hinglish"),
    String(formData.get("batchType") ?? "").trim(),
    String(formData.get("description") ?? "").trim(),
    batchId,
  );

  // Extra fields from the full edit form (left alone when the form doesn't send them).
  const opt = (k: string) => (formData.has(k) ? String(formData.get(k) ?? "").trim() : null);
  const courseId = opt("courseId");
  if (courseId && await db.prepare("SELECT 1 FROM courses WHERE id = ?").get(courseId)) {
    await db.prepare("UPDATE batches SET course_id = ? WHERE id = ?").run(courseId, batchId);
  }
  for (const [field, col] of [["category", "category"], ["exam", "exam"], ["batchCode", "batch_code"]] as const) {
    const v = opt(field);
    if (v !== null) await db.prepare(`UPDATE batches SET ${col} = ? WHERE id = ?`).run(v, batchId);
  }
  const hl = opt("highlights");
  if (hl !== null) {
    const list = hl.split("\n").map((l) => l.trim()).filter(Boolean);
    await db.prepare("UPDATE batches SET highlights = ? WHERE id = ?").run(JSON.stringify(list), batchId);
  }

  await logAudit(admin, "Edited batch", name);
  revalidatePath(`/admin/batches/${batchId}`);
  revalidatePath("/admin/batches");
  revalidatePath("/");
}

export async function setBatchStatusAction(formData: FormData) {
  await requireAdmin();
  const batchId = String(formData.get("batchId") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!batchId || !["upcoming", "ongoing", "filling-fast", "archived"].includes(status)) return;

  await db.prepare("UPDATE batches SET status = ? WHERE id = ?").run(status, batchId);
  revalidatePath("/admin/batches");
  revalidatePath("/");
}

export async function deleteBatchAction(formData: FormData) {
  const admin = await requireAdmin();
  const batchId = String(formData.get("batchId") ?? "");
  if (!batchId) return;

  const batch = await db.prepare("SELECT name FROM batches WHERE id = ?").get(batchId) as { name: string } | undefined;
  // Students already in the batch keep their course access — only the cohort goes.
  await db.prepare("DELETE FROM batches WHERE id = ?").run(batchId);
  if (batch) await logAudit(admin, "Deleted batch", batch.name);

  revalidatePath("/admin/batches");
  revalidatePath("/");
}

// ── Subjects ────────────────────────────────────────────────

export async function createSubjectAction(formData: FormData) {
  const admin = await requireAdmin();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  const slug = slugify(String(formData.get("slug") ?? "") || name);
  if (!slug) return;
  if (await db.prepare("SELECT 1 FROM subjects WHERE slug = ?").get(slug)) return;

  const max = await db.prepare("SELECT COALESCE(MAX(sort_order), -1) AS m FROM subjects").get() as { m: number };
  await db.prepare(
    "INSERT INTO subjects (id, name, slug, description, icon, color, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(
    newId(), name, slug,
    String(formData.get("description") ?? "").trim(),
    String(formData.get("icon") ?? "").trim() || "📖",
    String(formData.get("color") ?? "").trim() || "var(--blue-dark)",
    max.m + 1,
  );

  await logAudit(admin, "Created subject", name);
  revalidatePath("/admin/subjects");
}

export async function deleteSubjectAction(formData: FormData) {
  const admin = await requireAdmin();
  const subjectId = String(formData.get("subjectId") ?? "");
  if (!subjectId) return;

  const subject = await db.prepare("SELECT name FROM subjects WHERE id = ?").get(subjectId) as { name: string } | undefined;
  await db.prepare("DELETE FROM subjects WHERE id = ?").run(subjectId);
  if (subject) await logAudit(admin, "Deleted subject", subject.name);

  revalidatePath("/admin/subjects");
}

/** Edit a subject's name, description, icon, colour and order. */
export async function editSubjectAction(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("subjectId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!id || !name) return;
  await db.prepare("UPDATE subjects SET name = ?, description = ?, icon = ?, color = ?, sort_order = ? WHERE id = ?").run(
    name,
    String(formData.get("description") ?? "").trim(),
    String(formData.get("icon") ?? "").trim() || "📖",
    String(formData.get("color") ?? "").trim() || "var(--blue-dark)",
    Math.round(Number(formData.get("sortOrder") ?? 0) || 0),
    id,
  );
  await logAudit(admin, "Edited subject", name);
  revalidatePath("/admin/subjects");
  revalidatePath("/");
}

// ── Faculty ─────────────────────────────────────────────────

export async function createFacultyAction(formData: FormData) {
  const admin = await requireAdmin();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;

  const max = await db.prepare("SELECT COALESCE(MAX(sort_order), -1) AS m FROM faculty").get() as { m: number };
  await db.prepare(
    `INSERT INTO faculty (id, name, designation, subject, specialization, experience, avatar, bio, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    newId(), name,
    String(formData.get("designation") ?? "").trim(),
    String(formData.get("subject") ?? "").trim(),
    String(formData.get("specialization") ?? "").trim(),
    String(formData.get("experience") ?? "").trim(),
    // Fall back to initials, which is what the website's avatar field holds.
    String(formData.get("avatar") ?? "").trim() ||
      name.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).map((w) => w[0]).join("").slice(0, 2).toUpperCase(),
    String(formData.get("bio") ?? "").trim(),
    max.m + 1,
  );

  await logAudit(admin, "Added faculty", name);
  revalidatePath("/admin/faculty");
}

/** Edit a faculty profile shown on the website and in the app. */
export async function editFacultyAction(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("facultyId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!id || !name) return;
  const f = (k: string) => String(formData.get(k) ?? "").trim();
  const tags = f("tags").split(",").map((t) => t.trim()).filter(Boolean);
  await db.prepare(
    `UPDATE faculty SET name = ?, designation = ?, subject = ?, specialization = ?, experience = ?,
       students_count = ?, avatar = ?, photo = ?, bio = ?, tags = ?, sort_order = ? WHERE id = ?`
  ).run(name, f("designation"), f("subject"), f("specialization"), f("experience"), f("studentsCount"),
    f("avatar"), f("photo"), f("bio"), JSON.stringify(tags), Math.round(Number(formData.get("sortOrder") ?? 0) || 0), id);
  await logAudit(admin, "Edited faculty", name);
  revalidatePath("/admin/faculty");
  revalidatePath("/");
}

export async function deleteFacultyAction(formData: FormData) {
  const admin = await requireAdmin();
  const facultyId = String(formData.get("facultyId") ?? "");
  if (!facultyId) return;

  const f = await db.prepare("SELECT name FROM faculty WHERE id = ?").get(facultyId) as { name: string } | undefined;
  await db.prepare("DELETE FROM faculty WHERE id = ?").run(facultyId);
  if (f) await logAudit(admin, "Removed faculty", f.name);

  revalidatePath("/admin/faculty");
}

// ── Course syllabus: modules → chapters → lessons ───────────
// Admins and teachers both edit study content (teachers from /teacher/syllabus).

function revalidateSyllabus(courseId: string) {
  revalidatePath(`/admin/courses/${courseId}/syllabus`);
  revalidatePath(`/teacher/syllabus/${courseId}`);
}

export async function createModuleAction(formData: FormData) {
  await requireRole(["admin", "teacher"]);
  const courseId = String(formData.get("courseId") ?? "");
  const subjectId = String(formData.get("subjectId") ?? "") || null;
  // A course's subject block is titled after its subject unless named otherwise.
  const subject = subjectId
    ? await db.prepare("SELECT name FROM subjects WHERE id = ?").get(subjectId) as { name: string } | undefined
    : undefined;
  const title = String(formData.get("title") ?? "").trim() || subject?.name || "";
  if (!courseId || !title) return;

  const max = await db.prepare("SELECT COALESCE(MAX(sort_order), -1) AS m FROM modules WHERE course_id = ?").get(courseId) as { m: number };
  await db.prepare(
    "INSERT INTO modules (id, course_id, subject_id, title, description, sort_order) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(
    newId(), courseId,
    subjectId,
    title,
    String(formData.get("description") ?? "").trim(),
    max.m + 1,
  );
  revalidateSyllabus(courseId);
}

/** Adds a test to a chapter (a chapter can have several); it goes after the existing ones. */
export async function addChapterTestAction(formData: FormData) {
  await requireRole(["admin", "teacher"]);
  const chapterId = String(formData.get("chapterId") ?? "");
  const courseId = String(formData.get("courseId") ?? "");
  const testId = String(formData.get("testId") ?? "");
  if (!chapterId || !testId) return;
  const max = await db.prepare("SELECT COALESCE(MAX(sort_order), 0) AS m FROM chapter_tests WHERE chapter_id = ?").get(chapterId) as { m: number };
  await db.prepare(
    "INSERT INTO chapter_tests (chapter_id, test_id, sort_order) VALUES (?, ?, ?) ON CONFLICT DO NOTHING"
  ).run(chapterId, testId, Number(max.m) + 1);
  revalidateSyllabus(courseId);
}

/** Takes a test off a chapter. The test itself is kept. */
export async function removeChapterTestAction(formData: FormData) {
  await requireRole(["admin", "teacher"]);
  const chapterId = String(formData.get("chapterId") ?? "");
  const courseId = String(formData.get("courseId") ?? "");
  const testId = String(formData.get("testId") ?? "");
  if (!chapterId || !testId) return;
  await db.prepare("DELETE FROM chapter_tests WHERE chapter_id = ? AND test_id = ?").run(chapterId, testId);
  revalidateSyllabus(courseId);
}

export async function createChapterAction(formData: FormData) {
  await requireRole(["admin", "teacher"]);
  const moduleId = String(formData.get("moduleId") ?? "");
  const courseId = String(formData.get("courseId") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  if (!moduleId || !title) return;

  const max = await db.prepare("SELECT COALESCE(MAX(sort_order), -1) AS m FROM chapters WHERE module_id = ?").get(moduleId) as { m: number };
  await db.prepare(
    "INSERT INTO chapters (id, module_id, title, description, sort_order) VALUES (?, ?, ?, ?, ?)"
  ).run(newId(), moduleId, title, String(formData.get("description") ?? "").trim(), max.m + 1);
  revalidateSyllabus(courseId);
}

/** Topic fields shared by create and edit. A blank test id means "no test". */
function topicFields(formData: FormData) {
  return {
    title: String(formData.get("title") ?? "").trim(),
    videoUrl: String(formData.get("videoUrl") ?? "").trim(),
    body: String(formData.get("body") ?? "").trim(),
    // A freshly uploaded notes file wins over a pasted link.
    notesUrl: (() => {
      const uploaded = String(formData.get("notesFileUrl") ?? "").trim();
      return uploaded && isOurFileUrl(uploaded) ? uploaded : String(formData.get("notesUrl") ?? "").trim();
    })(),
    testId: String(formData.get("testId") ?? "") || null,
    durationMin: Math.max(0, Math.round(Number(formData.get("durationMin") ?? 0) || 0)),
    isFree: formData.get("isFree") ? 1 : 0,
    // Off by default: the notes file opens only inside the app.
    notesDownload: formData.get("notesDownload") ? 1 : 0,
  };
}

/** Adds a test to a topic after its existing ones (a topic can have several). */
async function attachLessonTest(lessonId: string, testId: string) {
  const max = await db.prepare("SELECT COALESCE(MAX(sort_order), 0) AS m FROM lesson_tests WHERE lesson_id = ?").get(lessonId) as { m: number };
  await db.prepare(
    "INSERT INTO lesson_tests (lesson_id, test_id, sort_order) VALUES (?, ?, ?) ON CONFLICT DO NOTHING"
  ).run(lessonId, testId, Number(max.m) + 1);
}

/** Takes a test off a topic. The test itself is kept. */
export async function removeLessonTestAction(formData: FormData) {
  await requireRole(["admin", "teacher"]);
  const lessonId = String(formData.get("lessonId") ?? "");
  const courseId = String(formData.get("courseId") ?? "");
  const testId = String(formData.get("testId") ?? "");
  if (!lessonId || !testId) return;
  await db.prepare("DELETE FROM lesson_tests WHERE lesson_id = ? AND test_id = ?").run(lessonId, testId);
  revalidateSyllabus(courseId);
}

/** A topic (stored as a `lessons` row): video + notes + tests, all optional. */
export async function createLessonAction(formData: FormData) {
  await requireRole(["admin", "teacher"]);
  const chapterId = String(formData.get("chapterId") ?? "");
  const courseId = String(formData.get("courseId") ?? "");
  const f = topicFields(formData);
  if (!chapterId || !f.title) return;

  const max = await db.prepare("SELECT COALESCE(MAX(sort_order), -1) AS m FROM lessons WHERE chapter_id = ?").get(chapterId) as { m: number };
  const lessonId = newId();
  await db.prepare(
    `INSERT INTO lessons (id, chapter_id, title, type, body, video_url, notes_url, test_id, duration_min, is_free, notes_download, sort_order)
     VALUES (?, ?, ?, 'topic', ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(lessonId, chapterId, f.title, f.body, f.videoUrl, f.notesUrl, null, f.durationMin, f.isFree, f.notesDownload, max.m + 1);
  if (f.testId) await attachLessonTest(lessonId, f.testId);
  revalidateSyllabus(courseId);
  revalidatePath("/");
}

export async function updateLessonAction(formData: FormData) {
  await requireRole(["admin", "teacher"]);
  const id = String(formData.get("id") ?? "");
  const courseId = String(formData.get("courseId") ?? "");
  const f = topicFields(formData);
  if (!id || !f.title) return;

  await db.prepare(
    `UPDATE lessons SET title = ?, body = ?, video_url = ?, notes_url = ?, duration_min = ?, is_free = ?, notes_download = ?
     WHERE id = ?`
  ).run(f.title, f.body, f.videoUrl, f.notesUrl, f.durationMin, f.isFree, f.notesDownload, id);
  if (f.testId) await attachLessonTest(id, f.testId);
  revalidateSyllabus(courseId);
  revalidatePath("/");
}

/** Where each level of the syllabus is stored, and what it is ordered within. */
const SYLLABUS_NODES: Record<string, { table: string; parent: string }> = {
  module: { table: "modules", parent: "course_id" },
  chapter: { table: "chapters", parent: "module_id" },
  lesson: { table: "lessons", parent: "chapter_id" },
};

/** Rename a subject block or chapter in a course, keeping everything inside it. */
export async function renameSyllabusNodeAction(formData: FormData) {
  await requireRole(["admin", "teacher"]);
  const node = SYLLABUS_NODES[String(formData.get("kind") ?? "")];
  const id = String(formData.get("id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  if (!node || !id || !title) return;
  await db.prepare(`UPDATE ${node.table} SET title = ? WHERE id = ?`).run(title, id);
  revalidateSyllabus(String(formData.get("courseId") ?? ""));
  revalidatePath("/");
}

/** Move a subject, chapter or topic one place up or down among its siblings. */
export async function moveSyllabusNodeAction(formData: FormData) {
  await requireRole(["admin", "teacher"]);
  const node = SYLLABUS_NODES[String(formData.get("kind") ?? "")];
  const id = String(formData.get("id") ?? "");
  const step = formData.get("dir") === "up" ? -1 : 1;
  if (!node || !id) return;
  const rows = await db.prepare(
    `SELECT id, sort_order FROM ${node.table} WHERE ${node.parent} = (SELECT ${node.parent} FROM ${node.table} WHERE id = ?) ORDER BY sort_order, id`
  ).all(id) as { id: string; sort_order: number }[];
  const from = rows.findIndex((r) => r.id === id), to = from + step;
  if (from < 0 || to < 0 || to >= rows.length) return;
  [rows[from], rows[to]] = [rows[to], rows[from]];
  // Renumber from 0, so older rows sharing the same number sort properly too.
  for (const [i, r] of rows.entries()) {
    if (Number(r.sort_order) !== i) await db.prepare(`UPDATE ${node.table} SET sort_order = ? WHERE id = ?`).run(i, r.id);
  }
  revalidateSyllabus(String(formData.get("courseId") ?? ""));
  revalidatePath("/");
}

export async function deleteSyllabusNodeAction(formData: FormData) {
  const user = await requireRole(["admin", "teacher"]);
  const courseId = String(formData.get("courseId") ?? "");
  const kind = String(formData.get("kind") ?? "");
  const id = String(formData.get("id") ?? "");
  const node = SYLLABUS_NODES[kind];
  if (!node || !id) return;

  const row = await db.prepare(`SELECT title FROM ${node.table} WHERE id = ?`).get(id) as { title: string } | undefined;
  if (!row) return;
  // Children cascade via the schema's ON DELETE CASCADE.
  await db.prepare(`DELETE FROM ${node.table} WHERE id = ?`).run(id);
  await logAudit(user, `Deleted ${{ module: "subject from course", chapter: "chapter", lesson: "topic" }[kind]}`, row.title);
  revalidateSyllabus(courseId);
  revalidatePath("/");
}

/** Put a student into a batch by hand (admin-side counterpart of checkout). */
export async function enrollBatchStudentAction(formData: FormData) {
  const admin = await requireAdmin();
  const batchId = String(formData.get("batchId") ?? "");
  const userId = String(formData.get("userId") ?? "");
  if (!batchId || !userId) return;

  const batch = await db.prepare(
    "SELECT id, name, course_id, fee FROM batches WHERE id = ?"
  ).get(batchId) as { id: string; name: string; course_id: string | null; fee: number } | undefined;
  if (!batch) return;

  const already = await db.prepare(
    "SELECT 1 FROM batch_enrollments WHERE batch_id = ? AND user_id = ?"
  ).get(batchId, userId);
  if (already) return;

  await db.prepare(
    "INSERT INTO batch_enrollments (id, batch_id, user_id, enrolled_by, amount, status) VALUES (?, ?, ?, ?, 0, 'active')"
  ).run(newId(), batchId, userId, admin.id);
  await db.prepare("UPDATE batches SET filled = filled + 1 WHERE id = ?").run(batchId);

  // Access is gated on the course, so joining a batch grants the course too.
  if (batch.course_id) {
    await db.prepare(
      "INSERT INTO enrollments (user_id, course_id) VALUES (?, ?) ON CONFLICT DO NOTHING"
    ).run(userId, batch.course_id);
  }

  await notify(userId, "announcement", "Added to a batch", `You've been enrolled in ${batch.name}.`);
  await logAudit(admin, "Enrolled student in batch", batch.name);
  revalidatePath(`/admin/batches/${batchId}/enrollments`);
  revalidatePath("/admin/batches");
  revalidatePath("/");
}

/** Remove a student from a batch. Their course access is left untouched. */
export async function unenrollBatchStudentAction(formData: FormData) {
  const admin = await requireAdmin();
  const batchId = String(formData.get("batchId") ?? "");
  const userId = String(formData.get("userId") ?? "");
  if (!batchId || !userId) return;

  const removed = await db.prepare(
    "DELETE FROM batch_enrollments WHERE batch_id = ? AND user_id = ?"
  ).run(batchId, userId);
  if (removed.changes > 0) {
    await db.prepare("UPDATE batches SET filled = GREATEST(filled - 1, 0) WHERE id = ?").run(batchId);
    await logAudit(admin, "Removed student from batch", batchId);
  }

  revalidatePath(`/admin/batches/${batchId}/enrollments`);
  revalidatePath("/admin/batches");
}

/** Remove a parent's access to one student (the parent account stays). */
export async function unlinkParentAction(formData: FormData) {
  const admin = await requireAdmin();
  const parentId = String(formData.get("parentId") ?? "");
  const studentId = String(formData.get("studentId") ?? "");
  const r = await db.prepare("DELETE FROM guardian_links WHERE guardian_id = ? AND student_id = ?").run(parentId, studentId);
  if (r.changes) await logAudit(admin, "Unlinked parent from student", `${parentId} → ${studentId}`);
  revalidatePath("/admin", "layout");
}
