"use client";

/**
 * Offline downloads: a student can save a notes PDF (or an image) inside the
 * app to read it later without internet. Files go into the app's own storage
 * (Cache Storage, which on Android lives in the app's private data — no
 * permission prompt, and other apps can't open them). The service worker
 * (public/sw.js) serves saved files from there, so the normal PDF viewer
 * works offline. The list of saved files is kept in localStorage.
 */

export const DOWNLOADS_CACHE = "lms-downloads";
const LIST_KEY = "lms-downloads";
export const OPEN_DOWNLOADS_EVENT = "lms-open-downloads";
const CHANGED_EVENT = "lms-downloads-changed";

export type SavedFile = { url: string; title: string; kind: "pdf" | "image"; size: number; savedAt: string };

export function listDownloads(): SavedFile[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LIST_KEY) || "[]");
    return Array.isArray(raw) ? (raw as SavedFile[]) : [];
  } catch {
    return [];
  }
}

function writeList(list: SavedFile[]) {
  try { localStorage.setItem(LIST_KEY, JSON.stringify(list)); } catch { /* storage blocked */ }
  window.dispatchEvent(new Event(CHANGED_EVENT));
}

export function onDownloadsChanged(fn: () => void): () => void {
  window.addEventListener(CHANGED_EVENT, fn);
  return () => window.removeEventListener(CHANGED_EVENT, fn);
}

export const isDownloaded = (url: string) => listDownloads().some((f) => f.url === url.trim());

export function openDownloads() {
  window.dispatchEvent(new Event(OPEN_DOWNLOADS_EVENT));
}

/** Save a file for offline reading. Throws with a friendly message on failure. */
export async function saveForOffline(rawUrl: string, title: string, kind: SavedFile["kind"]): Promise<void> {
  const url = rawUrl.trim();
  if (typeof caches === "undefined") throw new Error("Offline saving isn't supported on this device.");
  if (!navigator.onLine) throw new Error("You're offline — connect to the internet to save this.");
  // Ask the browser to keep this storage even when the phone runs low on space.
  try { await navigator.storage?.persist?.(); } catch { /* optional */ }

  let res: Response;
  try {
    res = await fetch(url, { mode: "cors", credentials: "omit", cache: "no-store" });
  } catch {
    throw new Error("Couldn't download this file. Please check your internet and try again.");
  }
  if (!res.ok) throw new Error("Couldn't download this file right now. Please try again.");
  const blob = await res.blob();
  const cache = await caches.open(DOWNLOADS_CACHE);
  await cache.put(url, new Response(blob, { headers: { "Content-Type": res.headers.get("Content-Type") || (kind === "pdf" ? "application/pdf" : "image/*") } }));

  // The PDF viewer's code must also be on the phone to open the file offline:
  // loading it now lets the service worker keep a copy.
  if (kind === "pdf") {
    try {
      await import("pdfjs-dist");
      await fetch(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString());
    } catch { /* it is cached the first time a PDF is viewed anyway */ }
  }

  const list = listDownloads().filter((f) => f.url !== url);
  list.unshift({ url, title: title.slice(0, 140) || "Notes", kind, size: blob.size, savedAt: new Date().toISOString() });
  writeList(list);
}

export async function removeDownload(url: string): Promise<void> {
  try { await (await caches.open(DOWNLOADS_CACHE)).delete(url); } catch { /* already gone */ }
  writeList(listDownloads().filter((f) => f.url !== url));
}

/** Delete every saved file — on logout, so the next person on this phone can't read them. */
export async function clearDownloads(): Promise<void> {
  try { await caches.delete(DOWNLOADS_CACHE); } catch { /* ignore */ }
  try { localStorage.removeItem(LIST_KEY); } catch { /* ignore */ }
}

export function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
