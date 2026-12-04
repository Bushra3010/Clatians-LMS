import ContentForm from "@/app/components/manage/ContentForm";
import { db } from "@/app/lib/db";
import { requireRole } from "@/app/lib/auth";
import { deleteContentAction } from "../../actions";
import CurrentAffairsGenerator from "./CurrentAffairsGenerator";
import { aiConfigured } from "@/app/lib/ai";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // AI digest generation can take longer than 10s

type Row = {
  id: string;
  title: string;
  type: string;
  body: string;
  description: string;
  subject: string;
  topic: string;
  course_id: string | null;
  status: string;
  course: string | null;
  created_at: string;
};
type Course = { id: string; name: string };

const typeLabel: Record<string, string> = {
  video: "Video",
  notes: "Notes",
  practice: "Practice",
  "current-affairs": "Current Affairs",
};

const statusBadge: Record<string, string> = {
  pending: "bg-amber-50 text-amber-700",
  approved: "bg-green-50 text-green-700",
  rejected: "bg-red-50 text-red-600",
};

export default async function TeacherContentPage() {
  const user = await requireRole(["teacher", "admin"]);

  const rows = await db
    .prepare(
      `SELECT ct.id, ct.title, ct.type, ct.body, ct.description, ct.subject, ct.topic, ct.course_id, ct.status, ct.created_at, c.name AS course
       FROM content ct LEFT JOIN courses c ON c.id = ct.course_id
       WHERE ct.author_id = ?
       ORDER BY CASE ct.status WHEN 'pending' THEN 0 WHEN 'rejected' THEN 1 ELSE 2 END, ct.created_at DESC`
    )
    .all(user.id) as Row[];

  const courses = await db
    .prepare("SELECT id, name FROM courses WHERE status='active' ORDER BY name")
    .all() as Course[];

  const aiOn = aiConfigured();

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold text-slate-900">My Content</h1>
        <p className="text-sm text-slate-500">
          Submit lectures, notes and practice sets — they go live once an admin approves them.
        </p>
      </header>

      {/* Create content */}
      <section className="rounded-xl bg-white border border-slate-200 p-6 mb-6">
        <h2 className="text-sm font-semibold text-slate-900 mb-4">Submit new content</h2>
        <ContentForm courses={courses} isAdmin={false} />
      </section>

      {/* AI current-affairs digest generator */}
      {aiOn && <CurrentAffairsGenerator courses={courses} />}

      {/* My submissions */}
      <div className="space-y-3">
        {rows.length === 0 && (
          <p className="text-sm text-slate-400">No submissions yet.</p>
        )}
        {rows.map((r) => (
          <div
            key={r.id}
            className="rounded-xl bg-white border border-slate-200 p-5 flex items-start justify-between gap-4"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-slate-500">{typeLabel[r.type] ?? r.type}</span>
                <span className={`rounded px-2 py-0.5 text-xs font-medium ${statusBadge[r.status]}`}>
                  {r.status}
                </span>
              </div>
              <h3 className="text-sm font-semibold text-slate-900 mt-1">{r.title}</h3>
              {r.body && <p className="text-sm text-slate-500 mt-0.5 line-clamp-2">{r.body}</p>}
              <p className="text-xs text-slate-400 mt-2">{r.course ?? "Free for everyone"}</p>
              <details className="mt-3">
                <summary className="cursor-pointer text-xs font-semibold text-blue-600">Edit{r.status === "approved" ? " (goes back for approval)" : ""}</summary>
                <div className="mt-3"><ContentForm item={r} courses={courses} isAdmin={false} /></div>
              </details>
            </div>

            <form action={deleteContentAction} className="shrink-0">
              <input type="hidden" name="contentId" value={r.id} />
              <button className="text-xs rounded-md px-3 py-1.5 border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-red-600 hover:border-red-200 transition">
                Withdraw
              </button>
            </form>
          </div>
        ))}
      </div>
    </div>
  );
}

