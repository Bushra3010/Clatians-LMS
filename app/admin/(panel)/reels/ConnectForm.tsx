"use client";

import { useActionState } from "react";
import { connectInstagramAction, type ConnectState } from "@/app/lib/reel-actions";

/** Paste the Instagram access token. It's checked with Instagram before it's saved. */
export default function ConnectForm({ connected }: { connected: boolean }) {
  const [state, action, pending] = useActionState(connectInstagramAction, {} as ConnectState);
  return (
    <form action={action} className="space-y-2">
      <label className="block">
        <span className="block text-xs font-medium text-slate-600 mb-1">{connected ? "Replace access token" : "Instagram access token"}</span>
        <input name="token" type="password" autoComplete="off" required placeholder="IGAA… or EAA…" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none" />
      </label>
      <button disabled={pending} className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2 disabled:opacity-60">
        {pending ? "Checking with Instagram…" : connected ? "Update token" : "Connect Instagram"}
      </button>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && <p className="text-sm text-green-700">{state.ok}</p>}
    </form>
  );
}
