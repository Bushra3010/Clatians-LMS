"use server";

import { revalidatePath } from "next/cache";
import { db } from "./db";
import { requireAdmin } from "./auth";
import { logAudit } from "./audit";
import { createKbDoc, updateKbDoc, backfillEmbeddings, type KbDocInput } from "./knowledge";
import { CLAT_SUBJECTS } from "./subjects";

const SUBJECTS = CLAT_SUBJECTS.map((s) => s.name);

function readDoc(formData: FormData): KbDocInput | null {
  const title = String(formData.get("title") ?? "").trim().slice(0, 200);
  const body = String(formData.get("body") ?? "").trim();
  if (!title || !body) return null;
  const picked = String(formData.get("subject") ?? "").trim();
  return {
    title,
    body: body.slice(0, 200_000),
    courseId: String(formData.get("courseId") ?? "") || null,
    subject: SUBJECTS.includes(picked) ? picked : "",
    topic: String(formData.get("topic") ?? "").trim().slice(0, 150),
  };
}

/** Add a knowledge-base document (admin). */
export async function addKbDocAction(formData: FormData) {
  const admin = await requireAdmin();
  const doc = readDoc(formData);
  if (!doc) return;
  if (doc.courseId && !(await db.prepare("SELECT 1 FROM courses WHERE id = ?").get(doc.courseId))) doc.courseId = null;
  await createKbDoc(doc, admin.id);
  await logAudit(admin, "Added knowledge-base doc", doc.title);
  revalidatePath("/admin/knowledge");
}

export async function editKbDocAction(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("docId") ?? "");
  const doc = readDoc(formData);
  if (!id || !doc) return;
  await updateKbDoc(id, doc, String(formData.get("status") ?? "active"));
  await logAudit(admin, "Edited knowledge-base doc", doc.title);
  revalidatePath("/admin/knowledge");
}

export async function setKbDocStatusAction(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("docId") ?? "");
  const status = formData.get("status") === "hidden" ? "hidden" : "active";
  await db.prepare("UPDATE kb_docs SET status = ? WHERE id = ?").run(status, id);
  revalidatePath("/admin/knowledge");
}

export async function deleteKbDocAction(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("docId") ?? "");
  const row = await db.prepare("SELECT title FROM kb_docs WHERE id = ?").get(id) as { title: string } | undefined;
  await db.prepare("DELETE FROM kb_docs WHERE id = ?").run(id);
  if (row) await logAudit(admin, "Deleted knowledge-base doc", row.title);
  revalidatePath("/admin/knowledge");
}

/** Build meaning vectors for notes added before the AI key was set. */
export async function reindexKbAction() {
  await requireAdmin();
  await backfillEmbeddings();
  revalidatePath("/admin/knowledge");
}
