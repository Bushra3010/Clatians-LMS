import { requireAdmin } from "@/app/lib/auth";
import { db } from "@/app/lib/db";
import { todayIST } from "@/app/lib/fees";
import PanelShell, { type PanelGroup } from "@/app/components/PanelShell";

export const dynamic = "force-dynamic";

const count = async (sql: string, ...args: unknown[]) => Number((await db.prepare(sql).get(...args) as { n: number }).n);

/**
 * The admin panel follows the student app's own sections — Courses, Live
 * Classes, Test Series, Free Resources, Doubts, Fees — so whatever a student
 * sees has one obvious place to be managed.
 */
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin(); // redirects to /login unless admin

  const [doubts, leads, pending, overdue] = await Promise.all([
    count("SELECT COUNT(*) AS n FROM doubts WHERE status = 'open'"),
    count("SELECT COUNT(*) AS n FROM leads WHERE status = 'new'"),
    count("SELECT COUNT(*) AS n FROM content WHERE status = 'pending'"),
    count("SELECT COUNT(*) AS n FROM fee_installments WHERE status = 'pending' AND due_date < ?", todayIST()),
  ]);

  const groups: PanelGroup[] = [
    { title: "Overview", items: [
      { href: "/admin", label: "Dashboard", icon: "home" },
      { href: "/tutor", label: "AI Assistant", icon: "sparkle" },
      { href: "/admin/knowledge", label: "AI Knowledge Base", icon: "library" },
      { href: "/admin/ai-reports", label: "AI Reports", icon: "flag" },
    ] },
    { title: "People", items: [
      { href: "/admin/students", label: "Students", icon: "graduation" },
      { href: "/admin/parents", label: "Parents", icon: "users" },
      { href: "/admin/staff", label: "Teachers & Staff", icon: "user" },
      { href: "/admin/faculty", label: "Faculty Profiles", icon: "award" },
      { href: "/admin/leads", label: "Admissions", icon: "megaphone", badge: leads },
    ] },
    { title: "Courses & Learning", items: [
      { href: "/admin/courses", label: "Courses", icon: "library" },
      { href: "/admin/batches", label: "Batches", icon: "layers" },
      { href: "/admin/subjects", label: "Subjects & Syllabus", icon: "book" },
    ] },
    { title: "Live Classes", items: [
      { href: "/admin/classes", label: "Live Classes", icon: "video" },
      { href: "/admin/attendance", label: "Attendance", icon: "checkCircle" },
      { href: "/admin/reviews", label: "Class Reviews", icon: "star" },
      { href: "/admin/slots", label: "Mentorship Slots", icon: "calendar" },
    ] },
    { title: "Test Series", items: [
      { href: "/admin/tests", label: "Tests", icon: "clipboard" },
      { href: "/admin/leaderboard", label: "Leaderboard", icon: "trophy" },
      { href: "/admin/progress", label: "Student Progress", icon: "chart" },
    ] },
    { title: "Free Resources", items: [
      { href: "/admin/resources", label: "Content Library", icon: "gift" },
      { href: "/admin/content", label: "Videos, Notes & Practice", icon: "video", badge: pending },
    ] },
    { title: "Doubts & Updates", items: [
      { href: "/admin/doubts", label: "Doubts", icon: "chat", badge: doubts },
      { href: "/admin/announcements", label: "Announcements", icon: "bell" },
      { href: "/admin/reels", label: "Reels", icon: "play" },
    ] },
    { title: "Fees & Payments", items: [
      { href: "/admin/payments", label: "Payments", icon: "receipt" },
      { href: "/admin/fees", label: "Fee Dues", icon: "wallet", badge: overdue },
      { href: "/admin/referrals", label: "Referrals & Credit", icon: "share" },
    ] },
    { title: "Settings", items: [
      { href: "/admin/users", label: "All Users", icon: "list" },
      { href: "/admin/audit", label: "Audit Log", icon: "shield" },
      { href: "/admin/account", label: "My Account", icon: "settings" },
    ] },
  ];

  return (
    <PanelShell role="Admin Panel" groups={groups} user={{ name: admin.name, sub: "Administrator" }} search={{ action: "/admin/search", placeholder: "Find a student…" }}>
      {children}
    </PanelShell>
  );
}
