import { requireRole } from "@/app/lib/auth";
import { db } from "@/app/lib/db";
import { sendFeeReminders } from "@/app/lib/fees";
import { childrenOf, duesOf } from "@/app/lib/parent-data";
import PanelShell, { type PanelGroup, type PanelItem } from "@/app/components/PanelShell";
import { FeeDuePopup } from "@/app/components/FeeDues";

export const dynamic = "force-dynamic";

/**
 * The parent panel: a parent follows each linked child — attendance, tests,
 * class schedule and fees — in the same look as the student app.
 */
export default async function ParentLayout({ children: page }: { children: React.ReactNode }) {
  const parent = await requireRole(["parent"]);
  const kids = await childrenOf(parent.id);

  // Fee reminders go out when a parent opens the panel too.
  for (const k of kids) await sendFeeReminders(k.id).catch((e) => console.error("fee reminders", e));
  const dues = (await Promise.all(kids.map(duesOf))).flat();
  const overdue = dues.filter((d) => d.overdue).length;
  const unread = Number((await db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0").get(parent.id) as { n: number }).n);

  const tabs: PanelItem[] = [
    { href: "/parent", label: "Home", icon: "home" },
    { href: "/parent/attendance", label: "Attendance", icon: "checkCircle" },
    { href: "/parent/tests", label: "Tests", icon: "clipboard" },
    { href: "/parent/schedule", label: "Schedule", icon: "calendar" },
    { href: "/parent/fees", label: "Fees", icon: "wallet", badge: overdue },
  ];
  const groups: PanelGroup[] = [
    { title: "Overview", items: [{ href: "/parent", label: "Home", icon: "home" }] },
    { title: kids.length > 1 ? "Your children" : "Your child", items: [
      { href: "/parent/attendance", label: "Attendance", icon: "checkCircle" },
      { href: "/parent/tests", label: "Tests & Results", icon: "clipboard" },
      { href: "/parent/schedule", label: "Class Schedule", icon: "calendar" },
    ] },
    { title: "Fees", items: [{ href: "/parent/fees", label: "Fees & Payments", icon: "wallet", badge: overdue }] },
    { title: "Account", items: [
      { href: "/parent/notifications", label: "Notifications", icon: "bell", badge: unread },
      { href: "/parent/account", label: "My Account", icon: "settings" },
    ] },
  ];

  return (
    <PanelShell role="Parent Panel" groups={groups} tabs={tabs} user={{ name: parent.name, sub: "Parent" }}>
      <FeeDuePopup dues={dues} who="your child's" />
      {page}
    </PanelShell>
  );
}
