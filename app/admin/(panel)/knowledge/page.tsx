import Link from "next/link";
import { db } from "@/app/lib/db";
import { requireAdmin } from "@/app/lib/auth";
import { aiConfigured } from "@/app/lib/ai";
import { searchKnowledge, listKbSubjects, kindLabel } from "@/app/lib/knowledge";
import { addKbSubjectAction, renameKbSubjectAction, deleteKbSubjectAction, reindexKbAction } from "@/app/lib/kb-actions";

export const dynamic = "force-dynamic";

const inp = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none";

/**
 * The AI knowledge base: subjects, each holding Notes, practice Questions and
 * year-wise PYQs. Every AI feature (tutor, question generator, practice,
 * explanations, doubt drafts…) reads from here first.
 */
export default async function KnowledgePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdmin();
  const { q = "" } = await searchParams;
  const subjects = await listKbSubjects();
  const totals = await db.prepare("SELECT (SELECT COUNT(*) FROM kb_chunks WHERE embedding = '') AS unindexed").get() as { unindexed: number };
  const hits = q ? await searchKnowledge(q) : [];
  const pyqYears = await db.prepare(
    "SELECT exam, year, COUNT(*)::int AS n FROM kb_docs WHERE kind = 'pyq' GROUP BY exam, year ORDER BY year DESC NULLS LAST, exam"
  ).all() as { exam: string; year: number | null; n: number }[];

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">AI Knowledge Base</h1>
        <p className="text-sm text-slate-500">
          Upload PDFs — Notes and Questions under each subject, previous-year papers under PYQ — with a short description. The AI reads every PDF. The AI (Gemini) reads these first for everything — answering doubts, the AI Tutor, explanations, and writing new questions in the same pattern as your PYQs.
        </p>
        {!aiConfigured() && <p className="mt-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-800">The AI is off until GEMINI_API_KEY is added in Vercel.</p>}
        {aiConfigured() && Number(totals.unindexed) > 0 && (
          <form action={reindexKbAction} className="mt-2 flex flex-wrap items-center gap-3 rounded-lg bg-blue-50 border border-blue-200 px-3 py-2 text-sm text-blue-900">
            <span>{totals.unindexed} passages aren&apos;t ready for AI search yet.</span>
            <button className="rounded-md bg-blue-600 text-white text-xs font-semibold px-3 py-1.5">Prepare them for AI search</button>
          </form>
        )}
      </header>

      {/* PYQ — whole papers, all subjects together */}
      <Link href="/admin/knowledge/pyq" className="block rounded-xl bg-gradient-to-r from-blue-700 to-indigo-700 text-white p-5 hover:opacity-95">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-lg font-semibold">PYQ — Previous Year Papers</p>
            <p className="text-sm text-blue-100">Upload previous-year papers (PDF) by exam and year, all sections together. The AI uses them for every subject.</p>
          </div>
          <span className="rounded-lg bg-white text-blue-700 text-sm font-semibold px-4 py-2">Open PYQ →</span>
        </div>
        {pyqYears.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {pyqYears.map((y) => <span key={`${y.exam}-${y.year}`} className="rounded-md bg-white/15 px-2.5 py-1 text-xs font-semibold">{[y.exam, y.year].filter(Boolean).join(" ") || "Not set"} · {y.n}</span>)}
          </div>
        )}
      </Link>

      {/* Subjects */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h2 className="text-sm font-semibold text-slate-900">Subjects <span className="font-normal text-slate-400">· {subjects.length}</span></h2>
          <form action={addKbSubjectAction} className="flex gap-2">
            <input name="name" required placeholder="New subject name" className={inp + " !w-56 !py-1.5"} />
            <button className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-1.5 whitespace-nowrap">+ Add subject</button>
          </form>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {subjects.map((s) => (
            <div key={s.id} className="rounded-xl bg-white border border-slate-200 p-4 flex flex-col">
              <Link href={`/admin/knowledge/${s.id}`} className="text-base font-semibold text-slate-900 hover:text-blue-700">{s.name}</Link>
              <div className="mt-3 grid grid-cols-2 gap-2 text-center">
                <Stat href={`/admin/knowledge/${s.id}?tab=note`} n={s.notes} label="Notes" />
                <Stat href={`/admin/knowledge/${s.id}?tab=question`} n={s.questions} label="Questions" />
              </div>
              <div className="mt-3 flex items-center justify-between">
                <Link href={`/admin/knowledge/${s.id}`} className="text-xs font-semibold text-blue-600 hover:underline">Open →</Link>
                <details className="text-xs">
                  <summary className="cursor-pointer list-none text-slate-500 hover:text-slate-700">Edit</summary>
                  <div className="mt-2 space-y-2 w-56">
                    <form action={renameKbSubjectAction} className="flex gap-2">
                      <input type="hidden" name="subjectId" value={s.id} />
                      <input name="name" defaultValue={s.name} required className={inp + " !py-1.5 !text-xs"} />
                      <button className="rounded-md bg-slate-800 text-white font-semibold px-2.5">Save</button>
                    </form>
                    <form action={deleteKbSubjectAction} className="space-y-1">
                      <input type="hidden" name="subjectId" value={s.id} />
                      <label className="flex items-start gap-1.5 text-slate-600">
                        <input type="checkbox" required className="mt-0.5" />
                        <span>Also delete its {s.notes} notes and {s.questions} question sets</span>
                      </label>
                      <button className="font-semibold text-red-600 hover:underline">Delete subject</button>
                    </form>
                  </div>
                </details>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Test the search */}
      <section className="rounded-xl bg-white border border-slate-200 p-5">
        <h2 className="text-sm font-semibold text-slate-900">Test what the AI will use</h2>
        <p className="text-xs text-slate-500 mt-0.5 mb-3">Type a student question or a topic — see which notes, questions and PYQs the AI would read.</p>
        <form method="get" className="flex flex-wrap gap-2">
          <input name="q" defaultValue={q} placeholder="e.g. contributory negligence" className={inp + " flex-1 min-w-[220px]"} />
          <button className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Search</button>
        </form>
        {q && (
          hits.length === 0 ? <p className="mt-3 text-sm text-slate-500">Nothing matches — the AI will answer from its own CLAT knowledge.</p> : (
            <ol className="mt-3 space-y-2">
              {hits.map((h, i) => (
                <li key={i} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs font-semibold text-slate-700">
                    {i + 1}. <span className="rounded bg-blue-100 text-blue-800 px-1.5 py-0.5 mr-1">{kindLabel(h.kind, h.year, h.exam)}</span>
                    {h.subject ? `${h.subject} · ` : ""}{h.title}{h.topic ? ` › ${h.topic}` : ""}
                  </p>
                  <p className="text-xs text-slate-600 mt-1 line-clamp-3 whitespace-pre-wrap">{h.content}</p>
                </li>
              ))}
            </ol>
          )
        )}
      </section>
    </div>
  );
}

function Stat({ href, n, label }: { href: string; n: number; label: string }) {
  return (
    <Link href={href} className="rounded-lg bg-slate-50 hover:bg-blue-50 border border-slate-100 py-2">
      <span className="block text-lg font-bold text-slate-900">{n}</span>
      <span className="block text-[11px] font-medium text-slate-500">{label}</span>
    </Link>
  );
}
