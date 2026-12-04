"use server";

import { revalidatePath } from "next/cache";
import { db, newId } from "./db";
import { requireRole } from "./auth";
import { notify, notifyMany } from "./notify";
import { logAudit } from "./audit";
import { datetimeLocalToUtcISO } from "./dates";

const STATUSES = ["scheduled", "live", "ended", "cancelled"];

type ClassRow = {
  id: string;
  teacher_id: string | null;
  join_url: string;
};

/**
 * Schedule a live class. Teachers create classes for themselves; admins may
 * assign any teacher via the `teacherId` field.
 */
export async function createClassAction(formData: FormData) {
  const user = await requireRole(["teacher", "admin"]);

  const title = String(formData.get("title") ?? "").trim();
  const subject = String(formData.get("subject") ?? "").trim();
  const courseId = String(formData.get("courseId") ?? "") || null;
  const startAt = String(formData.get("startAt") ?? "").trim();
  const duration = Number(formData.get("duration") ?? 60) || 60;
  const joinUrl = String(formData.get("joinUrl") ?? "").trim();

  // Teachers can only schedule as themselves; admins pick the faculty.
  const teacherId =
    user.role === "admin"
      ? String(formData.get("teacherId") ?? "") || user.id
      : user.id;

  if (!title || !startAt) return;

  // Recurring: "weekly" creates N classes at 7-day intervals.
  const repeat = String(formData.get("repeat") ?? "none");
  const occurrences = Math.min(12, Math.max(1, Math.round(Number(formData.get("occurrences") ?? 1) || 1)));
  const count = repeat === "weekly" ? occurrences : 1;

  const base = new Date(datetimeLocalToUtcISO(startAt)); // datetime-local is IST wall-clock
  const insert = await db.prepare(
    `INSERT INTO live_classes
       (id, title, subject, course_id, teacher_id, start_at, duration_min, join_url, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'scheduled')`
  );
  for (let i = 0; i < count; i++) {
    const d = new Date(base);
    d.setDate(d.getDate() + 7 * i);
    await insert.run(newId(), title, subject, courseId, teacherId, d.toISOString(), duration, joinUrl);
  }

  // Notify the batch's students that class(es) were scheduled.
  if (courseId) {
    const students = (await db.prepare("SELECT user_id FROM enrollments WHERE course_id = ?").all(courseId) as { user_id: string }[]).map((r) => r.user_id);
    const label = count > 1 ? `${count} sessions of ${title}` : `${title}${subject ? ` (${subject})` : ""}`;
    await notifyMany(students, "class", "New live class scheduled", `${label} added to your timetable.`);
  }

  await logAudit(user, count > 1 ? "Scheduled recurring class" : "Scheduled class", `${title}${count > 1 ? ` ×${count}` : ""}`);
  revalidatePath("/teacher/classes");
  revalidatePath("/admin/classes");
  revalidatePath("/");
}

/** Edit / reschedule a scheduled class. */
export async function editClassAction(formData: FormData) {
  const user = await requireRole(["teacher", "admin"]);
  const classId = String(formData.get("classId") ?? "");
  if (!await assertOwnerOrAdmin(classId, user.id, user.role)) return;

  const cls = await db
    .prepare("SELECT status, course_id, start_at FROM live_classes WHERE id = ?")
    .get(classId) as { status: string; course_id: string | null; start_at: string } | undefined;
  // Teachers reschedule upcoming classes; admins can correct any class.
  if (!cls || (user.role !== "admin" && cls.status !== "scheduled")) return;

  const title = String(formData.get("title") ?? "").trim();
  const subject = String(formData.get("subject") ?? "").trim();
  const courseId = String(formData.get("courseId") ?? "") || null;
  const startAt = String(formData.get("startAt") ?? "").trim();
  const duration = Math.max(15, Math.round(Number(formData.get("duration") ?? 60) || 60));
  const joinUrl = String(formData.get("joinUrl") ?? "").trim();
  if (!title || !startAt) return;

  const iso = datetimeLocalToUtcISO(startAt);
  await db.prepare(
    "UPDATE live_classes SET title = ?, subject = ?, course_id = ?, start_at = ?, duration_min = ?, join_url = ? WHERE id = ?"
  ).run(title, subject, courseId, iso, duration, joinUrl, classId);

  // Admin-only extras: who teaches it, its status, the recording and class notes.
  if (user.role === "admin") {
    const teacherId = String(formData.get("teacherId") ?? "");
    if (teacherId && await db.prepare("SELECT 1 FROM users WHERE id = ? AND role IN ('teacher','admin')").get(teacherId)) {
      await db.prepare("UPDATE live_classes SET teacher_id = ? WHERE id = ?").run(teacherId, classId);
    }
    const status = String(formData.get("status") ?? "");
    if (STATUSES.includes(status)) await db.prepare("UPDATE live_classes SET status = ? WHERE id = ?").run(status, classId);
  }
  if (formData.has("recordingUrl")) {
    await db.prepare("UPDATE live_classes SET recording_url = ? WHERE id = ?").run(String(formData.get("recordingUrl") ?? "").trim(), classId);
  }
  if (formData.has("notes")) {
    await db.prepare("UPDATE live_classes SET notes = ? WHERE id = ?").run(String(formData.get("notes") ?? "").trim(), classId);
  }

  // Tell the batch if the class moved.
  if (cls.course_id && iso !== cls.start_at) {
    const students = (await db.prepare("SELECT user_id FROM enrollments WHERE course_id = ?").all(cls.course_id) as { user_id: string }[]).map((r) => r.user_id);
    await notifyMany(students, "class", "Class rescheduled", `${title} has been updated on your timetable.`);
  }

  await logAudit(user, "Edited class", title);
  revalidatePath("/teacher/classes");
  revalidatePath("/admin/classes");
  revalidatePath("/");
}

