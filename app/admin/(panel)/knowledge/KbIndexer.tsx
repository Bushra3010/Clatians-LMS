"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { reindexKbStepAction } from "@/app/lib/kb-actions";

/**
 * "Prepare them for AI search": calls the server step again and again,
 * showing progress, until every passage has its meaning vector. Waits out
 * the AI's per-minute limit by itself; stops with the reason on a real error.
 */
export default function KbIndexer({ initialLeft }: { initialLeft: number }) {
  const router = useRouter();
  const [left, setLeft] = useState(initialLeft);
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const stop = useRef(false);
  const [total, setTotal] = useState(initialLeft);

  async function run() {
    stop.current = false;
    setRunning(true); setError(""); setNote("");
    setTotal((t) => Math.max(t, left));
    try {
      while (!stop.current) {
        const step = await reindexKbStepAction();
        setLeft(step.left);
        if (step.error) { setError(step.error); break; }
        if (step.left === 0) { setNote("All passages are ready for AI search."); router.refresh(); break; }
        if (step.waitMs) {
          setNote("The AI's per-minute limit was reached — continuing in 30 seconds…");
          await new Promise((r) => setTimeout(r, step.waitMs));
          setNote("");
        }
      }
    } catch {
      setError("Lost connection to the server. Press the button again to continue — finished passages are saved.");
    } finally {
      setRunning(false);
    }
  }

  if (left === 0 && !error) {
    return note ? <p className="mt-2 rounded-lg bg-green-50 border border-green-200 px-3 py-2 text-sm text-green-800">{note}</p> : null;
  }
  const doneCount = Math.max(0, total - left);
  const pct = total ? Math.round((doneCount / total) * 100) : 0;

  return (
    <div className="mt-2 rounded-lg bg-blue-50 border border-blue-200 px-3 py-2 text-sm text-blue-900 space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <span>{left} passages aren&apos;t ready for AI search yet.</span>
        {running ? (
          <button type="button" onClick={() => { stop.current = true; }} className="rounded-md border border-blue-300 bg-white text-blue-700 text-xs font-semibold px-3 py-1.5">Pause</button>
        ) : (
          <button type="button" onClick={run} className="rounded-md bg-blue-600 text-white text-xs font-semibold px-3 py-1.5">Prepare them for AI search</button>
        )}
      </div>
      {(running || doneCount > 0) && (
        <div>
          <div className="h-2 rounded-full bg-blue-100 overflow-hidden"><div className="h-full bg-blue-600 transition-all" style={{ width: `${pct}%` }} /></div>
          <p className="mt-1 text-xs text-blue-800">{running ? "Working — keep this page open. " : ""}{doneCount} of {total} done ({pct}%).</p>
        </div>
      )}
      {note && <p className="text-xs text-blue-800">{note}</p>}
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
