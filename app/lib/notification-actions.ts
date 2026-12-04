"use server";

import { revalidatePath } from "next/cache";
import { db, newId } from "./db";
import { requireRole, auth } from "./auth";
import { notifyMany } from "./notify";
import { logAudit } from "./audit";

/** Student (or parent) marks all their notifications as read (called when the inbox opens). */
export async function markNotificationsReadAction() {
  const user = await auth();
  if (!user) return;
  await db.prepare("UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0").run(user.id);
  revalidatePath(user.role === "parent" ? "/parent" : "/", "layout");
}

/** Admin broadcasts an announcement to all students, or one batch. */
export async function broadcastAnnouncementAction(formData: FormData) {
  const admin = await requireRole(["admin"]);
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  const courseId = String(formData.get("courseId") ?? "");
  if (!title) return;

  // Audience: all students, one batch, all parents or all teachers.
  const byRole = (role: string) => db.prepare("SELECT id FROM users WHERE role = ? AND status = 'active'").all(role) as Promise<{ id: string }[]>;
  const special: Record<string, [string, string]> = { __parents: ["parent", "All parents"], __teachers: ["teacher", "All teachers"] };
  const recipients = special[courseId]
    ? (await byRole(special[courseId][0])).map((r) => r.id)
    : courseId
      ? (await db.prepare("SELECT user_id FROM enrollments WHERE course_id = ?").all(courseId) as { user_id: string }[]).map((r) => r.user_id)
      : (await byRole("student")).map((r) => r.id);

  await notifyMany(recipients, "announcement", title, body);

  // Record the broadcast so admins have a history.
  let audience = special[courseId]?.[1] ?? "All students";
  if (courseId && !special[courseId]) {
    const c = await db.prepare("SELECT name FROM courses WHERE id = ?").get(courseId) as { name: string } | undefined;
    audience = c?.name ? `${c.name} only` : "One batch";
  }
  await db.prepare(
    "INSERT INTO announcements (id, title, body, course_id, audience, recipients, sent_by) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(newId(), title, body, courseId && !special[courseId] ? courseId : null, audience, recipients.length, admin.id);

  await logAudit(admin, "Sent announcement", `${title} → ${recipients.length} student(s)`);
  revalidatePath("/admin/announcements");
  revalidatePath("/");
}

/** Edit a sent announcement — the change also reaches every inbox it went to. */
export async function editAnnouncementAction(formData: FormData) {
  const admin = await requireRole(["admin"]);
  const id = String(formData.get("announcementId") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  if (!id || !title) return;
  const old = await db.prepare("SELECT title, body FROM announcements WHERE id = ?").get(id) as { title: string; body: string } | undefined;
  if (!old) return;
  await db.prepare("UPDATE announcements SET title = ?, body = ? WHERE id = ?").run(title, body, id);
  await db.prepare("UPDATE notifications SET title = ?, body = ? WHERE type = 'announcement' AND title = ? AND body = ?").run(title, body, old.title, old.body);
  await logAudit(admin, "Edited announcement", title);
  revalidatePath("/admin/announcements");
  revalidatePath("/", "layout");
}

/** Delete an announcement and take it out of every inbox. */
export async function deleteAnnouncementAction(formData: FormData) {
  const admin = await requireRole(["admin"]);
  const id = String(formData.get("announcementId") ?? "");
  const old = await db.prepare("SELECT title, body FROM announcements WHERE id = ?").get(id) as { title: string; body: string } | undefined;
  if (!old) return;
  await db.prepare("DELETE FROM announcements WHERE id = ?").run(id);
  await db.prepare("DELETE FROM notifications WHERE type = 'announcement' AND title = ? AND body = ?").run(old.title, old.body);
  await logAudit(admin, "Deleted announcement", old.title);
  revalidatePath("/admin/announcements");
  revalidatePath("/", "layout");
}
