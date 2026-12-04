import { db } from "@/app/lib/db";
import { createUserAction, setUserStatusAction, editUserAction, resetUserPasswordAction, createParentAction, unlinkParentAction } from "@/app/admin/actions";
import ListFilter from "@/app/components/ListFilter";
import ExportCsvButton from "@/app/components/ExportCsvButton";
import { fmtIST } from "@/app/lib/dates";

/**
 * Admin user lists, one per audience: students (with their parents and
 * batches), parents (with the children they follow), and teachers & admins.
 */
export type UsersView = "student" | "parent" | "staff" | "all";

type Row = { id: string; name: string; email: string; role: string; status: string; created_at: string };

const roleBadge: Record<string, string> = {
  admin: "bg-purple-50 text-purple-700",
  teacher: "bg-emerald-50 text-emerald-700",
  student: "bg-sky-50 text-sky-700",
  parent: "bg-amber-50 text-amber-700",
};

const COPY: Record<UsersView, { title: string; sub: string; where: string }> = {
  student: { title: "Students", sub: "Everyone who uses the student app — their batches and linked parents.", where: "role = 'student'" },
  parent: { title: "Parents", sub: "Parents follow their child's attendance, tests, schedule and fees in the parent panel.", where: "role = 'parent'" },
  staff: { title: "Teachers & Staff", sub: "Teachers run classes, tests and doubts; admins run this panel.", where: "role IN ('teacher','admin')" },
  all: { title: "All users", sub: "Every account on CLATians.", where: "TRUE" },
};

