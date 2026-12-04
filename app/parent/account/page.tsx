import { requireRole } from "@/app/lib/auth";
import { childrenOf } from "@/app/lib/parent-data";
import ChangePasswordForm from "@/app/components/manage/ChangePasswordForm";
import { card, ParentPage, ListCard, Row } from "../ui";

export const dynamic = "force-dynamic";

export default async function ParentAccount() {
  const parent = await requireRole(["parent"]);
  const kids = await childrenOf(parent.id);
  return (
    <ParentPage title="My Account" sub="Your login and the children linked to it.">
      <div style={{ ...card, padding: 16 }}>
        <p style={{ margin: 0, fontSize: 12, color: "var(--ink-soft)", fontWeight: 600 }}>Logged in as</p>
        <p style={{ margin: "4px 0 0", fontSize: 16, fontWeight: 800, color: "var(--ink)" }}>{parent.name}</p>
        <p style={{ margin: "2px 0 0", fontSize: 13, color: "var(--ink-soft)" }}>{parent.email} · Parent</p>
      </div>
      <ListCard title="Linked children" empty="No child linked yet — ask the CLATians office to link your child.">
        {kids.map((k) => <Row key={k.id} title={k.name} sub={k.email} />)}
      </ListCard>
      <div style={{ ...card, padding: 16 }}>
        <h2 style={{ margin: "0 0 12px", fontSize: 15, fontWeight: 800, color: "var(--ink)" }}>Change password</h2>
        <ChangePasswordForm />
      </div>
    </ParentPage>
  );
}
