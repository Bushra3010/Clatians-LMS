"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, newId } from "./db";
import { requireAdmin } from "./auth";
import { logAudit } from "./audit";
import { createKbDoc, updateKbDoc, backfillEmbeddings, type IndexStep, type KbDocInput, type KbKind } from "./knowledge";
import { isOurFileUrl } from "./storage";
import { saveUpload } from "./upload";
import { pdfToText } from "./pdf-text";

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

// ── Notes, questions and PYQs (each an uploaded PDF) ───────────────────

type Pdf = { fileUrl: string; fileName: string; bytes: Uint8Array };

/** The PDF sent with the form: uploaded straight to storage (its URL), or posted inline (local dev). */
async function readPdf(formData: FormData): Promise<Pdf | null> {
  const url = String(formData.get("fileUrl") ?? "");
  const nameFromUrl = String(formData.get("fileUrlName") ?? "") || url.split("/").pop() || "document.pdf";
  if (url && isOurFileUrl(url)) {
    if (!/\.pdf$/i.test(nameFromUrl) && !/\.pdf$/i.test(url)) return null;
    const res = await fetch(url, { signal: AbortSignal.timeout(60_000) }).catch(() => null);
    if (!res?.ok) return null;
    return { fileUrl: url, fileName: nameFromUrl, bytes: new Uint8Array(await res.arrayBuffer()) };
  }
  const file = formData.get("file");
  if (file instanceof File && file.size > 0 && /\.pdf$/i.test(file.name)) {
    const saved = await saveUpload(file);
    if (!saved) return null;
    return { fileUrl: saved, fileName: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
  }
  return null;
}

async function readDoc(formData: FormData, existing?: KbDocInput): Promise<{ doc: KbDocInput; subjectId: string } | null> {
  const subjectId = String(formData.get("subjectId") ?? "");
  const kindRaw = String(formData.get("kind") ?? "note") as KbKind;
  const kind = KINDS.includes(kindRaw) ? kindRaw : "note";
  // PYQs are whole papers (all subjects together), filed by exam and year.
  const subject = kind === "pyq"
    ? { name: "" }
    : await db.prepare("SELECT name FROM kb_subjects WHERE id = ?").get(subjectId) as { name: string } | undefined;
  if (!subject) return null;

  const yearNum = Number(formData.get("year"));
  const year = kind === "pyq" && Number.isInteger(yearNum) && yearNum >= 2000 && yearNum <= 2100 ? yearNum : null;
  const exam = kind === "pyq" ? String(formData.get("exam") ?? "").trim().slice(0, 60) : "";
  const part = String(formData.get("title") ?? "").trim().slice(0, 200);
  const title = kind === "pyq" ? [`${exam} ${year ?? ""}`.trim(), part].filter(Boolean).join(" — ") : part;
  if (!title || (kind === "pyq" && (!exam || !year))) return null;

  const pdf = await readPdf(formData);
  if (!pdf && !existing) return null; // a new entry needs its PDF
  let body = existing?.body ?? "", pages = existing?.pages ?? 0;
  if (pdf) {
    const read = await pdfToText(pdf.bytes, pdf.fileName);
    body = read.text.slice(0, 400_000);
    pages = read.pages;
  }
  return {
    subjectId,
    doc: {
      title, courseId: null, subject: subject.name, kind, year, exam, body, pages,
      topic: String(formData.get("topic") ?? "").trim().slice(0, 150),
      description: String(formData.get("description") ?? "").trim().slice(0, 4000),
      fileUrl: pdf?.fileUrl ?? existing?.fileUrl ?? "",
      fileName: pdf?.fileName ?? existing?.fileName ?? "",
    },
  };
}

/** Back to the page the form was on, with a message to show. */
function back(formData: FormData, msg: string): never {
  const subjectId = String(formData.get("subjectId") ?? "") || "pyq";
  const kind = String(formData.get("kind") ?? "note");
  redirect(`/admin/knowledge/${encodeURIComponent(subjectId)}?tab=${encodeURIComponent(kind)}&msg=${encodeURIComponent(msg)}`);
}

export async function addKbDocAction(formData: FormData) {
  const admin = await requireAdmin();
  const r = await readDoc(formData);
  if (!r) back(formData, String(formData.get("kind")) === "pyq" ? "missing-pyq" : "missing");
  await createKbDoc(r.doc, admin.id);
  await logAudit(admin, "Added to knowledge base", `${r.doc.subject || "PYQ"} · ${r.doc.title}`);
  refresh(r.subjectId);
  back(formData, r.doc.body ? "added" : "unreadable");
}

export async function editKbDocAction(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("docId") ?? "");
  const row = await db.prepare("SELECT body, pages, file_url, file_name FROM kb_docs WHERE id = ?").get(id) as { body: string; pages: number; file_url: string; file_name: string } | undefined;
  if (!row) return;
  const existing = { body: row.body, pages: row.pages, fileUrl: row.file_url, fileName: row.file_name } as KbDocInput;
  const r = await readDoc(formData, existing);
  if (!r) back(formData, "missing-edit");
  await updateKbDoc(id, r.doc, String(formData.get("status") ?? "active"));
  await logAudit(admin, "Edited knowledge base", `${r.doc.subject || "PYQ"} · ${r.doc.title}`);
  refresh(r.subjectId);
  back(formData, r.doc.body ? "saved" : "unreadable");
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

/**
 * One step of preparing passages for AI search. The admin page calls this
 * repeatedly (showing progress) until nothing is left.
 */
export async function reindexKbStepAction(): Promise<IndexStep> {
  await requireAdmin();
  const step = await backfillEmbeddings();
  if (step.left === 0) refresh();
  return step;
}
