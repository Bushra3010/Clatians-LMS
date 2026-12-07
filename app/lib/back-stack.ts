"use client";

/**
 * In-app screens (detail pages, the profile sheet, a course's batch view…)
 * change without changing the URL. Without help, the phone's back gesture or
 * back button would leave the app entirely — to the login page — which looks
 * like being logged out.
 *
 * Every in-app step forward calls pushBack() with how to undo it. That adds a
 * browser history entry at the same URL, so the system back gesture pops our
 * entry and we run the undo instead of leaving the page. In-app back buttons
 * call goBack(), which goes through the same history entry, so both paths
 * stay in step.
 *
 * Below every step sits one "guard" entry (depth 0). Popping past it means the
 * student pressed back on a root screen: the root handler gets a chance to
 * take one more step (e.g. another tab → Home), and only on Home does back
 * close the app.
 */

type Entry = {
  undo: () => void;
  /** False once the component that pushed the entry has unmounted. */
  alive: () => boolean;
};

const stack: Entry[] = [];
let listening = false;
/** Back on a root screen: return true if it took a step (e.g. went to Home), false to leave the app. */
let rootHandler: (() => boolean) | null = null;

const depthOf = (state: unknown): number => {
  const d = (state as { lmsBack?: unknown } | null)?.lmsBack;
  return typeof d === "number" ? d : -1;
};

function pushGuard() {
  window.history.pushState({ lmsBack: 0, lmsGuard: true }, "");
}

/** Leave the app: close it inside the Android shell, or go back in a normal browser. */
function leaveApp() {
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: { App?: { exitApp?: () => void } } } }).Capacitor;
  const exit = cap?.isNativePlatform?.() ? cap.Plugins?.App?.exitApp : undefined;
  if (exit) exit();
  else window.history.back();
}

/** A back press with no in-app step left to undo. */
function atRoot(depth: number) {
  if (rootHandler?.()) {
    // It took a step (e.g. switched to Home) — keep a guard under the student again.
    if (depth < 0) pushGuard();
    return;
  }
  if (depth < 0) leaveApp();
  else window.history.back(); // step off the guard, then leave on the next pop
}

function onPopState(e: PopStateEvent) {
  const depth = depthOf(e.state);
  if (depth > stack.length) {
    // A browser "forward" (or an old entry after a reload) — step straight back.
    window.history.back();
    return;
  }
  // Undo steps down to `depth`, skipping any whose screen is gone, so one
  // press always does exactly one visible thing.
  while (stack.length > Math.max(depth, 0)) {
    const entry = stack.pop()!;
    if (entry.alive()) {
      entry.undo();
      if (depth < 0) pushGuard(); // popped past the guard while undoing — restore it
      return;
    }
    if (stack.length === Math.max(depth, 0) && depth > 0) {
      window.history.back();
      return;
    }
  }
  atRoot(depth);
}

function listen() {
  if (listening || typeof window === "undefined") return;
  window.addEventListener("popstate", onPopState);
  listening = true;
  if (depthOf(window.history.state) !== 0) pushGuard();
}

/** Call once from the app shell: what back does on a root screen. */
export function initBack(onRoot: () => boolean) {
  rootHandler = onRoot;
  listen();
}

/** Record a step the back gesture should undo. */
export function pushBack(undo: () => void, alive: () => boolean = () => true) {
  listen();
  stack.push({ undo, alive });
  window.history.pushState({ lmsBack: stack.length }, "");
}

/** Change what the latest step undoes, without adding a history entry. */
export function replaceBack(undo: () => void, alive: () => boolean = () => true) {
  if (!stack.length) return pushBack(undo, alive);
  stack[stack.length - 1] = { undo, alive };
}

/** In-app back button: undo the latest step, or run `fallback` if there is none. */
export function goBack(fallback?: () => void) {
  listen();
  if (stack.some((e) => e.alive())) window.history.back();
  else fallback?.();
}

/** How many in-app steps are open (0 = at the app's root screen). */
export const backDepth = () => stack.length;
