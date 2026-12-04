import FileUploadField from "@/app/components/FileUploadField";
import RichTextEditor from "@/app/components/manage/RichTextEditor";
import { CLAT_SUBJECTS } from "@/app/lib/subjects";
import { saveContentAction } from "@/app/lib/content-crud-actions";

export type ContentDefaults = {
  id: string; title: string; type: string; body: string; description: string;
  subject: string; topic: string; course_id: string | null; status: string;
};

const inp = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none";

/**
 * Add or edit one piece of study material — the same form for admin and
 * teachers. With `item` it edits; without, it creates.
 */
export default function ContentForm({ item, courses, isAdmin, submitLabel }: {
  item?: ContentDefaults; courses: { id: string; name: string }[]; isAdmin: boolean; submitLabel?: string;
}) {
  const isLink = !!item && /^https?:\/\//i.test(item.body.trim());
  const link = isLink ? item!.body.trim() : "";
  const text = item ? (isLink ? item.description : item.body) : "";
  return (
    <form action={saveContentAction} className="space-y-3">
      {item && <input type="hidden" name="contentId" value={item.id} />}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <L label="Type">
          <select name="type" defaultValue={item?.type ?? "video"} className={inp}>
            <option value="video">Video lecture</option>
            <option value="notes">Study notes</option>
            <option value="practice">Practice questions</option>
            <option value="current-affairs">Current affairs</option>
          </select>
        </L>
        <L label="Title" className="sm:col-span-2"><input name="title" required defaultValue={item?.title ?? ""} className={inp} placeholder="e.g. Legal Reasoning: Torts Basics" /></L>
        <L label="Subject (CLAT section)">
          <select name="subject" defaultValue={item?.subject ?? ""} className={inp}>
            <option value="">— Pick a section —</option>
            {CLAT_SUBJECTS.map((s) => <option key={s.slug} value={s.name}>{s.name}</option>)}
          </select>
        </L>
        <L label="Topic"><input name="topic" maxLength={120} defaultValue={item?.topic ?? ""} className={inp} placeholder="e.g. Law of Torts" /></L>
        <L label="Batch / course">
          <select name="courseId" defaultValue={item?.course_id ?? ""} className={inp}>
            <option value="">— Free for everyone —</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </L>
      </div>

      <div>
        <span className="block text-xs font-medium text-slate-600 mb-1">Upload a file (PDF / video / image) — optional</span>
        <FileUploadField accept=".pdf,.doc,.docx,.ppt,.pptx,video/*,image/*" hint={link ? "Uploading a new file replaces the current link." : "Or paste a link below. Max 50 MB."} />
      </div>
      <L label="Link (YouTube, PDF or web page)"><input name="link" type="url" defaultValue={link} className={inp} placeholder="https://…" /></L>
      <div>
        <span className="block text-xs font-medium text-slate-600 mb-1">Notes / description (formatted — students see this)</span>
        <RichTextEditor name="text" defaultValue={text} rows={8} placeholder="Write the notes, questions or a description…" />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {isAdmin && item && (
          <label className="flex items-center gap-2 text-xs text-slate-600">Status
            <select name="status" defaultValue={item.status} className="rounded-md border border-slate-300 px-2 py-1 text-xs">
              <option value="approved">Approved (live)</option>
              <option value="pending">Pending</option>
              <option value="rejected">Rejected</option>
            </select>
          </label>
        )}
        <button className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-5 py-2">
          {submitLabel ?? (item ? "Save changes" : isAdmin ? "Publish" : "Submit for approval")}
        </button>
      </div>
    </form>
  );
}

function L({ label, className = "", children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-xs font-medium text-slate-600 mb-1">{label}</span>
      {children}
    </label>
  );
}
