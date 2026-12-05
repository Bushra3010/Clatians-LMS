import { db } from "@/app/lib/db";
import { requireAdmin } from "@/app/lib/auth";
import { aiConfigured } from "@/app/lib/ai";
import { searchKnowledge } from "@/app/lib/knowledge";
import { CLAT_SUBJECTS } from "@/app/lib/subjects";
import { addKbDocAction, editKbDocAction, setKbDocStatusAction, deleteKbDocAction, reindexKbAction } from "@/app/lib/kb-actions";
import RichTextEditor from "@/app/components/manage/RichTextEditor";
import AiText from "@/app/components/AiText";

export const dynamic = "force-dynamic";

const inp = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none";

type Doc = { id: string; title: string; course_id: string | null; course: string | null; subject: string; topic: string; body: string; status: string; chunks: number; updated_at: string };

/**
 * The AI knowledge base: notes the AI Tutor, AI Practice, AI Test, answer
 * explanations, doubt drafts, current-affairs digests and vocab answer from.
 */
export default async function KnowledgePage({ searchParams }: { searchParams: Promise<{ course?: string; subject?: string; q?: string; qcourse?: string }> }) {
  await requireAdmin();
  const { course = "", subject = "", q = "", qcourse = "" } = await searchParams;
  const courses = await db.prepare("SELECT id, name FROM courses WHERE status = 'active' ORDER BY name").all() as { id: string; name: string }[];

  const where: string[] = []; const args: unknown[] = [];
  if (course === "all") where.push("d.course_id IS NULL");
  else if (course) { where.push("d.course_id = ?"); args.push(course); }
  if (subject) { where.push("d.subject = ?"); args.push(subject === "General" ? "" : subject); }
  const docs = await db.prepare(
    `SELECT d.id, d.title, d.course_id, c.name AS course, d.subject, d.topic, d.body, d.status, d.updated_at,
            (SELECT COUNT(*) FROM kb_chunks k WHERE k.doc_id = d.id) AS chunks
     FROM kb_docs d LEFT JOIN courses c ON c.id = d.course_id
     ${where.length ? "WHERE " + where.join(" AND ") : ""}
     ORDER BY c.name NULLS FIRST, d.subject, d.topic, d.title`
  ).all(...args) as Doc[];
  const totals = await db.prepare("SELECT COUNT(*) AS docs, (SELECT COUNT(*) FROM kb_chunks) AS chunks, (SELECT COUNT(*) FROM kb_chunks WHERE embedding = '') AS unindexed FROM kb_docs").get() as { docs: number; chunks: number; unindexed: number };
  const hits = q ? await searchKnowledge(q, { courseIds: qcourse ? [qcourse] : undefined }) : [];

  // Group: course → subject.
  const groups = new Map<string, Map<string, Doc[]>>();
  for (const d of docs) {
    const ck = d.course ?? "All courses";
    const sk = d.subject || "General";
    if (!groups.has(ck)) groups.set(ck, new Map());
    const g = groups.get(ck)!;
    g.set(sk, [...(g.get(sk) ?? []), d]);
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">AI Knowledge Base</h1>
        <p className="text-sm text-slate-500">
          Notes the AI answers from — AI Tutor, AI Practice &amp; Test, answer explanations, doubt drafts, current-affairs digests and vocab. File each one by course and subject; students only get notes for their own batch (plus &quot;All courses&quot;).
          {" "}{totals.docs} documents · {totals.chunks} passages.
        </p>
        {!aiConfigured() && <p className="mt-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-800">The AI is off until GEMINI_API_KEY is added in Vercel. You can still build the knowledge base now — word search already works; meaning search switches on with the key.</p>}
        {aiConfigured() && Number(totals.unindexed) > 0 && (
          <form action={reindexKbAction} className="mt-2 flex flex-wrap items-center gap-3 rounded-lg bg-blue-50 border border-blue-200 px-3 py-2 text-sm text-blue-900">
            <span>{totals.unindexed} passages were added before the AI key was set, so meaning search can&apos;t find them yet.</span>
            <button className="rounded-md bg-blue-600 text-white text-xs font-semibold px-3 py-1.5">Prepare them for AI search</button>
          </form>
        )}
      </header>

      {/* Add */}
      <details className="rounded-xl bg-white border border-slate-200" open={totals.docs === 0}>
        <summary className="cursor-pointer list-none px-5 py-4 flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-900">Add to the knowledge base</span>
          <span className="rounded-lg bg-blue-600 text-white text-xs font-semibold px-3 py-1.5">+ New</span>
        </summary>
        <form action={addKbDocAction} className="border-t border-slate-100 p-5 grid grid-cols-1 sm:grid-cols-4 gap-3">
          <L label="Title" span2><input name="title" required className={inp} placeholder="e.g. Law of Torts — negligence notes" /></L>
          <L label="Course"><CourseSelect courses={courses} /></L>
          <L label="Subject"><SubjectSelect /></L>
          <L label="Topic" span2><input name="topic" className={inp} placeholder="e.g. Negligence" /></L>
          <div className="sm:col-span-4">
            <span className="block text-xs font-medium text-slate-600 mb-1">Notes (paste the full text — the AI reads all of it)</span>
            <RichTextEditor name="body" rows={12} required placeholder="Paste notes, explanations, solved examples, rules, previous-year analysis…" />
          </div>
          <div className="sm:col-span-4 flex justify-end"><button className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-5 py-2">Add to knowledge base</button></div>
        </form>
      </details>

      {/* Test the search */}
      <section className="rounded-xl bg-white border border-slate-200 p-5">
        <h2 className="text-sm font-semibold text-slate-900">Test what the AI will use</h2>
        <p className="text-xs text-slate-500 mt-0.5 mb-3">Type a student question — see which notes the AI would read before answering.</p>
        <form method="get" className="flex flex-wrap gap-2">
          <input name="q" defaultValue={q} placeholder="e.g. what is contributory negligence?" className={inp + " flex-1 min-w-[220px]"} />
          <select name="qcourse" defaultValue={qcourse} className={inp + " !w-56"}>
            <option value="">Any course</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Search</button>
        </form>
        {q && (
          hits.length === 0 ? <p className="mt-3 text-sm text-slate-500">No notes match — the AI will answer from its general knowledge.</p> : (
            <ol className="mt-3 space-y-2">
              {hits.map((h, i) => (
                <li key={i} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs font-semibold text-slate-700">{i + 1}. {h.title}{h.subject ? ` · ${h.subject}` : ""}{h.topic ? ` › ${h.topic}` : ""}</p>
                  <p className="text-xs text-slate-600 mt-1 line-clamp-3 whitespace-pre-wrap">{h.content}</p>
                </li>
              ))}
            </ol>
          )
        )}
      </section>

      {/* Filters */}
      <form method="get" className="flex flex-wrap items-end gap-2">
        <L label="Course">
          <select name="course" defaultValue={course} className={inp + " !w-56"}>
            <option value="">Every course</option>
            <option value="all">All-courses notes only</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </L>
        <L label="Subject">
          <select name="subject" defaultValue={subject} className={inp + " !w-56"}>
            <option value="">Every subject</option>
            {CLAT_SUBJECTS.map((s) => <option key={s.slug} value={s.name}>{s.name}</option>)}
            <option value="General">General</option>
          </select>
        </L>
        <button className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Filter</button>
      </form>

      {/* Documents by course → subject */}
      {docs.length === 0 ? (
        <p className="rounded-xl bg-white border border-slate-200 px-5 py-10 text-center text-sm text-slate-400">Nothing here yet.</p>
      ) : [...groups.entries()].map(([courseName, bySubject]) => (
        <section key={courseName} className="rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-100 font-semibold text-slate-900">{courseName}</div>
          {[...bySubject.entries()].map(([subjectName, list]) => (
            <div key={subjectName} className="px-5 py-3 border-b border-slate-100 last:border-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">{subjectName} · {list.length}</p>
              <ul className="space-y-2">
                {list.map((d) => (
                  <li key={d.id} className={`rounded-lg border border-slate-200 p-3 ${d.status === "hidden" ? "opacity-60" : ""}`}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900">{d.title}{d.status === "hidden" && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">HIDDEN FROM AI</span>}</p>
                        <p className="text-xs text-slate-500">{d.topic || "No topic"} · {d.chunks} passages · {d.body.length.toLocaleString("en-IN")} characters</p>
                      </div>
                      <div className="flex items-center gap-3 text-xs">
                        <form action={setKbDocStatusAction}>
                          <input type="hidden" name="docId" value={d.id} />
                          <input type="hidden" name="status" value={d.status === "hidden" ? "active" : "hidden"} />
                          <button className="font-semibold text-slate-600 hover:underline">{d.status === "hidden" ? "Use in AI" : "Hide from AI"}</button>
                        </form>
                        <form action={deleteKbDocAction}>
                          <input type="hidden" name="docId" value={d.id} />
                          <button className="font-semibold text-red-600 hover:underline">Delete</button>
                        </form>
                      </div>
                    </div>
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs font-semibold text-blue-600">View / edit</summary>
                      <div className="mt-2 max-h-48 overflow-y-auto rounded-md bg-slate-50 p-3 text-xs text-slate-700" style={{ lineHeight: 1.6 }}><AiText text={d.body} /></div>
                      <form action={editKbDocAction} className="mt-3 grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <input type="hidden" name="docId" value={d.id} />
                        <input type="hidden" name="status" value={d.status} />
                        <L label="Title" span2><input name="title" required defaultValue={d.title} className={inp} /></L>
                        <L label="Course"><CourseSelect courses={courses} value={d.course_id ?? ""} /></L>
                        <L label="Subject"><SubjectSelect value={d.subject} /></L>
                        <L label="Topic" span2><input name="topic" defaultValue={d.topic} className={inp} /></L>
                        <div className="sm:col-span-4"><RichTextEditor name="body" rows={10} defaultValue={d.body} required /></div>
                        <div className="sm:col-span-4 flex justify-end"><button className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-4 py-1.5">Save changes</button></div>
                      </form>
                    </details>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

function CourseSelect({ courses, value = "" }: { courses: { id: string; name: string }[]; value?: string }) {
  return (
    <select name="courseId" defaultValue={value} className={inp}>
      <option value="">All courses</option>
      {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );
}

function SubjectSelect({ value = "" }: { value?: string }) {
  return (
    <select name="subject" defaultValue={value} className={inp}>
      <option value="">General (any subject)</option>
      {CLAT_SUBJECTS.map((s) => <option key={s.slug} value={s.name}>{s.name}</option>)}
    </select>
  );
}

function L({ label, span2, children }: { label: string; span2?: boolean; children: React.ReactNode }) {
  return (
    <label className={`block ${span2 ? "sm:col-span-2" : ""}`}>
      <span className="block text-xs font-medium text-slate-600 mb-1">{label}</span>
      {children}
    </label>
  );
}
