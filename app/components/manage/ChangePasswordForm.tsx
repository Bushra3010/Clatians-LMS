"use client";

import { useState } from "react";
import { changePasswordAction } from "@/app/lib/session-actions";

const inputCls = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none";

/** Self-service password change for staff panels (admin / teacher). */
export default function ChangePasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (next !== confirm) { setMsg({ ok: false, text: "The new passwords don't match." }); return; }
    setBusy(true);
    setMsg(null);
    try {
      const r = await changePasswordAction(current, next);
      if (r.ok) {
        setMsg({ ok: true, text: "Password updated. Use the new one next time you sign in." });
        setCurrent(""); setNext(""); setConfirm("");
      } else setMsg({ ok: false, text: r.error ?? "Couldn't update the password." });
    } catch {
      setMsg({ ok: false, text: "Couldn't update the password." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block">
        <span className="block text-xs font-medium text-slate-600 mb-1">Current password</span>
        <input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} className={inputCls} />
      </label>
      <label className="block">
        <span className="block text-xs font-medium text-slate-600 mb-1">New password</span>
        <input type="password" autoComplete="new-password" required minLength={6} value={next} onChange={(e) => setNext(e.target.value)} className={inputCls} />
      </label>
      <label className="block">
        <span className="block text-xs font-medium text-slate-600 mb-1">Confirm new password</span>
        <input type="password" autoComplete="new-password" required minLength={6} value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputCls} />
      </label>
      {msg && <p className={`text-sm rounded-lg px-3 py-2 ${msg.ok ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"}`}>{msg.text}</p>}
      <button disabled={busy} className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2 disabled:opacity-60">
        {busy ? "Updating…" : "Update password"}
      </button>
    </form>
  );
}