export default async function UsersManager({ view }: { view: UsersView }) {
  const copy = COPY[view];
  const users = await db.prepare(`SELECT id, name, email, role, status, created_at FROM users WHERE ${copy.where} ORDER BY created_at DESC`).all() as Row[];

  // Who is linked to whom, and which batches each student is in.
  const links = await db.prepare(
    `SELECT g.guardian_id, g.student_id, p.name AS parent, p.email AS parent_email, s.name AS student, s.email AS student_email
     FROM guardian_links g JOIN users p ON p.id = g.guardian_id JOIN users s ON s.id = g.student_id`
  ).all() as { guardian_id: string; student_id: string; parent: string; parent_email: string; student: string; student_email: string }[];
  const batches = view === "student" || view === "all"
    ? await db.prepare("SELECT e.user_id, c.name FROM enrollments e JOIN courses c ON c.id = e.course_id").all() as { user_id: string; name: string }[]
    : [];
  const students = view === "parent"
    ? await db.prepare("SELECT id, name, email FROM users WHERE role = 'student' AND status = 'active' ORDER BY name").all() as { id: string; name: string; email: string }[]
    : [];

  const parentsOf = (id: string) => links.filter((l) => l.student_id === id);
  const childrenOf = (id: string) => links.filter((l) => l.guardian_id === id);
  const batchesOf = (id: string) => batches.filter((b) => b.user_id === id).map((b) => b.name);
  const active = users.filter((u) => u.status === "active").length;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold text-slate-900">{copy.title}</h1>
        <p className="text-sm text-slate-500">{users.length} accounts · {active} active · {copy.sub}</p>
      </header>

      {view === "parent" ? (
        <section className="rounded-xl bg-white border border-slate-200 p-6 mb-6">
          <h2 className="text-sm font-semibold text-slate-900 mb-1">Add a parent / link to a student</h2>
          <p className="text-xs text-slate-500 mb-4">Use an existing parent email to link another child. For a new parent, add a name (and a password while email-code login isn&apos;t switched on).</p>
          <form action={createParentAction} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <Field label="Student">
              <select name="studentId" required defaultValue="" className={inputCls}>
                <option value="" disabled>Choose a student…</option>
                {students.map((s) => <option key={s.id} value={s.id}>{s.name} — {s.email}</option>)}
              </select>
            </Field>
            <Field label="Parent name"><input name="name" className={inputCls} placeholder="e.g. Ravi Verma" /></Field>
            <Field label="Parent email"><input name="email" type="email" required className={inputCls} placeholder="parent@example.com" /></Field>
            <Field label="Password (new account)"><input name="password" minLength={6} className={inputCls} placeholder="6+ characters" /></Field>
            <button className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium py-2 px-4 h-[38px]">Add & link</button>
          </form>
        </section>
      ) : (
        <section className="rounded-xl bg-white border border-slate-200 p-6 mb-6">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">{view === "staff" ? "Add a teacher or admin" : view === "student" ? "Add a student" : "Add a user"}</h2>
          <form action={createUserAction} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <Field label="Full name"><input name="name" required className={inputCls} placeholder="Jane Doe" /></Field>
            <Field label="Email"><input name="email" type="email" required className={inputCls} placeholder="jane@example.com" /></Field>
            <Field label="Role">
              <select name="role" className={inputCls} defaultValue={view === "staff" ? "teacher" : "student"}>
                {view !== "staff" && <option value="student">Student</option>}
                {view !== "student" && <option value="teacher">Teacher</option>}
                {view !== "student" && <option value="admin">Admin</option>}
              </select>
            </Field>
            <Field label="Temp password"><input name="password" type="text" required minLength={6} className={inputCls} placeholder="6+ characters" /></Field>
            <button className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium py-2 px-4 h-[38px]">Add</button>
          </form>
        </section>
      )}

      <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
        <h2 className="text-sm font-semibold text-slate-900">{copy.title} list</h2>
        <div className="flex items-center gap-2">
          <ListFilter selector="#users-table tbody tr:not(#users-empty)" placeholder="Search name, email…" emptyId="users-empty" />
          <ExportCsvButton
            filename={`${view}-${new Date().toISOString().slice(0, 10)}`}
            headers={["Name", "Email", "Role", "Status", "Joined"]}
            rows={users.map((u) => [u.name, u.email, u.role, u.status, fmtIST(u.created_at, { day: "numeric", month: "short", year: "numeric" })])}
          />
        </div>
      </div>

      <section className="rounded-xl bg-white border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table id="users-table" className="w-full text-sm min-w-[640px]">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wide">
              <tr>
                <th className="text-left font-medium px-5 py-3">Name</th>
                {view === "student" && <th className="text-left font-medium px-5 py-3">Batches</th>}
                {view === "student" && <th className="text-left font-medium px-5 py-3">Parents</th>}
                {view === "parent" && <th className="text-left font-medium px-5 py-3">Children</th>}
                {(view === "staff" || view === "all") && <th className="text-left font-medium px-5 py-3">Role</th>}
                <th className="text-left font-medium px-5 py-3">Status</th>
                <th className="text-right font-medium px-5 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr id="users-empty" style={{ display: "none" }}><td colSpan={5} className="px-5 py-6 text-center text-slate-400">No one matches your search.</td></tr>
              {users.length === 0 && <tr><td colSpan={5} className="px-5 py-10 text-center text-slate-400">No {copy.title.toLowerCase()} yet.</td></tr>}
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50 align-top">
                  <td className="px-5 py-3">
                    <a href={`/admin/search?q=${encodeURIComponent(u.email)}`} className="font-medium text-slate-900 hover:text-blue-600">{u.name}</a>
                    <span className="block text-xs text-slate-500">{u.email}</span>
                  </td>
                  {view === "student" && (
                    <td className="px-5 py-3 text-xs text-slate-600">{batchesOf(u.id).join(", ") || <span className="text-slate-400">Free user</span>}</td>
                  )}
                  {view === "student" && (
                    <td className="px-5 py-3 text-xs">
                      {parentsOf(u.id).length === 0 ? <span className="text-slate-400">None linked</span> : parentsOf(u.id).map((l) => (
                        <span key={l.guardian_id} className="block text-slate-700">{l.parent} <span className="text-slate-400">· {l.parent_email}</span></span>
                      ))}
                    </td>
                  )}
                  {view === "parent" && (
                    <td className="px-5 py-3 text-xs">
                      {childrenOf(u.id).length === 0 ? <span className="text-red-500">No child linked — they will see nothing</span> : childrenOf(u.id).map((l) => (
                        <form key={l.student_id} action={unlinkParentAction} className="flex items-center gap-2">
                          <input type="hidden" name="parentId" value={u.id} />
                          <input type="hidden" name="studentId" value={l.student_id} />
                          <span className="text-slate-700">{l.student} <span className="text-slate-400">· {l.student_email}</span></span>
                          <button className="text-[11px] text-red-600 hover:underline">Unlink</button>
                        </form>
                      ))}
                    </td>
                  )}
                  {(view === "staff" || view === "all") && (
                    <td className="px-5 py-3"><span className={`rounded px-2 py-0.5 text-xs font-medium capitalize ${roleBadge[u.role]}`}>{u.role}</span></td>
                  )}
                  <td className="px-5 py-3">
                    <span className={`rounded px-2 py-0.5 text-xs font-medium ${u.status === "active" ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"}`}>{u.status}</span>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <form action={setUserStatusAction} className="inline">
                      <input type="hidden" name="userId" value={u.id} />
                      <input type="hidden" name="status" value={u.status === "active" ? "suspended" : "active"} />
                      <button className={`text-xs rounded-md px-3 py-1 border transition ${u.status === "active" ? "border-red-200 text-red-600 hover:bg-red-50" : "border-green-200 text-green-700 hover:bg-green-50"}`}>
                        {u.status === "active" ? "Suspend" : "Reactivate"}
                      </button>
                    </form>
                    <details className="mt-1 text-left">
                      <summary className="text-xs font-medium text-blue-600 cursor-pointer text-right">Manage</summary>
                      <div className="mt-2 flex flex-col gap-2 items-end">
                        <form action={editUserAction} className="flex items-end gap-2">
                          <input type="hidden" name="userId" value={u.id} />
                          <input name="name" required defaultValue={u.name} className={inputCls + " !w-40"} aria-label="Name" />
                          <input name="email" type="email" required defaultValue={u.email} className={inputCls + " !w-52"} aria-label="Email (login)" />
                          {u.role === "parent" ? <input type="hidden" name="role" value="parent" /> : (
                            <select name="role" defaultValue={u.role} className={inputCls + " !w-28"} aria-label="Role">
                              <option value="student">Student</option>
                              <option value="teacher">Teacher</option>
                              <option value="admin">Admin</option>
                            </select>
                          )}
                          <button className="text-xs rounded-md px-3 py-1.5 border border-blue-100 text-blue-700 hover:bg-blue-50">Save</button>
                        </form>
                        <form action={resetUserPasswordAction} className="flex items-end gap-2">
                          <input type="hidden" name="userId" value={u.id} />
                          <input name="password" required minLength={6} placeholder="New password" className={inputCls + " !w-40"} aria-label="New password" />
                          <button className="text-xs rounded-md px-3 py-1.5 border border-slate-200 text-slate-600 hover:bg-slate-50">Reset password</button>
                        </form>
                        {u.role === "student" && (
                          <form action={createParentAction} className="flex items-end gap-2 flex-wrap justify-end">
                            <input type="hidden" name="studentId" value={u.id} />
                            <input name="name" placeholder="Parent name" className={inputCls + " !w-36"} aria-label="Parent name" />
                            <input name="email" type="email" required placeholder="Parent email" className={inputCls + " !w-44"} aria-label="Parent email" />
                            <input name="password" placeholder="Password (new acct)" minLength={6} className={inputCls + " !w-40"} aria-label="Parent password" />
                            <button className="text-xs rounded-md px-3 py-1.5 border border-amber-200 text-amber-700 hover:bg-amber-50">Add parent</button>
                          </form>
                        )}
                      </div>
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

const inputCls = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-slate-600 mb-1">{label}</span>
      {children}
    </label>
  );
}
