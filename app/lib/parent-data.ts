import "server-only";
import { db } from "./db";
import { pendingDues } from "./fees";
import type { FeeDue } from "../components/FeeDues";

/** Everything the parent panel shows about one child, read-only. */
export type Child = { id: string; name: string; email: string };

export async function childrenOf(parentId: string): Promise<Child[]> {
  return await db.prepare(
    `SELECT u.id, u.name, u.email FROM guardian_links g JOIN users u ON u.id = g.student_id
     WHERE g.guardian_id = ? ORDER BY u.name`
  ).all(parentId) as Child[];
}

/** The child chosen with ?child=, else the first one. */
export function pickChild(children: Child[], id?: string): Child | null {
  return children.find((c) => c.id === id) ?? children[0] ?? null;
}

export async function batchesOf(childId: string): Promise<string[]> {
  return (await db.prepare(
    "SELECT c.name FROM enrollments e JOIN courses c ON c.id = e.course_id WHERE e.user_id = ? ORDER BY c.name"
  ).all(childId) as { name: string }[]).map((r) => r.name);
}

export async function attendanceOf(childId: string, limit = 8) {
  const totals = await db.prepare(
    `SELECT
       (SELECT COUNT(*) FROM live_classes lc WHERE lc.status IN ('live','ended') AND lc.course_id IN (SELECT course_id FROM enrollments WHERE user_id = ?)) AS held,
       (SELECT COUNT(*) FROM class_attendance a JOIN live_classes lc ON lc.id = a.class_id WHERE a.user_id = ? AND lc.status IN ('live','ended')) AS attended`
  ).get(childId, childId) as { held: number; attended: number };
  const recent = (await db.prepare(
    `SELECT lc.title, lc.start_at, u.name AS teacher, c.name AS course,
            (EXISTS(SELECT 1 FROM class_attendance a WHERE a.class_id = lc.id AND a.user_id = ?))::int AS present
     FROM live_classes lc LEFT JOIN users u ON u.id = lc.teacher_id LEFT JOIN courses c ON c.id = lc.course_id
     WHERE lc.status IN ('live','ended') AND lc.course_id IN (SELECT course_id FROM enrollments WHERE user_id = ?)
     ORDER BY lc.start_at DESC LIMIT ?`
  ).all(childId, childId, limit) as { title: string; start_at: string; teacher: string | null; course: string | null; present: number }[])
    .map((r) => ({ title: r.title, startAt: r.start_at, teacher: r.teacher, course: r.course, present: r.present === 1 }));
  const held = Number(totals.held), attended = Number(totals.attended);
  return { held, attended, pct: held > 0 ? Math.round((attended / held) * 100) : null, recent };
}

export async function testsOf(childId: string, limit = 5) {
  const sum = await db.prepare(
    `SELECT COUNT(*) AS taken,
            round(AVG(CASE WHEN total > 0 THEN score * 100.0 / total END)) AS avg,
            MAX(CASE WHEN total > 0 THEN round(score * 100.0 / total) END) AS best
     FROM test_attempts WHERE user_id = ? AND status='submitted'`
  ).get(childId) as { taken: number; avg: number | null; best: number | null };
  const recent = await db.prepare(
    `SELECT t.title, a.score, a.total, CASE WHEN a.total > 0 THEN round(a.score * 100.0 / a.total) END AS pct, a.submitted_at AS at
     FROM test_attempts a JOIN tests t ON t.id = a.test_id
     WHERE a.user_id = ? AND a.status = 'submitted' ORDER BY a.submitted_at DESC LIMIT ?`
  ).all(childId, limit) as { title: string; score: number; total: number; pct: number | null; at: string }[];
  return {
    taken: Number(sum.taken),
    avg: sum.avg === null ? null : Number(sum.avg),
    best: sum.best === null ? null : Number(sum.best),
    recent: recent.map((r) => ({ ...r, pct: r.pct === null ? null : Number(r.pct) })),
  };
}

export async function scheduleOf(childId: string, limit = 6) {
  return (await db.prepare(
    `SELECT lc.title, lc.start_at, lc.status, u.name AS teacher, c.name AS course
     FROM live_classes lc LEFT JOIN users u ON u.id = lc.teacher_id LEFT JOIN courses c ON c.id = lc.course_id
     WHERE lc.status IN ('scheduled','live') AND lc.course_id IN (SELECT course_id FROM enrollments WHERE user_id = ?)
     ORDER BY CASE lc.status WHEN 'live' THEN 0 ELSE 1 END, lc.start_at ASC LIMIT ?`
  ).all(childId, limit) as { title: string; start_at: string; status: string; teacher: string | null; course: string | null }[])
    .map((r) => ({ title: r.title, startAt: r.start_at, live: r.status === "live", teacher: r.teacher, course: r.course }));
}

export async function studyOf(childId: string) {
  const content = await db.prepare(
    `SELECT
       (SELECT COUNT(*) FROM content ct WHERE ct.status='approved' AND (ct.course_id IN (SELECT course_id FROM enrollments WHERE user_id = ?) OR ct.course_id IS NULL)) AS total,
       (SELECT COUNT(*) FROM content_progress cp JOIN content ct ON ct.id = cp.content_id WHERE cp.user_id = ? AND ct.status='approved') AS done`
  ).get(childId, childId) as { total: number; done: number };
  const doubts = await db.prepare("SELECT COUNT(*) AS n FROM doubts WHERE student_id = ? AND status='open'").get(childId) as { n: number };
  const total = Number(content.total), done = Number(content.done);
  return { total, done, pct: total > 0 ? Math.round((done / total) * 100) : null, openDoubts: Number(doubts.n) };
}

export async function paymentsOf(childId: string, limit = 20) {
  const rows = await db.prepare(
    `SELECT p.invoice_no, p.amount, p.method, p.created_at, c.name AS course
     FROM payments p LEFT JOIN courses c ON c.id = p.course_id
     WHERE p.user_id = ? AND p.status = 'paid' ORDER BY p.created_at DESC LIMIT ?`
  ).all(childId, limit) as { invoice_no: string; amount: number; method: string; created_at: string; course: string | null }[];
  const total = await db.prepare("SELECT COALESCE(SUM(amount),0) AS n FROM payments WHERE user_id = ? AND status='paid'").get(childId) as { n: number };
  return { total: Number(total.n), rows };
}

export async function duesOf(child: Child): Promise<FeeDue[]> {
  return (await pendingDues(child.id)).map((d) => ({ ...d, student: child.name }));
}
