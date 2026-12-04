"use server";

import { revalidatePath } from "next/cache";
import { db } from "./db";
import { requireRole } from "./auth";
import { notify } from "./notify";
import { logAudit } from "./audit";

/**
 * A student rates a class (1–5 stars, optional comment) once it has ended.
 * One review per student per class; sending again updates it. Only classes the
 * student could attend — their batch's, or a free class — can be reviewed.
 */
export async function submitClassReviewAction(classId: string, rating: number, comment = ""): Promise<{ ok: boolean; error?: string }> {
  const user = await requireRole(["student"]);
  const stars = Math.round(Number(rating));
  if (!(stars >= 1 && stars <= 5)) return { ok: false, error: "Pick 1 to 5 stars." };
  const text = String(comment ?? "").trim().slice(0, 1000);

  const cls = await db.prepare(
    "SELECT id, title, teacher_id, course_id, status, start_at, duration_min FROM live_classes WHERE id = ?"
  ).get(String(classId ?? "")) as { id: string; title: string; teacher_id: string | null; course_id: string | null; status: string; start_at: string; duration_min: number } | undefined;
  if (!cls) return { ok: false, error: "Class not found." };

  const ended = cls.status === "ended" || new Date(cls.start_at).getTime() + cls.duration_min * 60_000 < Date.now();
  if (!ended) return { ok: false, error: "You can review a class once it has ended." };
  if (cls.course_id) {
    const enrolled = await db.prepare("SELECT 1 FROM enrollments WHERE user_id = ? AND course_id = ?").get(user.id, cls.course_id);
    if (!enrolled) return { ok: false, error: "You can only review your own batch's classes." };
  }

  const first = !(await db.prepare("SELECT 1 FROM class_reviews WHERE class_id = ? AND user_id = ?").get(cls.id, user.id));
  await db.prepare(
    `INSERT INTO class_reviews (class_id, user_id, rating, comment) VALUES (?, ?, ?, ?)
     ON CONFLICT (class_id, user_id) DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment`
  ).run(cls.id, user.id, stars, text);

  // Let the teacher know about new feedback (not on edits).
  if (first && cls.teacher_id) {
    await notify(cls.teacher_id, "class", `New ${stars}★ review`, `"${cls.title}"${text ? ` — ${text.slice(0, 120)}` : ""}`);
  }
  revalidatePath("/");
  return { ok: true };
}

/** Admin removes a review (e.g. abusive or posted by mistake). */
export async function deleteClassReviewAction(formData: FormData) {
  const admin = await requireRole(["admin"]);
  const classId = String(formData.get("classId") ?? "");
  const userId = String(formData.get("userId") ?? "");
  await db.prepare("DELETE FROM class_reviews WHERE class_id = ? AND user_id = ?").run(classId, userId);
  await logAudit(admin, "Deleted class review", classId);
  revalidatePath("/admin/reviews");
  revalidatePath("/teacher/reviews");
}
