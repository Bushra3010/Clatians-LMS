import "server-only";
import { db, newId } from "./db";
import { embedTexts, embedBatch, isShortRateLimit, friendlyAiError, aiConfigured } from "./ai";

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

export type KbKind = "note" | "question" | "pyq";
export const KB_KINDS: { kind: KbKind; label: string }[] = [
  { kind: "note", label: "Notes" },
  { kind: "question", label: "Questions" },
  { kind: "pyq", label: "PYQ" },
];
export type KbDocInput = {
  title: string; courseId: string | null; subject: string; topic: string; kind: KbKind; year: number | null;
  /** The PDF's text (what the AI reads). */
  body: string;
  /** The admin's short description of the PDF. */
  description: string;
  fileUrl: string; fileName: string; pages: number;
  /** PYQ only: CLAT, AILET… */
  exam: string;
};

/** Exams offered for PYQs (the admin can type another). */
export const PYQ_EXAMS = ["CLAT", "AILET", "SLAT", "MH CET Law", "LSAT India", "CUET (Law)"];

/** How a document is labelled for the AI, e.g. "PYQ CLAT 2024" or "Practice questions". */
export function kindLabel(kind: string, year: number | null, exam = ""): string {
  if (kind === "pyq") return ["PYQ", exam, year].filter(Boolean).join(" ");
  if (kind === "question") return "Practice questions";
  return "Notes";
}

