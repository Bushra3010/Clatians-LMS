import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/app/lib/db";
import { requireAdmin } from "@/app/lib/auth";
import { KB_KINDS, type KbKind } from "@/app/lib/knowledge";
import { addKbDocAction, editKbDocAction, setKbDocStatusAction, deleteKbDocAction } from "@/app/lib/kb-actions";
import RichTextEditor from "@/app/components/manage/RichTextEditor";
import AiText from "@/app/components/AiText";

export const dynamic = "force-dynamic";

const inp = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none";

type Doc = { id: string; title: string; topic: string; body: string; status: string; year: number | null; chunks: number };

/** What each tab asks for. */
const TAB: Record<KbKind, { add: string; title: string; titleHint: string; body: string; bodyHint: string; empty: string }> = {
  note: {
    add: "Add notes", title: "Title", titleHint: "e.g. Law of Torts — Negligence",
    body: "Notes", bodyHint: "Paste the full notes — rules, explanations, examples, tricks. The AI reads all of it.",
    empty: "No notes yet. Add chapter notes, rules and explanations for this subject.",
  },
  question: {
    add: "Add questions", title: "Set name", titleHint: "e.g. Negligence — practice set 1",
    body: "Questions", bodyHint: "Paste questions with options, the correct answer and a short explanation. You can paste many at once.\n\nQ1. …\n(a) … (b) … (c) … (d) …\nAnswer: (b) — because …",
    empty: "No questions yet. Add practice questions with answers — the AI copies their style when it writes new ones.",
  },
  pyq: {
    add: "Add PYQ paper", title: "Paper / part", titleHint: "e.g. CLAT 2024 — full paper, or CLAT 2024 — passages 1–10",
    body: "Paper", bodyHint: "Paste the question paper — passages, questions and the official answer key (explanations too if you have them). A long paper can go in parts.",
    empty: "No PYQs yet. Add previous-year CLAT papers year by year.",
  },
};