async function assertOwnerOrAdmin(classId: string, userId: string, role: string): Promise<ClassRow | null> {
  const row = await db
    .prepare("SELECT id, teacher_id, join_url FROM live_classes WHERE id = ?")
    .get(classId) as ClassRow | undefined;
  if (!row) return null;
  if (role !== "admin" && row.teacher_id !== userId) return null;
  return row;
}

/** Start / end / cancel a class. */
export async function setClassStatusAction(formData: FormData) {
  const user = await requireRole(["teacher", "admin"]);
  const classId = String(formData.get("classId") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!STATUSES.includes(status)) return;
  if (!await assertOwnerOrAdmin(classId, user.id, user.role)) return;

  const cls = await db.prepare("SELECT title, course_id FROM live_classes WHERE id = ?").get(classId) as { title: string; course_id: string | null } | undefined;
  await db.prepare("UPDATE live_classes SET status = ? WHERE id = ?").run(status, classId);
  await logAudit(user, `Class ${status}`, cls?.title ?? classId);

  // Keep the batch in the loop when a class is cancelled or goes live.
  if (cls?.course_id && (status === "cancelled" || status === "live")) {
    const students = (await db.prepare("SELECT user_id FROM enrollments WHERE course_id = ?").all(cls.course_id) as { user_id: string }[]).map((r) => r.user_id);
    if (status === "cancelled") {
      await notifyMany(students, "class", "Class cancelled", `“${cls.title}” has been cancelled.`);
    } else {
      await notifyMany(students, "class", "Class is live now", `“${cls.title}” has started — tap Live Classes to join.`);
    }
  }

  revalidatePath("/teacher/classes");
  revalidatePath("/admin/classes");
  revalidatePath("/");
}

/** Attach a recording link + notes after a class ends. */
export async function saveRecordingAction(formData: FormData) {
  const user = await requireRole(["teacher", "admin"]);
  const classId = String(formData.get("classId") ?? "");
  const recordingUrl = String(formData.get("recordingUrl") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  if (!await assertOwnerOrAdmin(classId, user.id, user.role)) return;

  await db.prepare(
    "UPDATE live_classes SET recording_url = ?, notes = ?, status = 'ended' WHERE id = ?"
  ).run(recordingUrl, notes, classId);

  revalidatePath("/teacher/classes");
  revalidatePath("/admin/classes");
  revalidatePath("/");
}

/** Delete a class (owner or admin). */
export async function deleteClassAction(formData: FormData) {
  const user = await requireRole(["teacher", "admin"]);
  const classId = String(formData.get("classId") ?? "");
  if (!await assertOwnerOrAdmin(classId, user.id, user.role)) return;

  await db.prepare("DELETE FROM live_classes WHERE id = ?").run(classId);

  revalidatePath("/teacher/classes");
  revalidatePath("/admin/classes");
  revalidatePath("/");
}

/**
 * Manually mark a student present or absent for a class (for offline classes,
 * or attendees who didn't tap Join). "Present" adds an attendance row; "absent"
 * removes it. Teacher must own the class (admins may mark any).
 */
export async function setAttendanceAction(formData: FormData) {
  const user = await requireRole(["teacher", "admin"]);
  const classId = String(formData.get("classId") ?? "");
  const userId = String(formData.get("userId") ?? "");
  const present = String(formData.get("present") ?? "") === "1";
  if (!classId || !userId) return;
  if (!await assertOwnerOrAdmin(classId, user.id, user.role)) return;

  if (present) {
    await db.prepare("INSERT INTO class_attendance (class_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING").run(classId, userId);
  } else {
    await db.prepare("DELETE FROM class_attendance WHERE class_id = ? AND user_id = ?").run(classId, userId);
  }

  revalidatePath("/teacher/classes");
  revalidatePath("/teacher/attendance");
  revalidatePath("/admin/attendance");
  revalidatePath("/");
}

/**
 * Nudge a student whose attendance is low. In-app for now; a parent SMS/email
 * would fan out from the same await notify() call once a provider is connected.
 */
export async function sendAttendanceReminderAction(formData: FormData) {
  await requireRole(["teacher", "admin"]);
  const userId = String(formData.get("userId") ?? "");
  const batch = String(formData.get("batch") ?? "your batch");
  const pct = String(formData.get("pct") ?? "");
  if (!userId) return;

  await notify(userId, "class", "Attendance reminder",
    `Your attendance in ${batch} is ${pct}%. Please join upcoming live classes to stay on track.`);

  revalidatePath("/admin/attendance");
  revalidatePath("/teacher/attendance");
}

/**
 * A student joins a class. Attendance is recorded only while the class is
 * actually live, and only for students in the class's batch — opening a
 * scheduled class early, or a recording later, doesn't count. The client then
 * opens the embedded YouTube player in-app. Callable as `joinClassAction(id)`.
 */
export async function joinClassAction(classId: string): Promise<{ attended: boolean }> {
  const user = await requireRole(["student", "teacher", "admin"]);
  const cls = await db.prepare("SELECT id, status, course_id FROM live_classes WHERE id = ?")
    .get(classId) as { id: string; status: string; course_id: string | null } | undefined;
  if (!cls || cls.status !== "live") return { attended: false };
  if (user.role === "student" && cls.course_id) {
    const enrolled = await db.prepare("SELECT 1 FROM enrollments WHERE user_id = ? AND course_id = ?").get(user.id, cls.course_id);
    if (!enrolled) return { attended: false };
  }

  await db.prepare(
    "INSERT INTO class_attendance (class_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING"
  ).run(cls.id, user.id);

  revalidatePath("/");
  revalidatePath("/teacher/classes");
  return { attended: true };
}
