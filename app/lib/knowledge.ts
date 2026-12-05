import "server-only";
import { db, newId } from "./db";
import { embedTexts, aiConfigured } from "./ai";

/**
 * The CLATians knowledge base the AI answers from. The admin files documents
 * by course (or "all courses") and CLAT subject; each is split into short
 * passages that Postgres full-text search can rank. Before any AI call, the
 * most relevant passages for that student's course and subject are added to
 * the prompt with an instruction to answer from them first.
 */

const CHUNK = 1100; // characters per passage — small enough to rank well, big enough to keep context

/** Split text into ~CHUNK-sized passages on paragraph, then sentence, boundaries. */
export function chunkText(text: string): string[] {
  const paras = text.replace(/\r\n/g, "\n").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const out: string[] = [];
  let cur = "";
  const push = () => { if (cur.trim()) out.push(cur.trim()); cur = ""; };
  for (const p of paras) {
    if ((cur + "\n\n" + p).length <= CHUNK) { cur = cur ? `${cur}\n\n${p}` : p; continue; }
    push();
    if (p.length <= CHUNK) { cur = p; continue; }
    // A very long paragraph: split by sentences.
    for (const sentence of p.split(/(?<=[.!?])\s+/)) {
      if ((cur + " " + sentence).length > CHUNK) push();
      cur = cur ? `${cur} ${sentence}` : sentence;
    }
  }
  push();
  return out;
}

export type KbDocInput = { title: string; courseId: string | null; subject: string; topic: string; body: string };

async function writeChunks(docId: string, doc: KbDocInput) {
  await db.prepare("DELETE FROM kb_chunks WHERE doc_id = ?").run(docId);
  // The title, subject and topic go into every passage so searches on them match too.
  const head = [doc.title, doc.subject, doc.topic].filter(Boolean).join(" · ");
  const parts = chunkText(doc.body).map((p) => `${head}\n${p}`);
  const vecs = await embedTexts(parts, "RETRIEVAL_DOCUMENT");
  for (let i = 0; i < parts.length; i++) {
    await db.prepare("INSERT INTO kb_chunks (id, doc_id, idx, content, embedding) VALUES (?, ?, ?, ?, ?)")
      .run(newId(), docId, i, parts[i], vecs?.[i] ? JSON.stringify(vecs[i]) : "");
  }
  return parts.length;
}

