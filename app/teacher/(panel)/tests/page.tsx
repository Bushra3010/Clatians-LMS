import { db } from "@/app/lib/db";
import { requireRole } from "@/app/lib/auth";
import { createTestAction, addQuestionAction, addComprehensionAction, setTestStatusAction, deleteTestAction, editTestAction, deleteQuestionAction, editQuestionAction } from "@/app/lib/test-actions";
import { aiConfigured } from "@/app/lib/ai";
import AiGenerateForm from "@/app/components/AiGenerateForm";
import ExportCsvButton from "@/app/components/ExportCsvButton";
import { fmtIST } from "@/app/lib/dates";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // AI question generation can take up to ~40s

type Test = { id: string; title: string; type: string; status: string; duration_min: number; course: string | null; course_id: string | null; qcount: number; attempts: number; author: string | null };
type Q = { id: string; test_id: string; subject: string; text: string; correct: string; passage: string; opt_a: string; opt_b: string; opt_c: string; opt_d: string; explanation: string; marks: number; negative: number };
type Course = { id: string; name: string };

const inputCls = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-gold-500 focus:ring-1 focus:ring-gold-500 outline-none";

export default async function TeacherTestsPage() {
  const user = await requireRole(["teacher", "admin"]);

  // Teachers see their own tests; the admin sees and manages every test.
  const isAdmin = user.role === "admin";
  const mine = isAdmin ? "TRUE" : "created_by = ?";
  const who: string[] = isAdmin ? [] : [user.id];

  const tests = await db.prepare(
    `SELECT t.id, t.title, t.type, t.status, t.duration_min, t.course_id, c.name AS course, u.name AS author,
            (SELECT COUNT(*) FROM questions q WHERE q.test_id=t.id) AS qcount,
            (SELECT COUNT(*) FROM test_attempts a WHERE a.test_id=t.id AND a.status='submitted') AS attempts
     FROM tests t LEFT JOIN courses c ON c.id=t.course_id LEFT JOIN users u ON u.id=t.created_by
     WHERE ${isAdmin ? "TRUE" : "t.created_by = ?"} ORDER BY t.created_at DESC`
  ).all(...who) as Test[];

  const questions = await db.prepare(
    `SELECT q.id, q.test_id, q.subject, q.text, q.correct, q.passage, q.opt_a, q.opt_b, q.opt_c, q.opt_d, q.explanation, q.marks, q.negative
     FROM questions q
     WHERE q.test_id IN (SELECT id FROM tests WHERE ${mine}) ORDER BY q.order_idx`
  ).all(...who) as Q[];
  const qByTest = (id: string) => questions.filter((q) => q.test_id === id);

  // ── Item analysis: per-question answer distribution across submitted attempts ──
  const attemptRows = await db.prepare(
    `SELECT test_id, score, total, answers FROM test_attempts
     WHERE status='submitted' AND test_id IN (SELECT id FROM tests WHERE ${mine})`
  ).all(...who) as { test_id: string; score: number; total: number; answers: string }[];

  type QStat = { a: number; b: number; c: number; d: number; correct: number; answered: number };
  const qStats = new Map<string, QStat>(); // by question id
  const testAgg = new Map<string, { attempts: number; pctSum: number }>();
  const correctById = new Map(questions.map((q) => [q.id, q.correct]));
  for (const at of attemptRows) {
    const agg = testAgg.get(at.test_id) ?? { attempts: 0, pctSum: 0 };
    agg.attempts += 1;
    agg.pctSum += at.total > 0 ? (at.score / at.total) * 100 : 0;
    testAgg.set(at.test_id, agg);
    let ans: Record<string, string> = {};
    try { ans = JSON.parse(at.answers); } catch { ans = {}; }
    for (const [qid, chosen] of Object.entries(ans)) {
      if (!correctById.has(qid)) continue;
      const s = qStats.get(qid) ?? { a: 0, b: 0, c: 0, d: 0, correct: 0, answered: 0 };
      if (chosen === "a" || chosen === "b" || chosen === "c" || chosen === "d") {
        s[chosen] += 1;
        s.answered += 1;
        if (chosen === correctById.get(qid)) s.correct += 1;
      }
      qStats.set(qid, s);
    }
  }
  const avgPctFor = (testId: string) => {
    const agg = testAgg.get(testId);
    return agg && agg.attempts > 0 ? Math.round(agg.pctSum / agg.attempts) : null;
  };

  // Per-student results (for CSV export), best score first.
  const results = await db.prepare(
    `SELECT a.test_id, u.name AS student, a.score, a.total, a.submitted_at
     FROM test_attempts a JOIN users u ON u.id = a.user_id
     WHERE a.status='submitted' AND a.test_id IN (SELECT id FROM tests WHERE ${mine})
     ORDER BY a.score DESC, a.submitted_at ASC`
  ).all(...who) as { test_id: string; student: string; score: number; total: number; submitted_at: string | null }[];
  const resultRowsFor = (testId: string) =>
    results
      .filter((r) => r.test_id === testId)
      .map((r, i) => [
        i + 1,
        r.student,
        r.score,
        r.total,
        r.total > 0 ? `${Math.round((r.score / r.total) * 100)}%` : "—",
        r.submitted_at ? fmtIST(r.submitted_at, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }) : "",
      ]);
  // Batch accuracy per section within a test (weakest first).
  const subjectBreakdownFor = (testId: string) => {
    const map = new Map<string, { correct: number; answered: number }>();
    for (const q of questions) {
      if (q.test_id !== testId) continue;
      const s = qStats.get(q.id);
      if (!s || s.answered === 0) continue;
      const subj = q.subject || "General";
      const agg = map.get(subj) ?? { correct: 0, answered: 0 };
      agg.correct += s.correct;
      agg.answered += s.answered;
      map.set(subj, agg);
    }
    return [...map.entries()]
      .map(([subject, v]) => ({ subject, pct: Math.round((v.correct / v.answered) * 100), correct: v.correct, answered: v.answered }))
      .sort((a, b) => a.pct - b.pct);
  };

  const courses = await db.prepare("SELECT id, name FROM courses WHERE status='active' ORDER BY name").all() as Course[];
  const aiOn = aiConfigured();

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold text-slate-900">Test Series</h1>
        <p className="text-sm text-slate-500">{isAdmin ? "Every test students see — create, edit questions, publish or delete" : "Build mock tests — publish once you've added questions"}</p>
      </header>

      {/* Create test */}
      <section className="rounded-xl bg-white border border-slate-200 p-6 mb-6">
        <h2 className="text-sm font-semibold text-slate-900 mb-4">Create a test</h2>
        <form action={createTestAction} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <label className="block sm:col-span-2 lg:col-span-1"><span className="block text-xs font-medium text-slate-600 mb-1">Title</span>
            <input name="title" required className={inputCls} placeholder="Full Mock 2" /></label>
          <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">Type</span>
            <select name="type" className={inputCls} defaultValue="mock">
              <option value="mock">Full Mock</option><option value="sectional">Sectional</option><option value="pyq">Previous Year</option><option value="practice">Practice Paper</option>
            </select></label>
          <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">Batch</span>
            <select name="courseId" className={inputCls} defaultValue="">
              <option value="">All batches</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></label>
          <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">Duration (min) · 0 = untimed</span>
            <input name="duration" type="number" min={0} step={5} defaultValue={30} className={inputCls} /></label>
          <label className="block sm:col-span-2 lg:col-span-3"><span className="block text-xs font-medium text-slate-600 mb-1">Description</span>
            <input name="description" className={inputCls} placeholder="Optional" /></label>
          <button className="rounded-lg bg-gold-600 hover:bg-gold-700 text-white text-sm font-medium py-2 px-4 h-[38px]">Create</button>
        </form>
      </section>

      {/* Tests */}
      <div className="space-y-4">
        {tests.length === 0 && <p className="text-sm text-slate-400">No tests yet.</p>}
        {tests.map((t) => (
          <div key={t.id} className="rounded-xl bg-white border border-slate-200 p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`rounded px-2 py-0.5 text-xs font-medium ${t.status === "published" ? "bg-green-50 text-green-700" : "bg-slate-100 text-slate-500"}`}>{t.status}</span>
                  <span className="text-xs text-slate-400 capitalize">{t.type}</span>
                </div>
                <h3 className="text-sm font-semibold text-slate-900 mt-1">{t.title}</h3>
                <p className="text-xs text-slate-400 mt-1">{t.qcount} questions · {t.duration_min} min · {t.course ?? "All batches"} · {t.attempts} attempts{isAdmin && t.author ? ` · by ${t.author}` : ""}</p>
              </div>
              <div className="shrink-0 flex flex-col gap-2">
                <form action={setTestStatusAction}>
                  <input type="hidden" name="testId" value={t.id} />
                  <input type="hidden" name="status" value={t.status === "published" ? "draft" : "published"} />
                  <button disabled={t.status !== "published" && t.qcount === 0}
                    className="w-28 text-xs rounded-md px-3 py-1.5 border border-gold-100 text-gold-700 hover:bg-gold-50 disabled:opacity-40">
                    {t.status === "published" ? "Unpublish" : "Publish"}
                  </button>
                </form>
                <form action={deleteTestAction}>
                  <input type="hidden" name="testId" value={t.id} />
                  <button className="w-28 text-xs rounded-md px-3 py-1.5 border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 hover:bg-red-50">Delete</button>
                </form>
              </div>
            </div>

            {/* Existing questions */}
            {qByTest(t.id).length > 0 && (
              <ol className="mt-4 border-t border-slate-100 pt-3 space-y-1.5">
                {qByTest(t.id).map((q, i) => (
                  <li key={q.id} className="flex items-start justify-between gap-3 text-sm text-slate-700">
                    <span className="min-w-0 flex-1">
                      <span className="text-slate-400 mr-1">{i + 1}.</span>
                      {q.text} <span className="text-xs text-green-700 font-medium">(ans: {q.correct.toUpperCase()})</span>
                      <details className="mt-1">
                        <summary className="cursor-pointer text-xs font-semibold text-blue-600">Edit question</summary>
                        <form action={editQuestionAction} className="mt-2 mb-3 grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                          <input type="hidden" name="questionId" value={q.id} />
                          <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">Section</span>
                            <input name="subject" defaultValue={q.subject} className={inputCls} /></label>
                          <div className="grid grid-cols-2 gap-2">
                            <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">Marks</span>
                              <input name="marks" type="number" step="0.25" min={0} defaultValue={q.marks} className={inputCls} /></label>
                            <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">Negative</span>
                              <input name="negative" type="number" step="0.25" min={0} defaultValue={q.negative} className={inputCls} /></label>
                          </div>
                          <label className="block sm:col-span-2"><span className="block text-xs font-medium text-slate-600 mb-1">Passage (optional)</span>
                            <textarea name="passage" rows={3} defaultValue={q.passage} className={inputCls + " resize-y"} /></label>
                          <label className="block sm:col-span-2"><span className="block text-xs font-medium text-slate-600 mb-1">Question</span>
                            <textarea name="text" required rows={2} defaultValue={q.text} className={inputCls + " resize-y"} /></label>
                          {(["a", "b", "c", "d"] as const).map((o) => (
                            <label key={o} className="block"><span className="block text-xs font-medium text-slate-600 mb-1">Option {o.toUpperCase()}</span>
                              <input name={o} required defaultValue={q[`opt_${o}`]} className={inputCls} /></label>
                          ))}
                          <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">Correct answer</span>
                            <select name="correct" defaultValue={q.correct} className={inputCls}>
                              {["a", "b", "c", "d"].map((o) => <option key={o} value={o}>{o.toUpperCase()}</option>)}
                            </select></label>
                          <label className="block sm:col-span-2"><span className="block text-xs font-medium text-slate-600 mb-1">Solution / explanation</span>
                            <textarea name="explanation" rows={3} defaultValue={q.explanation} className={inputCls + " resize-y"} /></label>
                          <div className="sm:col-span-2 flex justify-end">
                            <button className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-4 py-1.5">Save question</button>
                          </div>
                        </form>
                      </details>
                    </span>
                    <form action={deleteQuestionAction} className="shrink-0">
                      <input type="hidden" name="questionId" value={q.id} />
                      <button title="Delete question" className="text-xs rounded-md px-2 py-0.5 border border-slate-200 text-slate-400 hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition">✕</button>
                    </form>
                  </li>
                ))}
              </ol>
            )}

            {/* Item analysis */}
            {t.attempts > 0 && qByTest(t.id).length > 0 && (
              <details className="mt-3 border-t border-slate-100 pt-3">
                <summary className="text-xs font-medium text-gold-700 cursor-pointer">
                  Analytics · {t.attempts} attempt{t.attempts === 1 ? "" : "s"}{avgPctFor(t.id) !== null ? ` · avg ${avgPctFor(t.id)}%` : ""}
                </summary>

                <div className="mt-3 flex justify-end">
                  <ExportCsvButton
                    filename={`results-${t.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${new Date().toISOString().slice(0, 10)}`}
                    headers={["Rank", "Student", "Score", "Total", "Percent", "Submitted"]}
                    rows={resultRowsFor(t.id)}
                    label="⬇ Export results"
                  />
                </div>

                {/* By section — batch accuracy per subject */}
                {(() => {
                  const bd = subjectBreakdownFor(t.id);
                  if (bd.length < 1) return null;
                  return (
                    <div className="mt-3 rounded-lg bg-slate-50 border border-slate-100 p-3">
                      <p className="text-xs font-semibold text-slate-600 mb-2">By section</p>
                      <div className="space-y-2">
                        {bd.map((s) => {
                          const color = s.pct < 40 ? "var(--error-text)" : s.pct < 70 ? "var(--warning-text)" : "var(--green)";
                          return (
                            <div key={s.subject}>
                              <div className="flex items-center justify-between text-xs mb-0.5">
                                <span className="text-slate-700">{s.subject}</span>
                                <span className="font-semibold tabular-nums" style={{ color }}>{s.pct}% <span className="text-slate-400 font-normal">({s.correct}/{s.answered})</span></span>
                              </div>
                              <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                                <div className="h-full rounded-full" style={{ width: `${s.pct}%`, background: color }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <p className="mt-2 text-[11px] text-slate-400">Weakest sections first — reteach the red/amber ones.</p>
                    </div>
                  );
                })()}

                <p className="mt-3 mb-1 text-xs font-semibold text-slate-600">By question</p>
                <ol className="space-y-3">
                  {qByTest(t.id).map((q, i) => {
                    const s = qStats.get(q.id);
                    const answered = s?.answered ?? 0;
                    const correctPct = answered > 0 ? Math.round((s!.correct / answered) * 100) : null;
                    const barColor = correctPct === null ? "#CBD5E1" : correctPct < 40 ? "var(--error-text)" : correctPct < 70 ? "var(--warning-text)" : "var(--green)";
                    return (
                      <li key={q.id} className="text-sm">
                        <div className="flex items-start justify-between gap-3">
                          <span className="text-slate-700 min-w-0"><span className="text-slate-400 mr-1">{i + 1}.</span>{q.text}</span>
                          <span className="shrink-0 text-xs font-semibold tabular-nums" style={{ color: barColor }}>{correctPct === null ? "—" : `${correctPct}%`}</span>
                        </div>
                        <div className="mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: `${correctPct ?? 0}%`, background: barColor }} />
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          {(["a", "b", "c", "d"] as const).map((opt) => {
                            const n = s?.[opt] ?? 0;
                            const isCorrect = q.correct === opt;
                            return (
                              <span key={opt} className={`text-[11px] rounded px-1.5 py-0.5 ${isCorrect ? "bg-green-50 text-green-700 font-semibold" : "bg-slate-50 text-slate-500"}`}>
                                {opt.toUpperCase()}: {n}{isCorrect ? " ✓" : ""}
                              </span>
                            );
                          })}
                          {answered === 0 && <span className="text-[11px] text-slate-400">No responses yet</span>}
                        </div>
                      </li>
                    );
                  })}
                </ol>
                <p className="mt-3 text-[11px] text-slate-400">Low %s (red) flag hard or ambiguous questions worth reviewing.</p>
              </details>
            )}

            {/* Edit test details */}
            <details className="mt-3 border-t border-slate-100 pt-3">
              <summary className="text-xs font-medium text-gold-700 cursor-pointer">Edit test details</summary>
              <form action={editTestAction} className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                <input type="hidden" name="testId" value={t.id} />
                <label className="block sm:col-span-2 lg:col-span-1"><span className="block text-xs font-medium text-slate-600 mb-1">Title</span>
                  <input name="title" required defaultValue={t.title} className={inputCls} /></label>
                <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">Type</span>
                  <select name="type" className={inputCls} defaultValue={t.type}>
                    <option value="mock">Full Mock</option><option value="sectional">Sectional</option><option value="pyq">Previous Year</option><option value="practice">Practice Paper</option>
                  </select></label>
                <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">Batch</span>
                  <select name="courseId" className={inputCls} defaultValue={t.course_id ?? ""}>
                    <option value="">All batches</option>
                    {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select></label>
                <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">Duration (min) · 0 = untimed</span>
                  <input name="duration" type="number" min={0} step={5} defaultValue={t.duration_min} className={inputCls} /></label>
                <button className="rounded-lg bg-gold-600 hover:bg-gold-700 text-white text-sm font-medium py-2 px-4 h-[38px]">Save</button>
              </form>
            </details>

            {/* Add a comprehension set: one passage + its questions */}
            <details className="mt-3 border-t border-slate-100 pt-3">
              <summary className="text-xs font-medium text-gold-700 cursor-pointer">+ Add a comprehension (passage + 3 questions)</summary>
              <form action={addComprehensionAction} className="mt-3 space-y-3">
                <input type="hidden" name="testId" value={t.id} />
                <select name="subject" className={inputCls + " sm:!w-64"} defaultValue="Legal Reasoning">
                  <option>Legal Reasoning</option><option>English Language</option><option>Logical Reasoning</option>
                  <option>Current Affairs & GK</option><option>Quantitative Techniques</option>
                </select>
                <textarea name="passage" required rows={6} className={inputCls} placeholder={"Comprehension passage — e.g.\nPRINCIPLE: …\nFACTS: …\n\nStudents read this once and answer the questions below."} />
                {[1, 2, 3].map((k) => (
                  <fieldset key={k} className="rounded-lg border border-slate-200 p-3 space-y-2">
                    <legend className="px-1 text-xs font-semibold text-slate-600">Question {k}</legend>
                    <input name={`q${k}_text`} required={k === 1} className={inputCls} placeholder={k === 1 ? "Question text" : "Question text (leave blank to skip)"} />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(["a", "b", "c", "d"] as const).map((o) => (
                        <input key={o} name={`q${k}_${o}`} required={k === 1} className={inputCls} placeholder={`Option ${o.toUpperCase()}`} />
                      ))}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] gap-2">
                      <select name={`q${k}_correct`} className={inputCls} defaultValue="a">
                        <option value="a">Correct: A</option><option value="b">Correct: B</option><option value="c">Correct: C</option><option value="d">Correct: D</option>
                      </select>
                      <input name={`q${k}_explanation`} className={inputCls} placeholder="Explanation shown after the test" />
                    </div>
                  </fieldset>
                ))}
                <button className="rounded-lg bg-gold-600 hover:bg-gold-700 text-white text-sm font-medium py-2 px-4">Add comprehension</button>
              </form>
            </details>

            {/* Add question */}
            <details className="mt-3 border-t border-slate-100 pt-3">
              <summary className="text-xs font-medium text-gold-700 cursor-pointer">+ Add a question</summary>
              <form action={addQuestionAction} className="mt-3 space-y-2">
                <input type="hidden" name="testId" value={t.id} />
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_2fr] gap-2">
                  <input name="subject" className={inputCls} placeholder="Subject (e.g. Legal Reasoning)" />
                  <input name="text" required className={inputCls} placeholder="Question text" />
                </div>
                <textarea name="passage" rows={2} className={inputCls} placeholder="Passage — optional. For a passage with several questions, use “Add a comprehension” above." />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input name="a" required className={inputCls} placeholder="Option A" />
                  <input name="b" required className={inputCls} placeholder="Option B" />
                  <input name="c" required className={inputCls} placeholder="Option C" />
                  <input name="d" required className={inputCls} placeholder="Option D" />
                </div>
                <textarea name="explanation" rows={2} className={inputCls} placeholder="Solution shown in review — why this option is right and the others are not." />
                <div className="flex items-center gap-2">
                  <label className="text-xs text-slate-600">Correct answer</label>
                  <select name="correct" className={inputCls + " !w-24"} defaultValue="a">
                    <option value="a">A</option><option value="b">B</option><option value="c">C</option><option value="d">D</option>
                  </select>
                  <button className="rounded-lg bg-gold-600 hover:bg-gold-700 text-white text-sm font-medium py-2 px-4">Add question</button>
                </div>
              </form>
            </details>

            {/* Generate questions with AI */}
            <details className="mt-2 border-t border-slate-100 pt-3">
              <summary className="text-xs font-semibold cursor-pointer" style={{ color: "#6B4A28" }}>Generate questions with AI</summary>
              {aiOn ? (
                <AiGenerateForm testId={t.id} />
              ) : (
                <p className="mt-2 text-xs text-amber-700">AI generation is off — an admin needs to set <code>GEMINI_API_KEY</code>.</p>
              )}
            </details>
          </div>
        ))}
      </div>
    </div>
  );
}
