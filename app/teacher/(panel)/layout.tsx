import { requireRole } from "@/app/lib/auth";
import { db } from "@/app/lib/db";
import PanelShell, { type PanelGroup } from "@/app/components/PanelShell";

export const dynamic = "force-dynamic";

/**
 * The teacher panel, grouped like the student app: what a teacher runs for
 * My Learning (study content), Live Classes, Test Series and Doubts.
 */
export default async function TeacherPanelLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole(["teacher", "admin"]); // redirects to /login otherwise

  const n = async (sql: string, ...a: unknown[]) => Number((await db.prepare(sql).get(...a) as { n: number }).n);
  const [doubts, live] = await Promise.all([
    n("SELECT COUNT(*) AS n FROM doubts WHERE status = 'open'"),
    n("SELECT COUNT(*) AS n FROM live_classes WHERE status = 'live' AND teacher_id = ?", user.id),
  ]);

  const groups: PanelGroup[] = [
    { title: "Overview", items: [
      { href: "/teacher", label: "Dashboard", icon: "home" },
      { href: "/tutor", label: "AI Assistant", icon: "sparkle" },
    ] },
    { title: "My Learning content", items: [
      { href: "/teacher/syllabus", label: "Study Content", icon: "book" },
      { href: "/teacher/content", label: "My Uploads", icon: "upload" },
      { href: "/teacher/resources", label: "Free Resources", icon: "gift" },
    ] },
    { title: "Live Classes", items: [
      { href: "/teacher/classes", label: "Live Classes", icon: "video", badge: live },
      { href: "/teacher/attendance", label: "Attendance", icon: "checkCircle" },
      { href: "/teacher/reviews", label: "Class Reviews", icon: "star" },
      { href: "/teacher/slots", label: "Mentorship Slots", icon: "calendar" },
    ] },
    { title: "Test Series", items: [
      { href: "/teacher/tests", label: "Tests", icon: "clipboard" },
      { href: "/teacher/leaderboard", label: "Leaderboard", icon: "trophy" },
      { href: "/teacher/progress", label: "Student Progress", icon: "chart" },
    ] },
    { title: "Students", items: [
      { href: "/teacher/doubts", label: "Doubts", icon: "chat", badge: doubts },
    ] },
    { title: "Account", items: [
      ...(user.role === "admin" ? [{ href: "/admin", label: "Back to Admin Panel", icon: "arrowRight" as const }] : []),
      { href: "/teacher/account", label: "My Account", icon: "settings" },
    ] },
  ];

  return (
    <PanelShell role="Teacher Panel" groups={groups} user={{ name: user.name, sub: user.role === "admin" ? "Administrator" : "Teacher" }}>
      {children}
    </PanelShell>
  );
}
