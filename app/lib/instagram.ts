import "server-only";
import { db, newId } from "./db";

/**
 * CLATians' Instagram videos for the Reels tab, through Meta's official API.
 * The admin pastes an access token in Admin ▸ Reels: either an Instagram-login
 * token (IG…, graph.instagram.com, refreshed here before its 60 days run out)
 * or a Unified-login / Facebook token (EAA…, graph.facebook.com — what newer
 * Meta apps issue). Nothing is scraped.
 */
const API = "https://graph.instagram.com";
/** Newer Meta apps only offer "Unified login", whose tokens (EAA…) work on Facebook's Graph API instead. */
const FB_API = "https://graph.facebook.com/v21.0";
/** The account whose reels the app shows, and its Instagram user ID (from the Meta app). */
export const INSTAGRAM_HANDLE = "clatians";
const INSTAGRAM_USER_ID = "17841402880825452";
/** Instagram-login tokens start with "IG"; anything else is treated as a Facebook / Unified-login token. */
const isIgToken = (t: string) => /^IG/i.test(t);
const SYNC_EVERY_MS = 30 * 60_000;
const REFRESH_AFTER_MS = 20 * 24 * 3600_000;

async function setting(key: string): Promise<string> {
  const r = await db.prepare("SELECT value FROM app_settings WHERE key = ?").get(key) as { value: string } | undefined;
  return r?.value ?? "";
}
async function saveSetting(key: string, value: string) {
  await db.prepare("INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value").run(key, value);
}

export async function instagramStatus(): Promise<{ connected: boolean; username: string; syncedAt: string; error: string; tokenKind: string; canExtend: boolean }> {
  return {
    tokenKind: await setting("instagram_token_kind"),
    canExtend: !!(process.env.META_APP_ID && process.env.META_APP_SECRET),
    connected: !!(await setting("instagram_token")),
    username: await setting("instagram_username"),
    syncedAt: await setting("instagram_synced_at"),
    error: await setting("instagram_error"),
  };
}

