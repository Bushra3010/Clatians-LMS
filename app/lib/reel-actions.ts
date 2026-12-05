"use server";

import { revalidatePath } from "next/cache";
import { db, newId } from "./db";
import { auth, requireAdmin } from "./auth";
import { logAudit } from "./audit";
import { listReels, syncInstagram, connectInstagram, disconnectInstagram, embedFor, type Reel } from "./instagram";

/** The Reels tab's feed. Pulls new videos from Instagram first when it's been a while. */
export async function getReelsAction(): Promise<Reel[]> {
  const user = await auth();
  if (!user) return [];
  await syncInstagram().catch((e) => console.error("instagram sync", e));
  return (await listReels()).map((r) => ({
    id: r.id, source: r.source, videoUrl: r.videoUrl, thumbUrl: r.thumbUrl, permalink: r.permalink,
    caption: r.caption, postedAt: r.postedAt, embedUrl: r.embedUrl,
  }));
}

// ── Admin ───────────────────────────────────────────────────

/** Add a reel by its Instagram link (or a direct .mp4 video link). */
export async function addReelAction(formData: FormData) {
  const admin = await requireAdmin();
  const link = String(formData.get("link") ?? "").trim();
  const caption = String(formData.get("caption") ?? "").trim().slice(0, 2000);
  if (!/^https?:\/\//i.test(link)) return;
  const isVideo = /\.(mp4|webm|mov)($|\?)/i.test(link);
  if (!isVideo && !embedFor(link)) return; // not an Instagram post / reel link
  await db.prepare(
    "INSERT INTO reels (id, source, video_url, permalink, caption, posted_at) VALUES (?, 'manual', ?, ?, ?, ?)"
  ).run(newId(), isVideo ? link : "", isVideo ? "" : link, caption, new Date().toISOString());
  await logAudit(admin, "Added reel", link);
  revalidatePath("/admin/reels");
}

export async function setReelHiddenAction(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("reelId") ?? "");
  const hidden = formData.get("hidden") === "1" ? 1 : 0;
  await db.prepare("UPDATE reels SET hidden = ? WHERE id = ?").run(hidden, id);
  revalidatePath("/admin/reels");
}

export async function deleteReelAction(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("reelId") ?? "");
  await db.prepare("DELETE FROM reels WHERE id = ? AND source = 'manual'").run(id);
  // Instagram reels are hidden instead, or the next sync would bring them back.
  await db.prepare("UPDATE reels SET hidden = 1 WHERE id = ? AND source = 'instagram'").run(id);
  await logAudit(admin, "Removed reel", id);
  revalidatePath("/admin/reels");
}

export type ConnectState = { error?: string; ok?: string };

export async function connectInstagramAction(_prev: ConnectState, formData: FormData): Promise<ConnectState> {
  const admin = await requireAdmin();
  const r = await connectInstagram(String(formData.get("token") ?? ""));
  if (!r.ok) return { error: r.error };
  const s = await syncInstagram(true);
  await logAudit(admin, "Connected Instagram", r.username ?? "");
  revalidatePath("/admin/reels");
  return s.ok ? { ok: `Connected @${r.username}. Pulled the latest videos.` } : { error: s.error };
}

export async function syncInstagramNowAction() {
  await requireAdmin();
  await syncInstagram(true);
  revalidatePath("/admin/reels");
}

export async function disconnectInstagramAction() {
  const admin = await requireAdmin();
  await disconnectInstagram();
  await logAudit(admin, "Disconnected Instagram", "");
  revalidatePath("/admin/reels");
}