async function writeChunks(docId: string, doc: KbDocInput) {
  await db.prepare("DELETE FROM kb_chunks WHERE doc_id = ?").run(docId);
  // The title, subject and topic go into every passage so searches on them match too.
  const head = [kindLabel(doc.kind, doc.year, doc.exam), doc.subject, doc.title, doc.topic].filter(Boolean).join(" · ");
  const parts = chunkText([doc.description, doc.body].filter(Boolean).join("\n\n")).map((p) => `${head}\n${p}`);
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
    `INSERT INTO kb_docs (id, title, course_id, subject, topic, body, kind, year, description, file_url, file_name, pages, exam, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, doc.title, doc.courseId, doc.subject, doc.topic, doc.body, doc.kind, doc.year, doc.description, doc.fileUrl, doc.fileName, doc.pages, doc.exam, userId);
  await writeChunks(id, doc);
  return id;
}

export async function updateKbDoc(id: string, doc: KbDocInput, status: string): Promise<void> {
  await db.prepare(
    `UPDATE kb_docs SET title = ?, course_id = ?, subject = ?, topic = ?, body = ?, kind = ?, year = ?, status = ?,
       description = ?, file_url = ?, file_name = ?, pages = ?, exam = ?,
       updated_at = to_char((now() at time zone 'utc'), 'YYYY-MM-DD HH24:MI:SS') WHERE id = ?`
  ).run(doc.title, doc.courseId, doc.subject, doc.topic, doc.body, doc.kind, doc.year, status === "hidden" ? "hidden" : "active",
    doc.description, doc.fileUrl, doc.fileName, doc.pages, doc.exam, id);
  await writeChunks(id, doc);
}

export type KbHit = { title: string; subject: string; topic: string; content: string; kind: string; year: number | null; exam: string };

export type IndexStep = { done: number; left: number; error?: string; waitMs?: number };

const INDEX_BATCH = 25; // passages per AI call — small, so the free tier's per-minute token limit isn't hit in one go

/**
 * Add meaning vectors to passages that don't have them yet (saved before the
 * AI key was set, or when the AI was busy during an upload). Works in small
 * batches and saves each one, so progress is never lost; stops after
 * `budgetMs` so it fits in one server call. The admin page calls it again
 * until `left` is 0.
 */
export async function backfillEmbeddings(budgetMs = 40_000): Promise<IndexStep> {
  const remaining = async () => Number((await db.prepare("SELECT COUNT(*) AS n FROM kb_chunks WHERE embedding = ''").get() as { n: number }).n);
  if (!aiConfigured()) return { done: 0, left: await remaining(), error: "The AI is off until GEMINI_API_KEY is added in Vercel." };
  const start = Date.now();
  let done = 0;
  while (Date.now() - start < budgetMs) {
    const rows = await db.prepare("SELECT id, content FROM kb_chunks WHERE embedding = '' ORDER BY id LIMIT ?").all(INDEX_BATCH) as { id: string; content: string }[];
    if (!rows.length) break;
    let vecs: number[][];
    try {
      vecs = await embedBatch(rows.map((r) => r.content));
    } catch (err) {
      console.error("knowledge indexing failed", err);
      // Per-minute limit: hand back to the page, which waits and calls again.
      if (isShortRateLimit(err)) return { done, left: await remaining(), waitMs: 30_000 };
      return { done, left: await remaining(), error: friendlyAiError(err) };
    }
    await db.prepare(
      `UPDATE kb_chunks AS c SET embedding = v.e
       FROM (SELECT unnest(?::text[]) AS id, unnest(?::text[]) AS e) AS v WHERE c.id = v.id`
    ).run(rows.map((r) => r.id), vecs.map((v) => JSON.stringify(v)));
    done += rows.length;
  }
  return { done, left: await remaining() };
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
      `SELECT d.title, d.subject, d.topic, d.kind, d.year, d.exam, c.content,
              ts_rank(c.tsv, websearch_to_tsquery('english', ?)) * (CASE WHEN ? <> '' AND d.subject = ? THEN 1.6 ELSE 1 END) AS score
       FROM kb_chunks c JOIN kb_docs d ON d.id = c.doc_id
       WHERE d.status = 'active' AND ${courseFilter} AND c.tsv @@ websearch_to_tsquery('english', ?)
       ORDER BY score DESC LIMIT ?`
    ).all(terms, subject, subject, ...courses, terms, limit) as (KbHit & { score: number })[];
    const wordHits = rows.map(({ title, subject: s, topic, content, kind, year, exam }) => ({ title, subject: s, topic, content, kind, year, exam }));

    // Meaning search (when the AI key is set): catches the same idea in different words.
    const qv = (await embedTexts([q], "RETRIEVAL_QUERY"))?.[0];
    if (!qv) return wordHits;
    const pool = await db.prepare(
      `SELECT d.title, d.subject, d.topic, d.kind, d.year, d.exam, c.content, c.embedding
       FROM kb_chunks c JOIN kb_docs d ON d.id = c.doc_id
       WHERE d.status = 'active' AND ${courseFilter} AND c.embedding <> ''`
    ).all(...courses) as (KbHit & { embedding: string })[];
    const meaning = pool
      .map((r) => ({ hit: { title: r.title, subject: r.subject, topic: r.topic, content: r.content, kind: r.kind, year: r.year, exam: r.exam }, score: cosine(qv, JSON.parse(r.embedding) as number[]) + (subject && r.subject === subject ? 0.04 : 0) }))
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
 * Question examples for the AI to copy the real pattern from when it writes
 * questions: the subject's own practice questions, plus PYQ passages (PYQs are
 * whole papers, filed by year only) that match the topic — or, failing that,
 * passages from the latest papers.
 */
async function questionExamples(subject: string, query: string, limit = 4): Promise<KbHit[]> {
  const cols = "d.title, d.subject, d.topic, d.kind, d.year, d.exam, c.content";
  const own = subject ? (await db.prepare(
    `SELECT ${cols} FROM kb_docs d JOIN kb_chunks c ON c.doc_id = d.id AND c.idx = 0
     WHERE d.status = 'active' AND d.kind = 'question' AND lower(d.subject) = lower(?)
     ORDER BY d.updated_at DESC LIMIT 2`
  ).all(subject).catch(() => [])) as KbHit[] : [];
  const terms = `${subject} ${query}`.replace(/[^\p{L}\p{N}\s'-]/gu, " ").split(/\s+/).filter((w) => w.length > 2).slice(0, 25).join(" OR ");
  let pyq = terms ? (await db.prepare(
    `SELECT ${cols} FROM kb_docs d JOIN kb_chunks c ON c.doc_id = d.id
     WHERE d.status = 'active' AND d.kind = 'pyq' AND c.tsv @@ websearch_to_tsquery('english', ?)
     ORDER BY ts_rank(c.tsv, websearch_to_tsquery('english', ?)) DESC, d.year DESC NULLS LAST LIMIT ?`
  ).all(terms, terms, limit - own.length).catch(() => [])) as KbHit[] : [];
  if (!pyq.length) {
    pyq = (await db.prepare(
      `SELECT ${cols} FROM kb_docs d JOIN kb_chunks c ON c.doc_id = d.id
       WHERE d.status = 'active' AND d.kind = 'pyq' ORDER BY d.year DESC NULLS LAST, c.idx LIMIT 2`
    ).all().catch(() => [])) as KbHit[];
  }
  return [...own, ...pyq];
}

/**
 * The knowledge-base block to add to an AI system prompt. The CLATians
 * knowledge base is the AI's source: answers (tutor, explanations, doubt
 * drafts) come only from it, and when nothing relevant is found the AI says so
 * instead of answering from general knowledge. `examples` adds the subject's
 * PYQs / practice questions as style models — for features that write questions;
 * `answer` marks features that answer a student (tutor, explanations, doubts).
 */
export async function knowledgeContext(query: string, scope: { courseIds?: string[]; subject?: string } = {}, opts: { examples?: boolean; answer?: boolean } = {}): Promise<string> {
  const hits = await searchKnowledge(query, scope, 8);
  if (opts.examples) {
    const seen = new Set(hits.map((h) => h.content));
    for (const ex of await questionExamples(scope.subject ?? "", query)) if (!seen.has(ex.content)) hits.push(ex);
  }
  if (!hits.length) {
    // Writers (questions, vocab, digests) keep working from the general pattern; answers say it isn't covered.
    if (!opts.answer) return "";
    return `CLATIANS KNOWLEDGE BASE — nothing in CLATians faculty's material matched this request.

Answer only from the CLATians knowledge base. As nothing matched, don't answer from your own general knowledge: say in one or two friendly lines that this isn't covered in the CLATians study material yet, suggest asking it as a doubt to the faculty, and offer a related topic you can help with. Greetings, thanks and questions about how to use the app can be answered normally.`;
  }
  const blocks = hits.map((h) => `[${kindLabel(h.kind, h.year, h.exam)}] ${h.title}${h.subject ? ` — ${h.subject}` : ""}${h.topic ? ` › ${h.topic}` : ""}\n${h.content}`).join("\n\n---\n\n");
  return `CLATIANS KNOWLEDGE BASE — CLATians faculty's own material, relevant to this request. Each item is tagged [Notes], [Practice questions] or [PYQ <year>] (previous-year CLAT questions):

${blocks}

How to use it — this material is your only source:
- Answer only from this material. Facts, rules, explanations and examples must come from it; keep its terminology and don't contradict it. You may explain, simplify, translate and organise it, and do arithmetic or apply a given principle to given facts.
- If the material doesn't cover the question (or covers only part of it), answer the covered part and say plainly that the rest isn't in the CLATians study material yet — don't fill the gap from your own knowledge. Suggest asking it as a doubt to the faculty.
- [Practice questions] and [PYQ] show the real exam pattern. When writing questions, base them on this material and match the passage style, question format, option style and difficulty — write new questions rather than copying them, unless asked to reproduce a PYQ.
- When explaining an answer or a doubt, you may point to a similar PYQ ("this was asked in CLAT 2023").
- Don't mention these tags to the student unless citing a PYQ year.`;
}

