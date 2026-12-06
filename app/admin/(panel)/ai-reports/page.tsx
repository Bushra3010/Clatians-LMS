import { requireAdmin } from "@/app/lib/auth";
import { db } from "@/app/lib/db";
import { fmtIST } from "@/app/lib/dates";
import { resolveAiReportAction } from "@/app/lib/ai-report-actions";

export const dynamic = "force-dynamic";

type Row = { id: string; source: string; reason: string; note: string; content: string; status: string; created_at: string; name: string | null; email: string | null };

const SOURCE: Record<string, string> = { tutor: "AI Tutor", explain: "Answer explanation", coach: "Study Coach", practice: "AI Practice", "ai-test": "AI Test", vocab: "Vocab Builder" };
const REASON: Record<string, string> = { wrong: "Wrong or misleading", offensive: "Offensive or harmful", other: "Something else" };

/** AI answers, questions and plans that users reported from the app. */
export default async function AiReportsPage() {
  await requireAdmin();
  const rows = await db.prepare(
    `SELECT r.id, r.source, r.reason, r.note, r.content, r.status, r.created_at, u.name, u.email
     FROM ai_reports r LEFT JOIN users u ON u.id = r.user_id
     ORDER BY (r.status = 'open') DESC, r.created_at DESC LIMIT 300`
  ).all() as Row[];
  const open = rows.filter((r) => r.status === "open").length;

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">AI Reports</h1>
        <p className="text-sm text-slate-500 mt-1">AI content that students reported as wrong or harmful. {open} open.</p>
      </div>
      {rows.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">No reports yet.</div>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <div key={r.id} className={`rounded-xl border bg-white p-4 ${r.status === "open" ? "border-amber-300" : "border-slate-200 opacity-70"}`}>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">{SOURCE[r.source] ?? r.source}</span>
                <span className={`rounded-full px-2 py-0.5 font-semibold ${r.reason === "offensive" ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-700"}`}>{REASON[r.reason] ?? r.reason}</span>
                <span className="text-slate-500">{r.name ?? "Deleted user"}{r.email ? ` · ${r.email}` : ""} · {fmtIST(r.created_at, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
                {r.status === "open" ? (
                  <form action={resolveAiReportAction.bind(null, r.id)} className="ml-auto">
                    <button className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white">Mark resolved</button>
                  </form>
                ) : <span className="ml-auto text-slate-400">Resolved</span>}
              </div>
              {r.note && <p className="mt-2 text-sm text-slate-800"><strong>Note:</strong> {r.note}</p>}
              <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs text-slate-700">{r.content}</pre>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
