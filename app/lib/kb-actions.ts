"use server";

import { revalidatePath } from "next/cache";
import { db, newId } from "./db";
import { requireAdmin } from "./auth";
import { logAudit } from "./audit";
import { createKbDoc, updateKbDoc, backfillEmbeddings, type KbDocInput, type KbKind } from "./knowledge";

const KINDS: KbKind[] = ["note", "question", "pyq"];

function refresh(subjectId?: string) {
  revalidatePath("/admin/knowledge");
  if (subjectId) revalidatePath(`/admin/knowledge/${subjectId}`);
}

// ── Subjects ────────────────────────────────────────────────────────────

export async function addKbSubjectAction(formData: FormData) {
  const admin = await requireAdmin();
  const name = String(formData.get("name") ?? "").trim().slice(0, 80);
  if (!name) return;
  if (await db.prepare("SELECT 1 FROM kb_subjects WHERE lower(name) = lower(?)").get(name)) return;
  const pos = (await db.prepare("SELECT COALESCE(MAX(position), 0) + 1 AS p FROM kb_subjects").get() as { p: number }).p;
  await db.prepare("INSERT INTO kb_subjects (id, name, position) VALUES (?, ?, ?)").run(newId(), name, pos);
  await logAudit(admin, "Added knowledge-base subject", name);
  refresh();
}

/** Rename a subject; its notes, questions and PYQs move with it. */
export async function renameKbSubjectAction(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("subjectId") ?? "");
  const name = String(formData.get("name") ?? "").trim().slice(0, 80);
  const row = await db.prepare("SELECT name FROM kb_subjects WHERE id = ?").get(id) as { name: string } | undefined;
  if (!row || !name || name === row.name) return;
  if (await db.prepare("SELECT 1 FROM kb_subjects WHERE lower(name) = lower(?) AND id <> ?").get(name, id)) return;
  await db.prepare("UPDATE kb_subjects SET name = ? WHERE id = ?").run(name, id);
  await db.prepare("UPDATE kb_docs SET subject = ? WHERE subject = ?").run(name, row.name);
  await logAudit(admin, "Renamed knowledge-base subject", `${row.name} → ${name}`);
  refresh(id);
}

/** Delete a subject with everything filed under it. */
export async function deleteKbSubjectAction(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("subjectId") ?? "");
  const row = await db.prepare("SELECT name FROM kb_subjects WHERE id = ?").get(id) as { name: string } | undefined;
  if (!row) return;
  await db.prepare("DELETE FROM kb_docs WHERE subject = ?").run(row.name);
  await db.prepare("DELETE FROM kb_subjects WHERE id = ?").run(id);
  await logAudit(admin, "Deleted knowledge-base subject", row.name);
  refresh();
}

// ── Notes, questions and PYQs ───────────────────────────────────────────

async function readDoc(formData: FormData): Promise<{ doc: KbDocInput; subjectId: string } | null> {
  const subjectId = String(formData.get("subjectId") ?? "");
  const kindRaw = String(formData.get("kind") ?? "note") as KbKind;
  const kind = KINDS.includes(kindRaw) ? kindRaw : "note";
  // PYQs are whole papers (all subjects together), filed only by year.
  const subject = kind === "pyq"
    ? { name: "" }
    : await db.prepare("SELECT name FROM kb_subjects WHERE id = ?").get(subjectId) as { name: string } | undefined;
  const title = String(formData.get("title") ?? "").trim().slice(0, 200);
  const body = String(formData.get("body") ?? "").trim();
  if (!subject || !title || !body) return null;
  const yearNum = Number(formData.get("year"));
  const year = kind === "pyq" && Number.isInteger(yearNum) && yearNum >= 2000 && yearNum <= 2100 ? yearNum : null;
  return {
    subjectId,
    doc: { title, body: body.slice(0, 200_000), courseId: null, subject: subject.name, topic: String(formData.get("topic") ?? "").trim().slice(0, 150), kind, year },
  };
}

export async function addKbDocAction(formData: FormData) {
  const admin = await requireAdmin();
  const r = await readDoc(formData);
  if (!r) return;
  await createKbDoc(r.doc, admin.id);
  await logAudit(admin, "Added to knowledge base", `${r.doc.subject || "PYQ"} · ${r.doc.title}`);
  refresh(r.subjectId);
}

export async function editKbDocAction(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("docId") ?? "");
  const r = await readDoc(formData);
  if (!id || !r) return;
  await updateKbDoc(id, r.doc, String(formData.get("status") ?? "active"));
  await logAudit(admin, "Edited knowledge base", `${r.doc.subject} · ${r.doc.title}`);
  refresh(r.subjectId);
}

export async function setKbDocStatusAction(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("docId") ?? "");
  const status = formData.get("status") === "hidden" ? "hidden" : "active";
  await db.prepare("UPDATE kb_docs SET status = ? WHERE id = ?").run(status, id);
  refresh(String(formData.get("subjectId") ?? ""));
}

export async function deleteKbDocAction(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("docId") ?? "");
  const row = await db.prepare("SELECT title FROM kb_docs WHERE id = ?").get(id) as { title: string } | undefined;
  await db.prepare("DELETE FROM kb_docs WHERE id = ?").run(id);
  if (row) await logAudit(admin, "Deleted from knowledge base", row.title);
  refresh(String(formData.get("subjectId") ?? ""));
}

/** Build meaning vectors for material added before the AI key was set. */
export async function reindexKbAction() {
  await requireAdmin();
  await backfillEmbeddings();
  refresh();
}
