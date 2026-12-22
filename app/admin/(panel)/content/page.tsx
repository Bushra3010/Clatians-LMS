import ConfirmButton from "@/app/components/ConfirmButton";
import { db } from "@/app/lib/db";
import { setContentStatusAction } from "../../actions";
import ListFilter from "@/app/components/ListFilter";
import ExportCsvButton from "@/app/components/ExportCsvButton";
import BulkContentBar from "@/app/components/BulkContentBar";
import { fmtIST } from "@/app/lib/dates";
import ContentForm from "@/app/components/manage/ContentForm";
import AiText from "@/app/components/AiText";
import { deleteAnyContentAction } from "@/app/lib/content-crud-actions";

export const dynamic = "force-dynamic";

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
  author: string | null;
  course: string | null;
  created_at: string;
};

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

export default async function ContentPage({ searchParams }: { searchParams: Promise<{ show?: string; type?: string }> }) {
  const { show = "all", type: typeFilter = "all" } = await searchParams;
  const courses = await db.prepare("SELECT id, name FROM courses ORDER BY name").all() as { id: string; name: string }[];
  const all = await db
    .prepare(
      `SELECT ct.id, ct.title, ct.type, ct.body, ct.description, ct.subject, ct.topic, ct.course_id, ct.status, ct.created_at,
              u.name AS author, c.name AS course
       FROM content ct
       LEFT JOIN users u ON u.id = ct.author_id
       LEFT JOIN courses c ON c.id = ct.course_id
       ORDER BY CASE ct.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, ct.created_at DESC`
    )
    .all() as Row[];

  const pending = all.filter((r) => r.status === "pending").length;
  const rows = all.filter((r) => (show === "all" || r.status === show) && (typeFilter === "all" || r.type === typeFilter));
  const q = (k: string, v: string) => {
    const p = new URLSearchParams({ show, type: typeFilter, [k]: v });
    return `?${p.toString()}`;
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Content</h1>
          <p className="text-sm text-slate-500">
            Videos, notes, practice and current affairs students see · {all.length} items · {pending} awaiting approval
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ListFilter selector="#content-list > [data-content]" placeholder="Search title, author, type…" emptyId="content-empty" />
          <ExportCsvButton
            filename={`content-${new Date().toISOString().slice(0, 10)}`}
            headers={["Title", "Type", "Status", "Author", "Batch", "Submitted"]}
            rows={rows.map((r) => [r.title, r.type, r.status, r.author ?? "", r.course ?? "", fmtIST(r.created_at, { day: "numeric", month: "short", year: "numeric" })])}
          />
        </div>
      </header>

      {/* Add new material (admin uploads go live straight away) */}
      <details className="rounded-xl bg-white border border-slate-200 mb-6" open={all.length === 0}>
        <summary className="cursor-pointer list-none px-5 py-4 flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-900">Add new content</span>
          <span className="rounded-lg bg-blue-600 text-white text-xs font-semibold px-3 py-1.5">+ New</span>
        </summary>
        <div className="border-t border-slate-100 p-5"><ContentForm courses={courses} isAdmin /></div>
      </details>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 mb-4 text-sm">
        {[["all", "All"], ["pending", `Pending (${pending})`], ["approved", "Approved"], ["rejected", "Rejected"]].map(([k, l]) => (
          <a key={k} href={q("show", k)} className={`rounded-full px-3 py-1 font-medium ${show === k ? "bg-blue-600 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{l}</a>
        ))}
        <span className="mx-1 h-5 w-px bg-slate-200" />
        {[["all", "All types"], ["video", "Videos"], ["notes", "Notes"], ["practice", "Practice"], ["current-affairs", "Current affairs"]].map(([k, l]) => (
          <a key={k} href={q("type", k)} className={`rounded-full px-3 py-1 font-medium ${typeFilter === k ? "bg-slate-800 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{l}</a>
        ))}
      </div>

      {pending > 0 && <BulkContentBar />}

      <div id="content-list" className="space-y-3">
        {rows.length === 0 && (
          <p className="text-sm text-slate-400">Nothing here.</p>
        )}
        <p id="content-empty" className="text-sm text-slate-400" style={{ display: "none" }}>No content matches your search.</p>

        {rows.map((r) => {
          const isUrl = /^https?:\/\//i.test(r.body.trim());
          return (
            <div key={r.id} data-content className="rounded-xl bg-white border border-slate-200 p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  {r.status === "pending" && <input type="checkbox" className="bulk-check accent-gold-600 mt-1 shrink-0" value={r.id} aria-label={`Select ${r.title}`} />}
                  <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-slate-500">{typeLabel[r.type] ?? r.type}</span>
                    <span className={`rounded px-2 py-0.5 text-xs font-medium ${statusBadge[r.status]}`}>
                      {r.status}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 mt-1">{r.title}</h3>
                  <p className="text-xs text-slate-400 mt-1">
                    {[r.subject, r.topic].filter(Boolean).join(" › ") || "No subject"} · by {r.author ?? "Unknown"} · {r.course ?? "Free for everyone"}
                  </p>
                  </div>
                </div>

                <div className="shrink-0 flex flex-col gap-2">
                  {r.status !== "approved" && (
                    <StatusButton id={r.id} status="approved" label="Approve" cls="border-green-200 text-green-700 hover:bg-green-50" />
                  )}
                  {r.status !== "rejected" && (
                    <StatusButton id={r.id} status="rejected" label="Reject" cls="border-red-200 text-red-600 hover:bg-red-50" />
                  )}
                  {r.status !== "pending" && (
                    <StatusButton id={r.id} status="pending" label="Reset" cls="border-slate-200 text-slate-500 hover:bg-slate-50" />
                  )}
                </div>
              </div>

              {/* Full preview — review before approving */}
              {isUrl && (
                <a href={r.body.trim()} target="_blank" rel="noreferrer"
                  className="inline-flex items-center gap-1 mt-3 text-xs font-medium text-blue-600 hover:underline break-all">
                  Open file / link
                </a>
              )}
              {(isUrl ? r.description : r.body).trim() && (
                <details className="mt-3 border-t border-slate-100 pt-3">
                  <summary className="text-xs font-medium text-blue-600 cursor-pointer">Preview text</summary>
                  <div className="mt-2 max-h-80 overflow-y-auto rounded-lg bg-slate-50 border border-slate-100 p-3 text-sm text-slate-700" style={{ lineHeight: 1.6 }}>
                    <AiText text={isUrl ? r.description : r.body} />
                  </div>
                </details>
              )}

              <div className="mt-3 border-t border-slate-100 pt-3 flex flex-wrap items-start gap-3">
                <details className="flex-1 min-w-[260px]">
                  <summary className="cursor-pointer text-xs font-semibold text-blue-600">Edit</summary>
                  <div className="mt-3"><ContentForm item={r} courses={courses} isAdmin /></div>
                </details>
                <form action={deleteAnyContentAction}>
                  <input type="hidden" name="contentId" value={r.id} />
                  <ConfirmButton message="Delete this content? This cannot be undone." className="text-xs font-semibold text-red-600 hover:underline">Delete</ConfirmButton>
                </form>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function StatusButton({
  id,
  status,
  label,
  cls,
}: {
  id: string;
  status: string;
  label: string;
  cls: string;
}) {
  return (
    <form action={setContentStatusAction}>
      <input type="hidden" name="contentId" value={id} />
      <input type="hidden" name="status" value={status} />
      <button className={`w-24 text-xs rounded-md px-3 py-1.5 border transition ${cls}`}>
        {label}
      </button>
    </form>
  );
}