export default async function KbSubjectPage({ params, searchParams }: { params: Promise<{ subjectId: string }>; searchParams: Promise<{ tab?: string }> }) {
  await requireAdmin();
  const { subjectId } = await params;
  const { tab: tabRaw = "note" } = await searchParams;
  // /admin/knowledge/pyq is the year-wise PYQ section — whole papers, all subjects together.
  const isPyq = subjectId === "pyq";
  const tab: KbKind = isPyq ? "pyq" : tabRaw === "question" ? "question" : "note";
  const subject = isPyq
    ? { id: "pyq", name: "PYQ — Previous Year Papers" }
    : await db.prepare("SELECT id, name FROM kb_subjects WHERE id = ?").get(subjectId) as { id: string; name: string } | undefined;
  if (!subject) notFound();

  const counts = isPyq ? {} : Object.fromEntries((await db.prepare(
    "SELECT kind, COUNT(*)::int AS n FROM kb_docs WHERE subject = ? GROUP BY kind"
  ).all(subject.name) as { kind: string; n: number }[]).map((r) => [r.kind, r.n])) as Record<string, number>;
  const docs = await db.prepare(
    `SELECT d.id, d.title, d.topic, d.body, d.status, d.year,
            (SELECT COUNT(*) FROM kb_chunks k WHERE k.doc_id = d.id)::int AS chunks
     FROM kb_docs d WHERE ${isPyq ? "d.kind = 'pyq'" : "d.subject = ? AND d.kind = ?"}
     ORDER BY d.year DESC NULLS LAST, d.topic, d.title`
  ).all(...(isPyq ? [] : [subject.name, tab])) as Doc[];

  const t = TAB[tab];
  // CLAT is named for the next year (the December 2026 exam is "CLAT 2027").
  const latest = new Date().getFullYear() + 1;
  const years = Array.from({ length: latest - 2007 }, (_, i) => latest - i);

  // PYQs grouped by year; others in one list.
  const groups = new Map<string, Doc[]>();
  for (const d of docs) {
    const k = tab === "pyq" ? (d.year ? `CLAT ${d.year}` : "Year not set") : "";
    groups.set(k, [...(groups.get(k) ?? []), d]);
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl space-y-5">
      <div>
        <Link href="/admin/knowledge" className="text-xs font-semibold text-blue-600 hover:underline">← Knowledge Base</Link>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">{subject.name}</h1>
        <p className="text-sm text-slate-500">
          {isPyq
            ? "Previous-year CLAT papers, year by year, all sections together. The AI uses them for every subject — to follow the real exam pattern when writing questions, and to point students to similar past questions."
            : `The AI uses these notes and questions when a student asks about ${subject.name}, and when writing ${subject.name} questions.`}
        </p>
      </div>

      {/* Tabs */}
      {!isPyq && <nav className="flex gap-1 rounded-xl bg-slate-100 p-1 w-fit">
        {KB_KINDS.filter((k) => k.kind !== "pyq").map((k) => (
          <Link key={k.kind} href={`/admin/knowledge/${subject.id}?tab=${k.kind}`}
            className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === k.kind ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>
            {k.label} <span className="ml-1 text-xs text-slate-400">{counts[k.kind] ?? 0}</span>
          </Link>
        ))}
      </nav>}

      {/* Add */}
      <details className="rounded-xl bg-white border border-slate-200" open={docs.length === 0}>
        <summary className="cursor-pointer list-none px-5 py-4 flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-900">{t.add}</span>
          <span className="rounded-lg bg-blue-600 text-white text-xs font-semibold px-3 py-1.5">+ New</span>
        </summary>
        <form action={addKbDocAction} className="border-t border-slate-100 p-5 grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input type="hidden" name="subjectId" value={subject.id} />
          <input type="hidden" name="kind" value={tab} />
          {tab === "pyq" && <L label="Year"><YearSelect years={years} /></L>}
          <L label={t.title} span={tab === "pyq" ? 2 : 3}><input name="title" required className={inp} placeholder={t.titleHint} /></L>
          <L label="Topic (optional)" span={1}><input name="topic" className={inp} placeholder="e.g. Negligence" /></L>
          <div className="sm:col-span-4">
            <span className="block text-xs font-medium text-slate-600 mb-1">{t.body}</span>
            <RichTextEditor name="body" rows={12} required placeholder={t.bodyHint} />
          </div>
          <div className="sm:col-span-4 flex justify-end"><button className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-5 py-2">Save</button></div>
        </form>
      </details>

      {/* List */}
      {docs.length === 0 ? (
        <p className="rounded-xl bg-white border border-slate-200 px-5 py-10 text-center text-sm text-slate-400">{t.empty}</p>
      ) : [...groups.entries()].map(([group, list]) => (
        <section key={group || "all"} className="rounded-xl bg-white border border-slate-200 overflow-hidden">
          {group && <div className="px-5 py-3 border-b border-slate-100 font-semibold text-slate-900">{group} <span className="text-xs font-normal text-slate-400">· {list.length}</span></div>}
          <ul className="divide-y divide-slate-100">
            {list.map((d) => (
              <li key={d.id} className={`px-5 py-3 ${d.status === "hidden" ? "opacity-60" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">{d.title}{d.status === "hidden" && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">HIDDEN FROM AI</span>}</p>
                    <p className="text-xs text-slate-500">{d.topic || "No topic"} · {d.body.length.toLocaleString("en-IN")} characters</p>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <form action={setKbDocStatusAction}>
                      <input type="hidden" name="docId" value={d.id} />
                      <input type="hidden" name="subjectId" value={subject.id} />
                      <input type="hidden" name="status" value={d.status === "hidden" ? "active" : "hidden"} />
                      <button className="font-semibold text-slate-600 hover:underline">{d.status === "hidden" ? "Use in AI" : "Hide from AI"}</button>
                    </form>
                    <form action={deleteKbDocAction}>
                      <input type="hidden" name="docId" value={d.id} />
                      <input type="hidden" name="subjectId" value={subject.id} />
                      <button className="font-semibold text-red-600 hover:underline">Delete</button>
                    </form>
                  </div>
                </div>
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs font-semibold text-blue-600">View / edit</summary>
                  <div className="mt-2 max-h-56 overflow-y-auto rounded-md bg-slate-50 p-3 text-xs text-slate-700" style={{ lineHeight: 1.6 }}><AiText text={d.body} /></div>
                  <form action={editKbDocAction} className="mt-3 grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <input type="hidden" name="docId" value={d.id} />
                    <input type="hidden" name="subjectId" value={subject.id} />
                    <input type="hidden" name="kind" value={tab} />
                    <input type="hidden" name="status" value={d.status} />
                    {tab === "pyq" && <L label="Year"><YearSelect years={years} value={d.year} /></L>}
                    <L label={t.title} span={tab === "pyq" ? 2 : 3}><input name="title" required defaultValue={d.title} className={inp} /></L>
                    <L label="Topic" span={1}><input name="topic" defaultValue={d.topic} className={inp} /></L>
                    <div className="sm:col-span-4"><RichTextEditor name="body" rows={10} defaultValue={d.body} required /></div>
                    <div className="sm:col-span-4 flex justify-end"><button className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-4 py-1.5">Save changes</button></div>
                  </form>
                </details>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function YearSelect({ years, value }: { years: number[]; value?: number | null }) {
  return (
    <select name="year" required defaultValue={value ?? years[0]} className={inp}>
      {years.map((y) => <option key={y} value={y}>CLAT {y}</option>)}
    </select>
  );
}

function L({ label, span = 1, children }: { label: string; span?: 1 | 2 | 3; children: React.ReactNode }) {
  const cls = span === 3 ? "sm:col-span-3" : span === 2 ? "sm:col-span-2" : "";
  return (
    <label className={`block ${cls}`}>
      <span className="block text-xs font-medium text-slate-600 mb-1">{label}</span>
      {children}
    </label>
  );
}
