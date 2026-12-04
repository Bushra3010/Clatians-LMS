import { requireRole } from "@/app/lib/auth";
import ChangePasswordForm from "@/app/components/manage/ChangePasswordForm";

export const dynamic = "force-dynamic";

/** The signed-in teacher's own account: who they are, and a password change. */
export default async function AccountPage() {
  const user = await requireRole(["teacher"]);
  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Account</h1>
        <p className="text-sm text-slate-500 mt-1">Your sign-in details for CLATians LMS.</p>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <p className="text-xs font-medium text-slate-500">Signed in as</p>
        <p className="mt-1 font-semibold text-slate-900">{user.name}</p>
        <p className="text-sm text-slate-600">{user.email} · <span className="capitalize">{user.role}</span></p>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold text-slate-900 mb-4">Change password</h2>
        <ChangePasswordForm />
      </div>
    </div>
  );
}
