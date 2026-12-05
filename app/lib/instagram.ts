import "server-only";
import { db, newId } from "./db";

/**
 * CLATians' Instagram videos for the Reels tab, through Instagram's official
 * API ("Instagram API with Instagram Login", graph.instagram.com). The admin
 * pastes a long-lived access token in Admin ▸ Reels; it is refreshed here
 * before it expires (they last 60 days). Nothing is scraped.
 */
const API = "https://graph.instagram.com";
/** The account whose reels the app shows. */
export const INSTAGRAM_HANDLE = "clatians";
const SYNC_EVERY_MS = 30 * 60_000;
const REFRESH_AFTER_MS = 20 * 24 * 3600_000;

async function setting(key: string): Promise<string> {
  const r = await db.prepare("SELECT value FROM app_settings WHERE key = ?").get(key) as { value: string } | undefined;
  return r?.value ?? "";
}
async function saveSetting(key: string, value: string) {
  await db.prepare("INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value").run(key, value);
}

export async function instagramStatus(): Promise<{ connected: boolean; username: string; syncedAt: string; error: string }> {
  return {
    connected: !!(await setting("instagram_token")),
    username: await setting("instagram_username"),
    syncedAt: await setting("instagram_synced_at"),
    error: await setting("instagram_error"),
  };
}

/** Save a token the admin pasted, after checking it works. */
export async function connectInstagram(token: string): Promise<{ ok: boolean; error?: string; username?: string }> {
  const t = token.trim();
  if (!t) return { ok: false, error: "Paste the access token." };
  const res = await fetch(`${API}/me?fields=user_id,username&access_token=${encodeURIComponent(t)}`, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!res?.ok) return { ok: false, error: "Instagram didn't accept this token. Check it was copied fully and has instagram_business_basic access." };
  const me = await res.json() as { username?: string };
  // Only CLATians' own account may feed the Reels tab.
  if ((me.username ?? "").toLowerCase() !== INSTAGRAM_HANDLE) {
    return { ok: false, error: `This token is for @${me.username ?? "another account"}. Generate it while logged in to @${INSTAGRAM_HANDLE}.` };
  }
  await saveSetting("instagram_token", t);
  await saveSetting("instagram_token_refreshed", new Date().toISOString());
  await saveSetting("instagram_username", me.username ?? "");
  await saveSetting("instagram_error", "");
  await saveSetting("instagram_synced_at", "");
  return { ok: true, username: me.username };
}

export async function disconnectInstagram() {
  for (const k of ["instagram_token", "instagram_token_refreshed", "instagram_username", "instagram_synced_at", "instagram_error"]) {
    await db.prepare("DELETE FROM app_settings WHERE key = ?").run(k);
  }
}

type Media = { id: string; caption?: string; media_type: string; media_product_type?: string; media_url?: string; permalink?: string; thumbnail_url?: string; timestamp?: string };

/**
 * Pull the latest videos (reels) and upsert them. Runs at most every 30
 * minutes unless forced — video links from Instagram expire, so they are
 * refreshed on each pull.
 */
export async function syncInstagram(force = false): Promise<{ ok: boolean; added?: number; error?: string }> {
  let token = await setting("instagram_token");
  if (!token) return { ok: false, error: "Instagram isn't connected." };
  const last = Date.parse(await setting("instagram_synced_at") || "0") || 0;
  if (!force && Date.now() - last < SYNC_EVERY_MS) return { ok: true, added: 0 };
  await saveSetting("instagram_synced_at", new Date().toISOString()); // claim, so parallel loads don't all sync

  // Keep the long-lived token alive.
  const refreshed = Date.parse(await setting("instagram_token_refreshed") || "0") || 0;
  if (Date.now() - refreshed > REFRESH_AFTER_MS) {
    const r = await fetch(`${API}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (r?.ok) {
      const j = await r.json() as { access_token?: string };
      if (j.access_token) { token = j.access_token; await saveSetting("instagram_token", token); await saveSetting("instagram_token_refreshed", new Date().toISOString()); }
    }
  }

  const url = `${API}/me/media?fields=id,caption,media_type,media_product_type,media_url,permalink,thumbnail_url,timestamp&limit=40&access_token=${encodeURIComponent(token)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!res?.ok) {
    const msg = res ? `Instagram error ${res.status}` : "Couldn't reach Instagram";
    await saveSetting("instagram_error", `${msg} — reconnect in Admin ▸ Reels if this keeps happening.`);
    return { ok: false, error: msg };
  }
  const { data = [] } = await res.json() as { data?: Media[] };
  let added = 0;
  for (const m of data) {
    if (m.media_type !== "VIDEO" || !m.media_url) continue;
    const r = await db.prepare(
      `INSERT INTO reels (id, source, ig_id, video_url, thumb_url, permalink, caption, posted_at)
       VALUES (?, 'instagram', ?, ?, ?, ?, ?, ?)
       ON CONFLICT (ig_id) DO UPDATE SET video_url = EXCLUDED.video_url, thumb_url = EXCLUDED.thumb_url,
         permalink = EXCLUDED.permalink, caption = EXCLUDED.caption, posted_at = EXCLUDED.posted_at`
    ).run(newId(), m.id, m.media_url, m.thumbnail_url ?? "", m.permalink ?? "", (m.caption ?? "").slice(0, 2000), m.timestamp ?? "");
    added += r.changes;
  }
  await saveSetting("instagram_error", "");
  return { ok: true, added };
}

export type Reel = { id: string; source: string; videoUrl: string; thumbUrl: string; permalink: string; caption: string; postedAt: string; embedUrl: string };

/** Instagram post / reel link → its embed address (for links added by hand). */
export function embedFor(permalink: string): string {
  const m = permalink.match(/instagram\.com\/(?:[\w.]+\/)?(reel|reels|p|tv)\/([\w-]+)/i);
  return m ? `https://www.instagram.com/${m[1] === "reels" ? "reel" : m[1]}/${m[2]}/embed` : "";
}

export async function listReels(includeHidden = false): Promise<(Reel & { hidden: boolean })[]> {
  const rows = await db.prepare(
    `SELECT id, source, video_url, thumb_url, permalink, caption, posted_at, hidden FROM reels
     ${includeHidden ? "" : "WHERE hidden = 0"}
     ORDER BY COALESCE(NULLIF(posted_at, ''), created_at) DESC LIMIT 60`
  ).all() as { id: string; source: string; video_url: string; thumb_url: string; permalink: string; caption: string; posted_at: string; hidden: number }[];
  return rows.map((r) => ({
    id: r.id, source: r.source, videoUrl: r.video_url, thumbUrl: r.thumb_url, permalink: r.permalink,
    caption: r.caption, postedAt: r.posted_at, embedUrl: r.video_url ? "" : embedFor(r.permalink), hidden: r.hidden === 1,
  }));
}
