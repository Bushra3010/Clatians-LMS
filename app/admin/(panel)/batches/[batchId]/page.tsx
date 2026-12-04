import Link from "next/link";
import { db } from "@/app/lib/db";
import { requireAdmin } from "@/app/lib/auth";
import { setBatchStatusAction, deleteBatchAction, editBatchAction } from "../../../actions";
import RichTextEditor from "@/app/components/manage/RichTextEditor";

export const dynamic = "force-dynamic";

export default async function BatchDetailPage({ params }: { params: Promise<{ batchId: string }> }) {
  await requireAdmin();
  const { batchId } = await params;

  const batch = await db.prepare(
    `SELECT b.*, c.name AS course_name FROM batches b
     LEFT JOIN courses c ON c.id = b.course_id
     WHERE b.id = ?`
  ).get(batchId) as { id: string; name: string; course_name: string | null; course_id: string | null; category: string; exam: string; batch_code: string; start_date: string; end_date: string; duration: string; schedule: string; mode: string; seats: number; filled: number; fee: number; original_fee: number; emi: string; offer: string; status: string; language: string; batch_type: string; description: string; chips: string; highlights: string; syllabus: string } | undefined;

  if (!batch) return <div className="p-6 text-red-600">Batch not found</div>;
  const courses = await db.prepare("SELECT id, name FROM courses ORDER BY name").all() as { id: string; name: string }[];

  // The roster is the batch's own enrollments — course enrollments are broader.
  const enrolled = await db.prepare(
    `SELECT u.id, u.name, u.email, be.amount, be.created_at
     FROM batch_enrollments be JOIN users u ON u.id = be.user_id
     WHERE be.batch_id = ? AND be.status = 'active' ORDER BY u.name`
  ).all(batch.id) as { id: string; name: string; email: string; amount: number; created_at: string }[];

  const highlights: string[] = (() => {
    try {
      const v = JSON.parse(batch.highlights || "[]");
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  })();

  const seatPct = batch.seats > 0 ? Math.round((batch.filled / batch.seats) * 100) : 0;
  const availableSeats = batch.seats - batch.filled;
  const isFillingFast = availableSeats <= 5 && availableSeats > 0;

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="flex items-start justify-between mb-6">
        <div>
          <Link href="/admin/batches" className="text-sm text-slate-500 hover:text-slate-900">← Back to Batches</Link>
          <h1 className="text-2xl font-semibold text-slate-900 mt-1">{batch.name}</h1>
          <p className="text-sm text-slate-500">{[batch.course_name, batch.mode, batch.language].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="flex gap-2">
          <form action={setBatchStatusAction}>
            <input type="hidden" name="batchId" value={batch.id} />
            <input type="hidden" name="status" value={batch.status === "archived" ? "upcoming" : "archived"} />
            <button className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50">{batch.status === "archived" ? "Reactivate" : "Archive"}</button>
          </form>
          <form action={deleteBatchAction}>
            <input type="hidden" name="batchId" value={batch.id} />
            <button className="rounded-lg border border-red-200 text-red-600 px-3 py-1.5 text-sm hover:bg-red-50">Delete</button>
          </form>
        </div>
      </div>

      {/* Status cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="rounded-xl bg-white border border-slate-200 p-5">
          <p className="text-xs font-medium text-slate-500">Status</p>
          <p className="mt-1 text-lg font-semibold text-slate-900 capitalize">{batch.status}</p>
          {batch.status === "ongoing" && <span className="inline-block mt-1 text-xs font-medium text-green-700 bg-green-50 px-2 py-0.5 rounded">Running</span>}
          {isFillingFast && <span className="inline-block ml-1 text-xs font-medium text-red-700 bg-red-50 px-2 py-0.5 rounded">Filling Fast</span>}
        </div>
        <div className="rounded-xl bg-white border border-slate-200 p-5">
          <p className="text-xs font-medium text-slate-500">Enrollment</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">{batch.filled} / {batch.seats}</p>
          <div className="mt-2 h-2 rounded-full bg-slate-100 overflow-hidden">
            <div className={`h-full rounded-full ${seatPct >= 80 ? "bg-red-500" : "bg-gold-500"}`} style={{ width: `${seatPct}%` }} />
          </div>
          <p className="mt-1 text-xs text-slate-500">{availableSeats} seats remaining</p>
        </div>
        <div className="rounded-xl bg-white border border-slate-200 p-5">
          <p className="text-xs font-medium text-slate-500">Fee</p>
          <p className="mt-1 text-lg font-semibold text-gold-700">₹{batch.fee.toLocaleString("en-IN")}</p>
          {batch.start_date && <p className="mt-1 text-xs text-slate-500">{batch.start_date} → {batch.end_date || "TBD"}</p>}
        </div>
      </div>

      {/* Edit everything students see about this batch */}
      <details className="rounded-xl bg-white border border-slate-200 mb-6 group" open={false}>
        <summary className="cursor-pointer list-none px-5 py-4 flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-900">Edit batch details</span>
          <span className="rounded-lg bg-blue-600 text-white text-xs font-semibold px-3 py-1.5 group-open:bg-slate-200 group-open:text-slate-700">Edit</span>
        </summary>
        <form action={editBatchAction} className="border-t border-slate-100 p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <input type="hidden" name="batchId" value={batch.id} />
          <F label="Batch name" span><input name="name" required defaultValue={batch.name} className={inp} /></F>
          <F label="Course">
            <select name="courseId" defaultValue={batch.course_id ?? ""} className={inp}>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </F>
          <F label="Category">
            <select name="category" defaultValue={batch.category} className={inp}>
              {withCurrent(["offline", "online", "mock"], batch.category).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </F>
          <F label="Exam"><input name="exam" defaultValue={batch.exam ?? ""} className={inp} placeholder="CLAT 2027" /></F>
          <F label="Batch code"><input name="batchCode" defaultValue={batch.batch_code ?? ""} className={inp} /></F>
          <F label="Start date"><input name="startDate" type="date" defaultValue={batch.start_date ?? ""} className={inp} /></F>
          <F label="End date"><input name="endDate" type="date" defaultValue={batch.end_date ?? ""} className={inp} /></F>
          <F label="Duration"><input name="duration" defaultValue={batch.duration ?? ""} className={inp} placeholder="10 months" /></F>
          <F label="Schedule"><input name="schedule" defaultValue={batch.schedule ?? ""} className={inp} placeholder="Mon–Fri, 6–8 PM" /></F>
          <F label="Mode">
            <select name="mode" defaultValue={batch.mode ?? ""} className={inp}>
              {withCurrent(["Offline", "Online Live", "Online Recorded", "Hybrid"], batch.mode).map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </F>
          <F label="Language">
            <select name="language" defaultValue={batch.language || "Hinglish"} className={inp}>
              {withCurrent(["Hinglish", "English", "Bilingual"], batch.language).map((l) => <option key={l}>{l}</option>)}
            </select>
          </F>
          <F label="Batch type"><input name="batchType" defaultValue={batch.batch_type ?? ""} className={inp} placeholder="Weekend / Regular" /></F>
          <F label="Seats"><input name="seats" type="number" min={0} defaultValue={batch.seats} className={inp} /></F>
          <F label="Fee (₹)"><input name="fee" type="number" min={0} defaultValue={batch.fee} className={inp} /></F>
          <F label="Original fee (₹, shown struck out)"><input name="originalFee" type="number" min={0} defaultValue={batch.original_fee ?? 0} className={inp} /></F>
          <F label="EMI text"><input name="emi" defaultValue={batch.emi ?? ""} className={inp} placeholder="₹2,000/month" /></F>
          <F label="Offer text" span><input name="offer" defaultValue={batch.offer ?? ""} className={inp} placeholder="Early bird 20% off" /></F>
          <F label="Highlights (one per line)" full><textarea name="highlights" rows={4} defaultValue={highlights.join("\n")} className={inp} /></F>
          <F label="Description" full><RichTextEditor name="description" defaultValue={batch.description ?? ""} rows={6} /></F>
          <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
            <button className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-5 py-2">Save changes</button>
          </div>
        </form>
      </details>

      {highlights.length > 0 && (
        <div className="rounded-xl bg-white border border-slate-200 p-5 mb-6">
          <h3 className="text-sm font-semibold text-slate-900 mb-2">Highlights</h3>
          <ul className="list-disc pl-5 text-sm text-slate-600 space-y-1">
            {highlights.map((h, i) => <li key={i}>{h}</li>)}
          </ul>
        </div>
      )}

      {/* Enrolled students */}
      <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Enrolled Students ({enrolled.length})</h3>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200">
              <th className="text-left px-4 py-3 font-medium text-slate-600">Name</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Email</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Paid</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Enrolled</th>
            </tr>
          </thead>
          <tbody>
            {enrolled.length === 0 ? (
              <tr><td colSpan={4} className="text-center text-slate-400 py-8">No students enrolled yet.</td></tr>
            ) : enrolled.map((s) => (
              <tr key={s.id} className="border-b border-slate-100 hover:bg-slate-50">
                <td className="px-4 py-3 font-medium text-slate-900">{s.name}</td>
                <td className="px-4 py-3 text-slate-600">{s.email}</td>
                <td className="px-4 py-3 text-slate-600">{s.amount > 0 ? `₹${s.amount.toLocaleString("en-IN")}` : "Free"}</td>
                <td className="px-4 py-3 text-slate-500">{s.created_at?.slice(0, 10) || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const inp = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none";

function F({ label, span, full, children }: { label: string; span?: boolean; full?: boolean; children: React.ReactNode }) {
  return (
    <label className={`block ${full ? "sm:col-span-2 lg:col-span-3" : span ? "sm:col-span-2" : ""}`}>
      <span className="block text-xs font-medium text-slate-600 mb-1">{label}</span>
      {children}
    </label>
  );
}

/** A fixed list of choices plus whatever the batch already has, so editing never silently changes it. */
function withCurrent(list: string[], current: string | null | undefined): string[] {
  return current && !list.includes(current) ? [current, ...list] : list;
}
