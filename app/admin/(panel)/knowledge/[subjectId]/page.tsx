import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/app/lib/db";
import { requireAdmin } from "@/app/lib/auth";
import { KB_KINDS, PYQ_EXAMS, type KbKind } from "@/app/lib/knowledge";
import { addKbDocAction, editKbDocAction, setKbDocStatusAction, deleteKbDocAction } from "@/app/lib/kb-actions";
import FileUploadField from "@/app/components/FileUploadField";

export const dynamic = "force-dynamic";
// Reading a long or scanned PDF (Gemini) can take a couple of minutes.
export const maxDuration = 300;

const inp = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none";

type Doc = {
  id: string; title: string; topic: string; description: string; body: string; status: string;
  year: number | null; exam: string; file_url: string; file_name: string; pages: number;
};

/** What each section asks for. */
const TAB: Record<KbKind, { add: string; title: string; titleHint: string; descHint: string; empty: string }> = {
  note: {
    add: "Upload notes (PDF)", title: "Title", titleHint: "e.g. Law of Torts — Negligence",
    descHint: "A line or two about this PDF — what it covers, any key points to stress.",
    empty: "No notes yet. Upload chapter notes as PDFs.",
  },
  question: {
    add: "Upload questions (PDF)", title: "Title", titleHint: "e.g. Negligence — practice set 1",
    descHint: "A line or two — topic, level, whether answers / explanations are included.",
    empty: "No questions yet. Upload practice questions with answers as PDFs — the AI copies their style when it writes new ones.",
  },
  pyq: {
    add: "Upload PYQ paper (PDF)", title: "Part (optional)", titleHint: "e.g. Paper with answer key, or Section 2",
    descHint: "Optional — e.g. official answer key included, which shift, anything to note.",
    empty: "No PYQs yet. Upload previous-year papers — exam, year and the PDF.",
  },
};

const MSG: Record<string, { ok: boolean; text: string }> = {
  added: { ok: true, text: "Uploaded — the AI has read the PDF and will use it." },
  saved: { ok: true, text: "Saved." },
  unreadable: { ok: false, text: "Saved, but no text could be read from this PDF, so the AI can't use it yet. If it's a scanned paper, check that the Gemini key is set, or upload a clearer / text PDF." },
  missing: { ok: false, text: "Add a title and choose a PDF file." },
  "missing-pyq": { ok: false, text: "Choose the exam and year, and a PDF file." },
  "missing-edit": { ok: false, text: "Couldn't save — check the fields (and that a new file, if chosen, is a PDF)." },
};