/** Save a token the admin pasted, after checking it works. */
export async function connectInstagram(pasted: string): Promise<{ ok: boolean; error?: string; username?: string }> {
  const t = pasted.trim();
  if (!t) return { ok: false, error: "Paste the access token." };
  let token = t;
  let kind = isIgToken(t) ? "instagram" : "short";
  let me: { username?: string } = {};
  let igId = "";
  if (isIgToken(t)) {
    const res = await fetch(`${API}/me?fields=user_id,username&access_token=${encodeURIComponent(t)}`, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (!res?.ok) return { ok: false, error: `Instagram didn't accept this token${await metaError(res)}. Check it was copied fully.` };
    me = await res.json() as { username?: string };
  } else {
    // Facebook-style token: make it long-lived first (needs the Meta app's ID and
    // secret in Vercel), then reach @clatians through the Facebook Page it's linked
    // to. That Page's token, taken from a long-lived user token, never expires.
    const long = await exchangeLongLived(t);
    if (long) { token = long; kind = "long"; }
    const found = await findViaPages(token);
    if (found) {
      me = { username: found.username }; igId = found.id;
      if (long && found.pageToken) { token = found.pageToken; kind = "page"; }
    }
    else {
      const res = await fetch(`${FB_API}/${INSTAGRAM_USER_ID}?fields=username&access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
      if (!res?.ok) {
        return { ok: false, error: `This token can't see @${INSTAGRAM_HANDLE}${await metaError(res)}. Generate it with the pages_show_list, pages_read_engagement and instagram_basic permissions, and choose the CLATians Facebook Page (linked to @${INSTAGRAM_HANDLE}) in the popup.` };
      }
      me = await res.json() as { username?: string };
      igId = INSTAGRAM_USER_ID;
    }
  }
  // Only CLATians' own account may feed the Reels tab.
  if ((me.username ?? "").toLowerCase() !== INSTAGRAM_HANDLE) {
    return { ok: false, error: `This token is for @${me.username ?? "another account"}. Generate it while logged in to @${INSTAGRAM_HANDLE}.` };
  }
  await saveSetting("instagram_user_id", igId);
  await saveSetting("instagram_token", token);
  await saveSetting("instagram_token_kind", kind);
  await saveSetting("instagram_token_refreshed", new Date().toISOString());
  await saveSetting("instagram_username", me.username ?? "");
  await saveSetting("instagram_error", "");
  await saveSetting("instagram_synced_at", "");
  return { ok: true, username: me.username };
}

/** Meta's own error message, for showing to the admin. */
async function metaError(res: Response | null): Promise<string> {
  if (!res) return " (couldn't reach Meta)";
  const j = await res.json().catch(() => ({})) as { error?: { message?: string } };
  return j.error?.message ? `: ${j.error.message}` : "";
}

/** Find @clatians among the Facebook Pages this token manages (each Page's linked Instagram account). */
/**
 * Swap a short-lived Facebook token (1–2 hours) for a 60-day one. Needs
 * META_APP_ID and META_APP_SECRET (Meta app ▸ App settings ▸ Basic) in Vercel;
 * returns null without them.
 */
async function exchangeLongLived(token: string): Promise<string | null> {
  const id = process.env.META_APP_ID, secret = process.env.META_APP_SECRET;
  if (!id || !secret) return null;
  const url = `${FB_API}/oauth/access_token?grant_type=fb_exchange_token&client_id=${encodeURIComponent(id)}&client_secret=${encodeURIComponent(secret)}&fb_exchange_token=${encodeURIComponent(token)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!res?.ok) { console.error("instagram token exchange", await metaError(res)); return null; }
  return ((await res.json()) as { access_token?: string }).access_token ?? null;
}

async function findViaPages(token: string): Promise<{ id: string; username: string; pageToken: string } | null> {
  const res = await fetch(`${FB_API}/me/accounts?fields=access_token,instagram_business_account{id,username}&limit=100&access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!res?.ok) return null;
  const j = await res.json() as { data?: { access_token?: string; instagram_business_account?: { id: string; username?: string } }[] };
  const page = (j.data ?? []).find((p) => (p.instagram_business_account?.username ?? "").toLowerCase() === INSTAGRAM_HANDLE);
  const hit = page?.instagram_business_account;
  return hit ? { id: hit.id, username: hit.username ?? INSTAGRAM_HANDLE, pageToken: page?.access_token ?? "" } : null;
}

export async function disconnectInstagram() {
  for (const k of ["instagram_token", "instagram_token_refreshed", "instagram_token_kind", "instagram_username", "instagram_user_id", "instagram_synced_at", "instagram_error"]) {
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
  if (isIgToken(token) && Date.now() - refreshed > REFRESH_AFTER_MS) {
    const r = await fetch(`${API}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (r?.ok) {
      const j = await r.json() as { access_token?: string };
      if (j.access_token) { token = j.access_token; await saveSetting("instagram_token", token); await saveSetting("instagram_token_refreshed", new Date().toISOString()); }
    }
  }

  const fields = "id,caption,media_type,media_product_type,media_url,permalink,thumbnail_url,timestamp";
  const url = isIgToken(token)
    ? `${API}/me/media?fields=${fields}&limit=40&access_token=${encodeURIComponent(token)}`
    : `${FB_API}/${(await setting("instagram_user_id")) || INSTAGRAM_USER_ID}/media?fields=${fields}&limit=40&access_token=${encodeURIComponent(token)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!res?.ok) {
    const why = await metaError(res);
    const expired = /expired|session|validating access token/i.test(why);
    const msg = res ? `Instagram error ${res.status}${why}` : "Couldn't reach Instagram";
    await saveSetting("instagram_error", expired
      ? `The access token has expired${why}. Paste a new token in Admin ▸ Reels (see the steps for a token that doesn't expire).`
      : `${msg} — reconnect in Admin ▸ Reels if this keeps happening.`);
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
    caption: r.caption, postedAt: r.posted_at, embedUrl: embedFor(r.permalink), hidden: r.hidden === 1,
  }));
}
