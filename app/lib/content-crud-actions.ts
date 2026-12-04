"use server";

import { revalidatePath } from "next/cache";
import { db, newId } from "./db";
import { requireRole } from "./auth";
import { saveUpload } from "./upload";
import { isOurFileUrl } from "./storage";
import { CLAT_SUBJECTS } from "./subjects";
import { logAudit } from "./audit";
import { notify } from "./notify";

const TYPES = ["video", "notes", "practice", "current-affairs"];
const SUBJECTS = CLAT_SUBJECTS.map((s) => s.name);
const STATUSES = ["pending", "approved", "rejected"];

function refresh() {
  for (const p of ["/admin/content", "/admin", "/teacher/content", "/teacher", "/"]) revalidatePath(p);
}

/**
 * Create or edit study material (videos, notes, practice, current affairs).
 * Admin: creates live content, edits / re-statuses anything.
 * Teacher: edits only their own; an edit goes back for approval.
 * A file or link becomes the item itself; the formatted text is shown with
 * it (or is the item, when there's no file or link).
 */
export async function saveContentAction(formData: FormData) {
  const user = await requireRole(["teacher", "admin"]);
  const id = String(formData.get("contentId") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const type = String(formData.get("type") ?? "");
  if (!title || !TYPES.includes(type)) return;

  const picked = String(formData.get("subject") ?? "").trim();
  const subject = SUBJECTS.includes(picked) ? picked : "";
  const topic = String(formData.get("topic") ?? "").trim().slice(0, 120);
  const courseId = String(formData.get("courseId") ?? "") || null;
  const text = String(formData.get("text") ?? "").trim();
  let link = String(formData.get("link") ?? "").trim();
  if (link && !/^https?:\/\//i.test(link)) link = "";

  const fileUrl = String(formData.get("fileUrl") ?? "").trim();
  const file = formData.get("file");
  if (fileUrl && isOurFileUrl(fileUrl)) link = fileUrl;
  else if (file instanceof File && file.size > 0) link = (await saveUpload(file)) ?? link;

  const body = link || text;
  const description = link ? text : "";

  if (id) {
    const row = await db.prepare("SELECT author_id, status FROM content WHERE id = ?").get(id) as { author_id: string | null; status: string } | undefined;
    if (!row) return;
    if (user.role !== "admin" && row.author_id !== user.id) return;
    const wanted = String(formData.get("status") ?? "");
    const status = user.role === "admin" ? (STATUSES.includes(wanted) ? wanted : row.status) : "pending";
    await db.prepare(
      `UPDATE content SET title = ?, type = ?, body = ?, description = ?, subject = ?, topic = ?, course_id = ?, status = ? WHERE id = ?`
    ).run(title, type, body, description, subject, topic, courseId, status, id);
    await logAudit(user, "Edited content", title);
  } else {
    const status = user.role === "admin" ? "approved" : "pending";
    await db.prepare(
      `INSERT INTO content (id, title, type, body, description, subject, topic, status, author_id, course_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(newId(), title, type, body, description, subject, topic, status, user.id, courseId);
    await logAudit(user, "Added content", title);
  }
  refresh();
}

/** Delete material. Admin: anything. Teacher: their own. */
export async function deleteAnyContentAction(formData: FormData) {
  const user = await requireRole(["teacher", "admin"]);
  const id = String(formData.get("contentId") ?? "");
  const row = await db.prepare("SELECT title, author_id FROM content WHERE id = ?").get(id) as { title: string; author_id: string | null } | undefined;
  if (!row) return;
  if (user.role !== "admin" && row.author_id !== user.id) return;
  await db.prepare("DELETE FROM content WHERE id = ?").run(id);
  await logAudit(user, "Deleted content", row.title);
  if (user.role === "admin" && row.author_id && row.author_id !== user.id) {
    await notify(row.author_id, "content", "Content removed", `“${row.title}” was removed by the admin.`);
  }
  refresh();
}