export default async function KbSubjectPage({ params, searchParams }: { params: Promise<{ subjectId: string }>; searchParams: Promise<{ tab?: string; msg?: string }> }) {
  await requireAdmin();
  const { subjectId } = await params;
  const { tab: tabRaw = "note", msg = "" } = await searchParams;
  // /admin/knowledge/pyq is the PYQ section — whole papers, all subjects together.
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
    `SELECT d.id, d.title, d.topic, d.description, d.body, d.status, d.year, d.exam, d.file_url, d.file_name, d.pages
     FROM kb_docs d WHERE ${isPyq ? "d.kind = 'pyq'" : "d.subject = ? AND d.kind = ?"}
     ORDER BY d.year DESC NULLS LAST, d.exam, d.title`
  ).all(...(isPyq ? [] : [subject.name, tab])) as Doc[];
  const exams = [...new Set([...PYQ_EXAMS, ...docs.map((d) => d.exam).filter(Boolean)])];

  const t = TAB[tab];
  // CLAT is named for the next year (the December 2026 exam is "CLAT 2027").
  const latest = new Date().getFullYear() + 1;
  const years = Array.from({ length: latest - 2007 }, (_, i) => latest - i);
  const note = MSG[msg];

  // PYQs grouped by exam + year; others in one list.
  const groups = new Map<string, Doc[]>();
  for (const d of docs) {
    const k = tab === "pyq" ? ([d.exam, d.year].filter(Boolean).join(" ") || "Not set") : "";
    groups.set(k, [...(groups.get(k) ?? []), d]);
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl space-y-5">
      <div>
        <Link href="/admin/knowledge" className="text-xs font-semibold text-blue-600 hover:underline">← Knowledge Base</Link>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">{subject.name}</h1>
        <p className="text-sm text-slate-500">
          {isPyq
            ? "Previous-year papers by exam and year, all sections together. Upload the PDF — the AI reads it and uses it for every subject: to follow the real exam pattern when writing questions, and to point students to similar past questions."
            : `Upload PDFs with a short description. The AI reads each PDF and uses it when a student asks about ${subject.name}, and when writing ${subject.name} questions.`}
        </p>
      </div>

      {note && (
        <p className={`rounded-lg border px-3 py-2 text-sm ${note.ok ? "bg-green-50 border-green-200 text-green-800" : "bg-amber-50 border-amber-200 text-amber-900"}`}>{note.text}</p>
      )}

      {/* Tabs */}
      {!isPyq && <nav className="flex gap-1 rounded-xl bg-slate-100 p-1 w-fit">
        {KB_KINDS.filter((k) => k.kind !== "pyq").map((k) => (
          <Link key={k.kind} href={`/admin/knowledge/${subject.id}?tab=${k.kind}`}
            className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === k.kind ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>
            {k.label} <span className="ml-1 text-xs text-slate-400">{counts[k.kind] ?? 0}</span>
          </Link>
        ))}
      </nav>}

      {/* Upload */}
      <details className="rounded-xl bg-white border border-slate-200" open={docs.length === 0 || (!!note && !note.ok)}>
        <summary className="cursor-pointer list-none px-5 py-4 flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-900">{t.add}</span>
          <span className="rounded-lg bg-blue-600 text-white text-xs font-semibold px-3 py-1.5">+ Upload</span>
        </summary>
        <form action={addKbDocAction} className="border-t border-slate-100 p-5 grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input type="hidden" name="subjectId" value={subject.id} />
          <input type="hidden" name="kind" value={tab} />
          <Fields tab={tab} t={t} years={years} exams={exams} />
          <div className="sm:col-span-4">
            <span className="block text-xs font-medium text-slate-600 mb-1">PDF file</span>
            <FileUploadField accept="application/pdf,.pdf" hint="PDF only, up to 50 MB. Scanned papers work too — the AI reads the pages." />
          </div>
          <div className="sm:col-span-4 flex items-center justify-end gap-3">
            <span className="text-xs text-slate-400">Reading a long PDF can take a minute after you press Upload.</span>
            <button className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-5 py-2">Upload</button>
          </div>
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
                  <div className="min-w-0 flex items-start gap-3">
                    <PdfBadge />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">
                        {d.title}
                        {d.status === "hidden" && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">HIDDEN FROM AI</span>}
                        {!d.body && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">TEXT NOT READ</span>}
                      </p>
                      {d.description && <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{d.description}</p>}
                      <p className="text-xs text-slate-400 mt-0.5">
                        {d.file_url ? <a href={d.file_url} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline">{d.file_name || "Open PDF"}</a> : "Typed text"}
                        {d.pages ? ` · ${d.pages} page${d.pages === 1 ? "" : "s"}` : ""} · {d.body.length.toLocaleString("en-IN")} characters read{d.topic ? ` · ${d.topic}` : ""}
                      </p>
                    </div>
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
                  <summary className="cursor-pointer text-xs font-semibold text-blue-600">Edit</summary>
                  <form action={editKbDocAction} className="mt-3 grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <input type="hidden" name="docId" value={d.id} />
                    <input type="hidden" name="subjectId" value={subject.id} />
                    <input type="hidden" name="kind" value={tab} />
                    <input type="hidden" name="status" value={d.status} />
                    <Fields tab={tab} t={t} years={years} exams={exams} doc={d} />
                    <div className="sm:col-span-4">
                      <span className="block text-xs font-medium text-slate-600 mb-1">Replace PDF (optional)</span>
                      <FileUploadField accept="application/pdf,.pdf" hint="Leave empty to keep the current PDF." />
                    </div>
                    <div className="sm:col-span-4 flex justify-end"><button className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-4 py-1.5">Save changes</button></div>
                  </form>
                  {d.body && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs text-slate-500">What the AI read from this PDF</summary>
                      <pre className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-[11px] text-slate-700">{d.body.slice(0, 6000)}{d.body.length > 6000 ? "\n…" : ""}</pre>
                    </details>
                  )}
                </details>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Title / description fields; PYQs also ask for the exam and year. */
function Fields({ tab, t, years, exams, doc }: { tab: KbKind; t: (typeof TAB)[KbKind]; years: number[]; exams: string[]; doc?: Doc }) {
  const listId = `exams-${doc?.id ?? "new"}`;
  return (
    <>
      {tab === "pyq" ? (
        <>
          <L label="Exam name">
            <input name="exam" required list={listId} defaultValue={doc?.exam ?? "CLAT"} className={inp} placeholder="e.g. CLAT" />
            <datalist id={listId}>{exams.map((e) => <option key={e} value={e} />)}</datalist>
          </L>
          <L label="Year">
            <select name="year" required defaultValue={doc?.year ?? years[0]} className={inp}>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </L>
          <L label={t.title} span={2}><input name="title" defaultValue={doc ? doc.title.split(" — ").slice(1).join(" — ") : ""} className={inp} placeholder={t.titleHint} /></L>
        </>
      ) : (
        <>
          <L label={t.title} span={3}><input name="title" required defaultValue={doc?.title} className={inp} placeholder={t.titleHint} /></L>
          <L label="Topic (optional)"><input name="topic" defaultValue={doc?.topic} className={inp} placeholder="e.g. Negligence" /></L>
        </>
      )}
      <L label="Description" span={4}><textarea name="description" rows={2} defaultValue={doc?.description} className={inp} placeholder={t.descHint} /></L>
    </>
  );
}

function PdfBadge() {
  return <span className="shrink-0 mt-0.5 rounded-md bg-red-50 border border-red-100 px-1.5 py-1 text-[10px] font-bold text-red-600">PDF</span>;
}

function L({ label, span = 1, children }: { label: string; span?: 1 | 2 | 3 | 4; children: React.ReactNode }) {
  const cls = span === 4 ? "sm:col-span-4" : span === 3 ? "sm:col-span-3" : span === 2 ? "sm:col-span-2" : "";
  return (
    <label className={`block ${cls}`}>
      <span className="block text-xs font-medium text-slate-600 mb-1">{label}</span>
      {children}
    </label>
  );
}
