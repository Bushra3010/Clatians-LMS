import ConfirmButton from "@/app/components/ConfirmButton";
import { db } from "@/app/lib/db";
import { broadcastAnnouncementAction, editAnnouncementAction, deleteAnnouncementAction } from "@/app/lib/notification-actions";
import RichTextEditor from "@/app/components/manage/RichTextEditor";
import AiText from "@/app/components/AiText";
import { fmtIST } from "@/app/lib/dates";

export const dynamic = "force-dynamic";

type Course = { id: string; name: string };
type Sent = { id: string; title: string; body: string; created_at: string; recipients: number; audience: string };

const inputCls = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-gold-500 focus:ring-1 focus:ring-gold-500 outline-none";

function fmt(iso: string) {
  return fmtIST(iso, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
}

export default async function AdminAnnouncementsPage() {
  const courses = await db.prepare("SELECT id, name FROM courses WHERE status='active' ORDER BY name").all() as Course[];
  const sent = await db.prepare(
    `SELECT id, title, body, audience, recipients, created_at
     FROM announcements ORDER BY created_at DESC LIMIT 100`
  ).all() as Sent[];

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold text-slate-900">Announcements</h1>
        <p className="text-sm text-slate-500">Send a message to students, a batch, parents or teachers — edit or delete it later</p>
      </header>

      <section className="rounded-xl bg-white border border-slate-200 p-6 mb-6 max-w-3xl">
        <form action={broadcastAnnouncementAction} className="space-y-3">
          <label className="block">
            <span className="block text-xs font-medium text-slate-600 mb-1">Title</span>
            <input name="title" required className={inputCls} placeholder="Mock test schedule released" />
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-slate-600 mb-1">Message</span>
            <RichTextEditor name="body" rows={5} placeholder="Write your announcement…" />
          </label>
          <label className="block sm:w-64">
            <span className="block text-xs font-medium text-slate-600 mb-1">Audience</span>
            <select name="courseId" className={inputCls} defaultValue="">
              <option value="">All students</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.name} only</option>)}
              <option value="__parents">All parents</option>
              <option value="__teachers">All teachers</option>
            </select>
          </label>
          <button className="rounded-lg bg-gold-600 hover:bg-gold-700 text-white text-sm font-medium py-2 px-5">Send announcement</button>
          <p className="text-xs text-slate-400">Delivered to the notification inbox in the app.</p>
        </form>
      </section>

      <h2 className="text-sm font-semibold text-slate-900 mb-3">Recent broadcasts</h2>
      <div className="space-y-3 max-w-3xl">
        {sent.length === 0 && <p className="text-sm text-slate-400">No announcements sent yet.</p>}
        {sent.map((s) => (
          <div key={s.id} className="rounded-xl bg-white border border-slate-200 p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-slate-900">{s.title}</p>
              <span className="text-xs text-slate-400 shrink-0">{fmt(s.created_at)}</span>
            </div>
            {s.body && <div className="text-sm text-slate-600 mt-1" style={{ lineHeight: 1.6 }}><AiText text={s.body} /></div>}
            <div className="flex items-center gap-2 mt-2">
              <span className="rounded bg-gold-50 text-gold-700 px-2 py-0.5 text-xs font-medium">{s.audience}</span>
              <span className="text-xs text-slate-400">Sent to {s.recipients} {s.recipients === 1 ? "person" : "people"}</span>
            </div>
            <div className="mt-3 border-t border-slate-100 pt-3 flex flex-wrap items-start gap-3">
              <details className="flex-1 min-w-[240px]">
                <summary className="cursor-pointer text-xs font-semibold text-blue-600">Edit</summary>
                <form action={editAnnouncementAction} className="mt-3 space-y-2">
                  <input type="hidden" name="announcementId" value={s.id} />
                  <input name="title" required defaultValue={s.title} className={inputCls} aria-label="Title" />
                  <RichTextEditor name="body" defaultValue={s.body} rows={4} />
                  <div className="flex justify-end"><button className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-4 py-1.5">Save changes</button></div>
                </form>
              </details>
              <form action={deleteAnnouncementAction}>
                <input type="hidden" name="announcementId" value={s.id} />
                <ConfirmButton message="Delete this announcement? Students will no longer see it." className="text-xs font-semibold text-red-600 hover:underline">Delete</ConfirmButton>
              </form>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
