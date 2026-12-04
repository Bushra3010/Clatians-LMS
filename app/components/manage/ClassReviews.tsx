import { db } from "@/app/lib/db";
import { fmtIST } from "@/app/lib/dates";
import { deleteClassReviewAction } from "@/app/lib/review-actions";

/**
 * Class reviews for the staff panels. `teacherId` scopes it to one teacher's
 * classes (teacher panel, where students stay anonymous); null shows every
 * teacher with names (admin panel).
 */
type Row = { class_id: string; user_id: string; title: string; start_at: string; teacher: string | null; batch: string | null; rating: number; comment: string; created_at: string; student: string };

const stars = (n: number) => "★".repeat(Math.round(n)) + "☆".repeat(5 - Math.round(n));
const fmt = (iso: string) => fmtIST(iso, { day: "numeric", month: "short", year: "numeric" });

export default async function ClassReviews({ teacherId }: { teacherId: string | null }) {
  const rows = await db.prepare(
    `SELECT r.class_id, r.user_id, lc.title, lc.start_at, t.name AS teacher, c.name AS batch, r.rating, r.comment, r.created_at, s.name AS student
     FROM class_reviews r
     JOIN live_classes lc ON lc.id = r.class_id
     LEFT JOIN users t ON t.id = lc.teacher_id
     LEFT JOIN courses c ON c.id = lc.course_id
     JOIN users s ON s.id = r.user_id
     ${teacherId ? "WHERE lc.teacher_id = ?" : ""}
     ORDER BY r.created_at DESC`
  ).all(...(teacherId ? [teacherId] : [])) as Row[];

  const avg = rows.length ? rows.reduce((n, r) => n + r.rating, 0) / rows.length : 0;
  const byClass = new Map<string, { title: string; start_at: string; teacher: string | null; batch: string | null; sum: number; n: number }>();
  const byTeacher = new Map<string, { sum: number; n: number; classes: Set<string> }>();
  for (const r of rows) {
    const c = byClass.get(r.class_id) ?? { title: r.title, start_at: r.start_at, teacher: r.teacher, batch: r.batch, sum: 0, n: 0 };
    c.sum += r.rating; c.n++; byClass.set(r.class_id, c);
    const tk = r.teacher ?? "Unassigned";
    const t = byTeacher.get(tk) ?? { sum: 0, n: 0, classes: new Set() };
    t.sum += r.rating; t.n++; t.classes.add(r.class_id); byTeacher.set(tk, t);
  }
  const low = rows.filter((r) => r.rating <= 2).length;

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Class Reviews</h1>
        <p className="text-sm text-slate-500 mt-1">
          Students rate each class after it ends.{teacherId ? " Reviews are anonymous." : ""}
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { l: "Average rating", v: rows.length ? `${avg.toFixed(1)} / 5` : "—", s: rows.length ? stars(avg) : "No reviews yet" },
          { l: "Reviews", v: String(rows.length), s: "in total" },
          { l: "Classes reviewed", v: String(byClass.size), s: "with at least one review" },
          { l: "Low ratings", v: String(low), s: "1–2 stars" },
        ].map((k) => (
          <div key={k.l} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">{k.l}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{k.v}</p>
            <p className="text-xs text-amber-600 mt-0.5">{k.s}</p>
          </div>
        ))}
      </div>

      {!teacherId && byTeacher.size > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 font-semibold text-slate-900">By teacher</div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr><th className="text-left px-4 py-2">Teacher</th><th className="text-left px-4 py-2">Average</th><th className="text-right px-4 py-2">Reviews</th><th className="text-right px-4 py-2">Classes</th></tr>
            </thead>
            <tbody>
              {[...byTeacher.entries()].sort((a, b) => b[1].sum / b[1].n - a[1].sum / a[1].n).map(([name, t]) => (
                <tr key={name} className="border-t border-slate-100">
                  <td className="px-4 py-2.5 font-medium text-slate-900">{name}</td>
                  <td className="px-4 py-2.5"><span className="text-amber-500">{stars(t.sum / t.n)}</span> <span className="text-slate-600">{(t.sum / t.n).toFixed(1)}</span></td>
                  <td className="px-4 py-2.5 text-right text-slate-600">{t.n}</td>
                  <td className="px-4 py-2.5 text-right text-slate-600">{t.classes.size}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {byClass.size > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 font-semibold text-slate-900">By class</div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr><th className="text-left px-4 py-2">Class</th>{!teacherId && <th className="text-left px-4 py-2">Teacher</th>}<th className="text-left px-4 py-2">Average</th><th className="text-right px-4 py-2">Reviews</th></tr>
            </thead>
            <tbody>
              {[...byClass.entries()].sort((a, b) => b[1].start_at.localeCompare(a[1].start_at)).map(([id, c]) => (
                <tr key={id} className="border-t border-slate-100">
                  <td className="px-4 py-2.5"><span className="font-medium text-slate-900">{c.title}</span><span className="block text-xs text-slate-500">{c.batch ?? "Free class"} · {fmt(c.start_at)}</span></td>
                  {!teacherId && <td className="px-4 py-2.5 text-slate-600">{c.teacher ?? "—"}</td>}
                  <td className="px-4 py-2.5"><span className="text-amber-500">{stars(c.sum / c.n)}</span> <span className="text-slate-600">{(c.sum / c.n).toFixed(1)}</span></td>
                  <td className="px-4 py-2.5 text-right text-slate-600">{c.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="px-4 py-3 border-b border-slate-100 font-semibold text-slate-900">Latest comments</div>
        {rows.filter((r) => r.comment).length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-slate-500">No written feedback yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.filter((r) => r.comment).slice(0, 50).map((r, i) => (
              <li key={i} className="px-4 py-3">
                <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
                  <span><span className="text-amber-500 text-sm">{stars(r.rating)}</span> · {r.title}{!teacherId && r.teacher ? ` · ${r.teacher}` : ""}</span>
                  <span>{fmt(r.created_at)}</span>
                </div>
                <p className="mt-1 text-sm text-slate-800">{r.comment}</p>
                <div className="mt-0.5 flex items-center justify-between gap-3">
                  <p className="text-xs text-slate-400">{teacherId ? "A student" : r.student}</p>
                  {!teacherId && (
                    <form action={deleteClassReviewAction}>
                      <input type="hidden" name="classId" value={r.class_id} />
                      <input type="hidden" name="userId" value={r.user_id} />
                      <button className="text-xs text-red-600 hover:underline">Delete</button>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