export async function createKbDoc(doc: KbDocInput, userId: string): Promise<string> {
  const id = newId();
  await db.prepare(
    "INSERT INTO kb_docs (id, title, course_id, subject, topic, body, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(id, doc.title, doc.courseId, doc.subject, doc.topic, doc.body, userId);
  await writeChunks(id, doc);
  return id;
}

export async function updateKbDoc(id: string, doc: KbDocInput, status: string): Promise<void> {
  await db.prepare(
    `UPDATE kb_docs SET title = ?, course_id = ?, subject = ?, topic = ?, body = ?, status = ?,
       updated_at = to_char((now() at time zone 'utc'), 'YYYY-MM-DD HH24:MI:SS') WHERE id = ?`
  ).run(doc.title, doc.courseId, doc.subject, doc.topic, doc.body, status === "hidden" ? "hidden" : "active", id);
  await writeChunks(id, doc);
}

export type KbHit = { title: string; subject: string; topic: string; content: string };

/** Add meaning vectors to passages saved before the AI key was set. Returns how many were done. */
export async function backfillEmbeddings(limit = 400): Promise<number> {
  if (!aiConfigured()) return 0;
  const rows = await db.prepare("SELECT id, content FROM kb_chunks WHERE embedding = '' LIMIT ?").all(limit) as { id: string; content: string }[];
  if (!rows.length) return 0;
  const vecs = await embedTexts(rows.map((r) => r.content), "RETRIEVAL_DOCUMENT");
  if (!vecs) return 0;
  for (let i = 0; i < rows.length; i++) await db.prepare("UPDATE kb_chunks SET embedding = ? WHERE id = ?").run(JSON.stringify(vecs[i]), rows[i].id);
  return rows.length;
}

function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length && i < b.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/**
 * The passages most relevant to `query`, limited to the student's course
 * (plus documents for all courses), and preferring the given subject.
 */
export async function searchKnowledge(query: string, scope: { courseIds?: string[]; subject?: string } = {}, limit = 6): Promise<KbHit[]> {
  const q = query.replace(/[^\p{L}\p{N}\s'-]/gu, " ").trim().slice(0, 400);
  if (!q) return [];
  const courses = (scope.courseIds ?? []).filter(Boolean);
  const courseFilter = courses.length ? `(d.course_id IS NULL OR d.course_id IN (${courses.map(() => "?").join(", ")}))` : "TRUE";
  const subject = (scope.subject ?? "").trim();
  try {
    // OR the words together so partial matches still rank; same-subject docs get a boost.
    const terms = q.split(/\s+/).filter((w) => w.length > 2).slice(0, 25).join(" OR ") || q;
    const rows = await db.prepare(
      `SELECT d.title, d.subject, d.topic, c.content,
              ts_rank(c.tsv, websearch_to_tsquery('english', ?)) * (CASE WHEN ? <> '' AND d.subject = ? THEN 1.6 ELSE 1 END) AS score
       FROM kb_chunks c JOIN kb_docs d ON d.id = c.doc_id
       WHERE d.status = 'active' AND ${courseFilter} AND c.tsv @@ websearch_to_tsquery('english', ?)
       ORDER BY score DESC LIMIT ?`
    ).all(terms, subject, subject, ...courses, terms, limit) as (KbHit & { score: number })[];
    const wordHits = rows.map(({ title, subject: s, topic, content }) => ({ title, subject: s, topic, content }));

    // Meaning search (when the AI key is set): catches the same idea in different words.
    const qv = (await embedTexts([q], "RETRIEVAL_QUERY"))?.[0];
    if (!qv) return wordHits;
    const pool = await db.prepare(
      `SELECT d.title, d.subject, d.topic, c.content, c.embedding
       FROM kb_chunks c JOIN kb_docs d ON d.id = c.doc_id
       WHERE d.status = 'active' AND ${courseFilter} AND c.embedding <> ''`
    ).all(...courses) as (KbHit & { embedding: string })[];
    const meaning = pool
      .map((r) => ({ hit: { title: r.title, subject: r.subject, topic: r.topic, content: r.content }, score: cosine(qv, JSON.parse(r.embedding) as number[]) + (subject && r.subject === subject ? 0.04 : 0) }))
      .filter((x) => x.score >= 0.55)
      .sort((a, b) => b.score - a.score);
    // Meaning matches first, then any word matches not already included.
    const seen = new Set<string>();
    const merged: KbHit[] = [];
    for (const h of [...meaning.map((m) => m.hit), ...wordHits]) {
      if (seen.has(h.content)) continue;
      seen.add(h.content); merged.push(h);
      if (merged.length >= limit) break;
    }
    return merged;
  } catch (e) {
    console.error("knowledge search failed", e);
    return [];
  }
}

/**
 * The knowledge-base block to add to an AI system prompt, or "" when nothing
 * relevant was found (the AI then answers from its general knowledge).
 */
export async function knowledgeContext(query: string, scope: { courseIds?: string[]; subject?: string } = {}): Promise<string> {
  const hits = await searchKnowledge(query, scope);
  if (!hits.length) return "";
  const blocks = hits.map((h, i) => `[KB ${i + 1}] ${h.title}${h.subject ? ` — ${h.subject}` : ""}${h.topic ? ` › ${h.topic}` : ""}\n${h.content}`).join("\n\n---\n\n");
  return `CLATIANS KNOWLEDGE BASE — official notes from CLATians faculty, relevant to this request:

${blocks}

How to use it: treat these notes as your primary source. Base your answer (or the questions you write) on them wherever they apply, keep their terminology and examples, and don't contradict them. Where the notes don't cover something, use your own knowledge, staying within CLAT preparation. Don't mention "KB" numbers to the student.`;
}

/** The courses a student is enrolled in (so the AI uses their batch's notes). */
export async function studentCourseIds(userId: string): Promise<string[]> {
  return (await db.prepare("SELECT course_id FROM enrollments WHERE user_id = ?").all(userId) as { course_id: string }[]).map((r) => r.course_id);
}
