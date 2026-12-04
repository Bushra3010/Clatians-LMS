import { requireRole } from "@/app/lib/auth";
import { db } from "@/app/lib/db";
import { markNotificationsReadAction } from "@/app/lib/notification-actions";
import { EmptyState, IconTile } from "@/app/components/ui/kit";
import type { IconName } from "@/app/components/AppIcon";
import { card, smallBtn, ParentPage, fmtDT } from "../ui";

export const dynamic = "force-dynamic";

const ICON: Record<string, IconName> = { payment: "receipt", fee: "wallet", announcement: "megaphone", class: "video", test: "clipboard" };

export default async function ParentNotifications() {
  const parent = await requireRole(["parent"]);
  const rows = await db.prepare(
    "SELECT id, type, title, body, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 100"
  ).all(parent.id) as { id: string; type: string; title: string; body: string; is_read: number; created_at: string }[];
  const unread = rows.filter((r) => !r.is_read).length;

  return (
    <ParentPage title="Notifications" sub={unread ? `${unread} unread` : "You're all caught up."}>
      {unread > 0 && (
        <form action={markNotificationsReadAction}><button style={smallBtn}>Mark all as read</button></form>
      )}
      {rows.length === 0 ? <EmptyState icon="bell" title="No notifications yet" text="Fee reminders, payment receipts and updates from CLATians appear here." /> : (
        <div style={{ ...card, padding: "4px 16px" }}>
          {rows.map((n, i) => (
            <div key={n.id} style={{ display: "flex", gap: 12, padding: "12px 0", borderTop: i ? "1px solid var(--line)" : "none" }}>
              <IconTile icon={ICON[n.type] ?? "bell"} tone={n.is_read ? "grey" : "blue"} size={38} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 13.5, fontWeight: n.is_read ? 600 : 800, color: "var(--ink)" }}>{n.title}</span>
                {n.body && <span style={{ display: "block", fontSize: 12.5, color: "var(--ink-soft)", marginTop: 2, lineHeight: 1.45 }}>{n.body}</span>}
                <span style={{ display: "block", fontSize: 11, color: "var(--ink-mute)", marginTop: 3 }}>{fmtDT(n.created_at)}</span>
              </span>
              {!n.is_read && <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--blue)", marginTop: 6, flexShrink: 0 }} />}
            </div>
          ))}
        </div>
      )}
    </ParentPage>
  );
}
