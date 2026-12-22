import ConfirmButton from "@/app/components/ConfirmButton";
import { db } from "@/app/lib/db";
import { requireRole } from "@/app/lib/auth";
import { cancelSlotAction, createSlotAction, editSlotAction } from "@/app/lib/slot-actions";
import { fmtIST, toDatetimeLocalIST } from "@/app/lib/dates";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  teacher_id: string;
  start_at: string;
  duration_min: number;
  status: string;
  topic: string;
  teacher: string | null;
  student: string | null;
};

const statusBadge: Record<string, string> = {
  open: "bg-gold-50 text-gold-700",
  booked: "bg-green-50 text-green-700",
  cancelled: "bg-slate-100 text-slate-500",
};

function fmt(iso: string) {
  return fmtIST(iso, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
}

export default async function AdminSlotsPage() {
  await requireRole(["admin"]);

  const rows = await db
    .prepare(
      `SELECT s.id, s.start_at, s.duration_min, s.status, s.topic, s.teacher_id,
              t.name AS teacher, u.name AS student
       FROM booking_slots s
       LEFT JOIN users t ON t.id = s.teacher_id
       LEFT JOIN users u ON u.id = s.booked_by
       ORDER BY CASE s.status WHEN 'booked' THEN 0 WHEN 'open' THEN 1 ELSE 2 END, s.start_at ASC`
    )
    .all() as Row[];

  const stat = (s: string) => rows.filter((r) => r.status === s).length;
  const teachers = await db.prepare("SELECT id, name FROM users WHERE role IN ('teacher','admin') AND status = 'active' ORDER BY role DESC, name").all() as { id: string; name: string }[];

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold text-slate-900">Mentorship Slots</h1>
        <p className="text-sm text-slate-500">1:1 mentorship / doubt-clearing slots students book — publish, change or cancel them for any faculty</p>
      </header>

      <section className="rounded-xl bg-white border border-slate-200 p-5 mb-6">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">Publish slots</h2>
        <form action={createSlotAction} className="grid grid-cols-1 sm:grid-cols-[2fr_2fr_1fr_1fr_auto] gap-3 items-end">
          <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">Faculty</span>
            <select name="teacherId" className={inp}>{teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">First slot starts</span>
            <input name="startAt" type="datetime-local" required className={inp} /></label>
          <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">Minutes each</span>
            <input name="duration" type="number" min={10} max={120} step={5} defaultValue={30} className={inp} /></label>
          <label className="block"><span className="block text-xs font-medium text-slate-600 mb-1">How many (back to back)</span>
            <input name="count" type="number" min={1} max={8} defaultValue={1} className={inp} /></label>
          <button className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2 h-[38px]">Publish</button>
        </form>
      </section>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3 mb-6 max-w-md">
        {[
          { label: "Booked", value: stat("booked"), cls: "text-green-700" },
          { label: "Open", value: stat("open"), cls: "text-gold-700" },
          { label: "Cancelled", value: stat("cancelled"), cls: "text-slate-500" },
        ].map((s) => (
          <div key={s.label} className="rounded-xl bg-white border border-slate-200 p-4 text-center">
            <p className={`text-2xl font-bold ${s.cls}`}>{s.value}</p>
            <p className="text-xs text-slate-500 mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Slot list */}
      <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
        {rows.length === 0 ? (
          <p className="text-sm text-slate-400 p-6">No slots published yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {rows.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-4 p-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`rounded px-2 py-0.5 text-xs font-medium capitalize ${statusBadge[r.status]}`}>{r.status}</span>
                    <span className="text-sm font-medium text-slate-900">{fmt(r.start_at)}</span>
                    <span className="text-xs text-slate-400">{r.duration_min} min</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {r.teacher ?? "Unknown faculty"}
                    {r.status === "booked" && <> · booked by <span className="font-medium text-slate-700">{r.student ?? "a student"}</span>{r.topic ? ` · “${r.topic}”` : ""}</>}
                  </p>
                </div>
                {r.status !== "cancelled" && (
                  <details className="shrink-0">
                    <summary className="cursor-pointer text-xs font-semibold text-blue-600">Edit</summary>
                    <form action={editSlotAction} className="mt-2 flex flex-wrap items-end gap-2">
                      <input type="hidden" name="slotId" value={r.id} />
                      <select name="teacherId" defaultValue={r.teacher_id} className={inp + " !w-40"} aria-label="Faculty">{teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
                      <input name="startAt" type="datetime-local" required defaultValue={toDatetimeLocalIST(r.start_at)} className={inp + " !w-52"} aria-label="Starts at" />
                      <input name="duration" type="number" min={10} max={120} step={5} defaultValue={r.duration_min} className={inp + " !w-20"} aria-label="Minutes" />
                      <button className="rounded-md bg-blue-600 text-white text-xs font-semibold px-3 py-2">Save</button>
                    </form>
                  </details>
                )}
                {r.status !== "cancelled" && (
                  <form action={cancelSlotAction} className="shrink-0">
                    <input type="hidden" name="slotId" value={r.id} />
                    <ConfirmButton message="Cancel this slot? A student who booked it is told." className="text-xs rounded-md px-3 py-1.5 border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition">
                      Cancel
                    </ConfirmButton>
                  </form>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const inp = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none";