/** The courses a student is enrolled in (so the AI uses their batch's notes). */
export async function studentCourseIds(userId: string): Promise<string[]> {
  return (await db.prepare("SELECT course_id FROM enrollments WHERE user_id = ?").all(userId) as { course_id: string }[]).map((r) => r.course_id);
}

export type KbSubject = { id: string; name: string; notes: number; questions: number; pyqs: number };

/**
 * The admin's knowledge-base subjects with how much each holds. The first
 * time, it starts them off with the five CLAT sections (the admin can rename
 * or delete these).
 */
export async function listKbSubjects(): Promise<KbSubject[]> {
  const seeded = await db.prepare("SELECT value FROM app_settings WHERE key = 'kb_subjects_seeded'").get();
  if (!seeded) {
    const { CLAT_SUBJECTS } = await import("./subjects");
    let pos = 1;
    for (const s of CLAT_SUBJECTS) {
      await db.prepare("INSERT INTO kb_subjects (id, name, position) VALUES (?, ?, ?) ON CONFLICT (name) DO NOTHING").run(newId(), s.name, pos++);
    }
    await db.prepare("INSERT INTO app_settings (key, value) VALUES ('kb_subjects_seeded', '1') ON CONFLICT (key) DO NOTHING").run();
  }
  return await db.prepare(
    `SELECT s.id, s.name,
            COUNT(d.id) FILTER (WHERE d.kind = 'note')::int AS notes,
            COUNT(d.id) FILTER (WHERE d.kind = 'question')::int AS questions,
            0 AS pyqs
     FROM kb_subjects s LEFT JOIN kb_docs d ON d.subject = s.name
     GROUP BY s.id, s.name, s.position ORDER BY s.position, s.name`
  ).all() as KbSubject[];
}
