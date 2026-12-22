import ConfirmButton from "@/app/components/ConfirmButton";
import { requireAdmin } from "@/app/lib/auth";
import { instagramStatus, listReels } from "@/app/lib/instagram";
import { addReelAction, setReelHiddenAction, deleteReelAction, syncInstagramNowAction, disconnectInstagramAction } from "@/app/lib/reel-actions";
import { fmtIST } from "@/app/lib/dates";
import ConnectForm from "./ConnectForm";

export const dynamic = "force-dynamic";

const inp = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none";

/** The student app's Reels tab: CLATians' Instagram videos plus any added by hand. */
export default async function AdminReelsPage() {
  await requireAdmin();
  const ig = await instagramStatus();
  const reels = await listReels(true);
  const shown = reels.filter((r) => !r.hidden).length;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">Reels</h1>
        <p className="text-sm text-slate-500">Short videos in the student app&apos;s Reels tab · {shown} showing · {reels.length - shown} hidden</p>
      </header>

      {/* Step-by-step for the CLATians team */}
      {!ig.connected && (
        <section className="rounded-xl border border-blue-200 bg-blue-50/60 p-5">
          <h2 className="font-semibold text-slate-900">Connect @clatians in 4 steps (one time, ~5 minutes)</h2>
          <p className="text-sm text-slate-600 mt-1">You need: the <b>@clatians Instagram login</b> and any <b>Facebook account</b> of the team (for Meta&apos;s developer site).</p>
          <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { t: "Make @clatians a professional account", d: <>Instagram app → Profile → ☰ menu → <b>Settings</b> → <b>Account type and tools</b> → <b>Switch to professional account</b> → Business or Creator. Skip if already done.</> },
              { t: "Create the Meta app", d: <>Open <a href="https://developers.facebook.com/apps/" target="_blank" rel="noopener noreferrer" className="text-blue-600 font-semibold underline">developers.facebook.com/apps</a> → <b>Create App</b> → name it <b>CLATians Reels</b> → choose the <b>Instagram</b> use case (“Manage messaging &amp; content on Instagram”) → Create.</> },
              { t: "Generate the token", d: <>In the app: <b>Use cases</b> → Instagram → <b>Customize</b> → <b>API setup with Unified login</b>. Step 1: <b>Create new configuration</b> → Create from template. Step 2: <b>Add account</b> (@clatians) → in the <b>Roles</b> tab make @clatians an <b>Instagram Tester</b> and accept the invite on instagram.com → <b>Generate token</b> (allow the popup) → copy it.</> },
              { t: "Paste it here", d: <>Paste the token in the <b>Instagram access token</b> box below and click <b>Connect Instagram</b>. The latest reels appear within a minute; new ones every 30 minutes.</> },
            ].map((x, i) => (
              <li key={x.t} className="rounded-lg bg-white border border-blue-100 p-4">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 text-white text-sm font-bold">{i + 1}</span>
                <p className="mt-2 text-sm font-semibold text-slate-900">{x.t}</p>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">{x.d}</p>
              </li>
            ))}
          </ol>
          <ul className="mt-4 text-xs text-slate-600 space-y-1 list-disc pl-5">
            <li>The token renews itself here — no need to repeat this every 60 days.</li>
            <li>If an error ever shows up on this page, generate a new token (step 3) and paste it again.</li>
            <li>Keep the token private: paste it only here, never on WhatsApp, email or chat.</li>
            <li>Until it&apos;s connected you can still add any reel by its link (right).</li>
          </ul>
        </section>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Instagram connection */}
        <section className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold text-slate-900">Instagram auto-sync</h2>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${ig.connected ? "bg-green-50 text-green-700" : "bg-slate-100 text-slate-600"}`}>
              {ig.connected ? `Connected${ig.username ? ` · @${ig.username}` : ""}` : "Not connected"}
            </span>
          </div>
          <p className="text-sm text-slate-500">
            Once connected, the newest reels from <a href="https://www.instagram.com/clatians/" target="_blank" rel="noopener noreferrer" className="text-blue-600 font-semibold">@clatians</a> appear in the Reels tab on their own (checked every 30 minutes). Only a token for @clatians is accepted.
          </p>
          {ig.connected && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
              <span>Last checked: {ig.syncedAt ? fmtIST(ig.syncedAt, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }) : "never"}</span>
              <form action={syncInstagramNowAction}><button className="rounded-md border border-slate-300 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50">Sync now</button></form>
              <form action={disconnectInstagramAction}><button className="text-red-600 hover:underline">Disconnect</button></form>
            </div>
          )}
          {ig.error && <p className="text-sm text-red-600">{ig.error}</p>}
          {ig.connected && ig.tokenKind === "page" && <p className="text-xs text-green-700">Using the CLATians Page token — it doesn&apos;t expire, nothing to renew.</p>}
          {ig.connected && ig.tokenKind !== "page" && ig.tokenKind !== "instagram" && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900 space-y-1">
              <p className="font-semibold">This token expires{ig.tokenKind === "long" ? " in about 60 days" : " within a few hours"}. For one that never expires:</p>
              {ig.canExtend ? (
                <p>Generate a fresh token in Graph API Explorer (CLATians APP, choose the CLATians Page) and paste it below — it will be swapped for a Page token automatically.</p>
              ) : (
                <ol className="list-decimal pl-4 space-y-0.5">
                  <li>developers.facebook.com → CLATians APP → App settings → Basic: note the App ID and App secret.</li>
                  <li>Add them in Vercel as <code>META_APP_ID</code> and <code>META_APP_SECRET</code> (Production), then redeploy.</li>
                  <li>Generate a fresh token in Graph API Explorer and paste it below.</li>
                </ol>
              )}
            </div>
          )}
          <ConnectForm connected={ig.connected} />
        </section>

        {/* Add by hand */}
        <section className="rounded-xl bg-white border border-slate-200 p-5">
          <h2 className="font-semibold text-slate-900 mb-1">Add a reel by link</h2>
          <p className="text-sm text-slate-500 mb-3">Paste an Instagram reel or post link (instagram.com/reel/…), or a direct .mp4 video link. Works without connecting Instagram.</p>
          <form action={addReelAction} className="space-y-2">
            <input name="link" type="url" required placeholder="https://www.instagram.com/reel/…" className={inp} />
            <textarea name="caption" rows={2} placeholder="Caption (optional)" className={inp} />
            <button className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2">Add reel</button>
          </form>
        </section>
      </div>

      {/* All reels */}
      <section className="rounded-xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 font-semibold text-slate-900 text-sm">All reels (newest first)</div>
        {reels.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-400">No reels yet. Connect Instagram or add a link above.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 p-5">
            {reels.map((r) => (
              <div key={r.id} className={`rounded-xl border border-slate-200 overflow-hidden ${r.hidden ? "opacity-50" : ""}`}>
                <div className="aspect-[9/16] bg-slate-900 flex items-center justify-center text-white text-xs">
                  {r.thumbUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.thumbUrl} alt="" className="w-full h-full object-cover" />
                  ) : r.videoUrl ? (
                    <video src={r.videoUrl} muted preload="metadata" className="w-full h-full object-cover" />
                  ) : <span className="px-3 text-center">Instagram link</span>}
                </div>
                <div className="p-2.5 space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase">{r.source === "instagram" ? "From Instagram" : "Added by link"}{r.hidden ? " · hidden" : ""}</p>
                  <p className="text-xs text-slate-700 line-clamp-2 min-h-[2rem]">{r.caption || "No caption"}</p>
                  <div className="flex items-center justify-between gap-2">
                    <form action={setReelHiddenAction}>
                      <input type="hidden" name="reelId" value={r.id} />
                      <input type="hidden" name="hidden" value={r.hidden ? "0" : "1"} />
                      <button className="text-xs font-semibold text-blue-600 hover:underline">{r.hidden ? "Show" : "Hide"}</button>
                    </form>
                    {r.permalink && <a href={r.permalink} target="_blank" rel="noopener noreferrer" className="text-xs text-slate-500 hover:underline">Open</a>}
                    {r.source === "manual" && (
                      <form action={deleteReelAction}>
                        <input type="hidden" name="reelId" value={r.id} />
                        <ConfirmButton message="Delete this reel? This cannot be undone." className="text-xs text-red-600 hover:underline">Delete</ConfirmButton>
                      </form>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
