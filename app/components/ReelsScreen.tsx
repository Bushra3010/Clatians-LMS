"use client";

import { useEffect, useRef, useState } from "react";
import { AppIcon } from "./AppIcon";
import { getReelsAction } from "../lib/reel-actions";
import type { Reel } from "../lib/instagram";
import { shareText } from "../lib/share";

/**
 * The Reels tab: CLATians' latest short videos, full screen, one per swipe —
 * like the Instagram reels feed. The video in view plays (muted until tapped);
 * the rest pause.
 */
export default function ReelsScreen() {
  const [reels, setReels] = useState<Reel[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [muted, setMuted] = useState(true);
  const [current, setCurrent] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    getReelsAction()
      .then((r) => { if (alive) setReels(r); })
      .catch(() => { if (alive) { setReels([]); setFailed(true); } });
    return () => { alive = false; };
  }, []);

  // Which reel is on screen: whichever is mostly in view (works for swipes,
  // keyboard, and programmatic scrolls alike).
  useEffect(() => {
    const root = scroller.current;
    if (!root || !reels?.length) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting && e.intersectionRatio >= 0.6) setCurrent(Number((e.target as HTMLElement).dataset.index));
      }
    }, { root, threshold: [0.6] });
    root.querySelectorAll("section[data-index]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [reels]);

  return (
    <div className="reels-root" style={{ position: "absolute", inset: 0, zIndex: 50, background: "#000", color: "white" }}>
      {/* Title over the feed */}
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, zIndex: 3, padding: "16px 18px", display: "flex", alignItems: "center", justifyContent: "space-between", background: "linear-gradient(180deg, rgba(0,0,0,0.55), transparent)", pointerEvents: "none" }}>
        <span style={{ fontSize: 21, fontWeight: 800, letterSpacing: "-0.01em" }}>Reels</span>
        <a href="https://www.instagram.com/clatians/" target="_blank" rel="noopener noreferrer" style={{ fontSize: 12.5, fontWeight: 700, color: "rgba(255,255,255,0.85)", textDecoration: "none", pointerEvents: "auto" }}>@clatians</a>
      </div>

      {reels === null ? (
        <Centered><span className="reels-spin" />Loading reels…</Centered>
      ) : reels.length === 0 ? (
        <Centered>
          <AppIcon name="video" size={40} color="rgba(255,255,255,0.6)" />
          <p style={{ margin: "12px 0 0", fontSize: 16, fontWeight: 800 }}>{failed ? "Couldn't load reels" : "No reels yet"}</p>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "rgba(255,255,255,0.65)", maxWidth: 260, textAlign: "center" }}>
            {failed ? "Check your internet and open this tab again." : "New reels from @clatians on Instagram will show up here."}
          </p>
        </Centered>
      ) : (
        <div ref={scroller} className="reels-feed"
          style={{ position: "absolute", inset: 0, overflowY: "auto", scrollSnapType: "y mandatory", overscrollBehavior: "contain", scrollbarWidth: "none" }}>
          {reels.map((r, i) => (
            <ReelItem key={r.id} index={i} reel={r} active={i === current} near={Math.abs(i - current) <= 1} muted={muted} onToggleMute={() => setMuted((m) => !m)} />
          ))}
        </div>
      )}
    </div>
  );
}

function ReelItem({ index, reel, active, near, muted, onToggleMute }: { index: number; reel: Reel; active: boolean; near: boolean; muted: boolean; onToggleMute: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [paused, setPaused] = useState(false);
  const [more, setMore] = useState(false);

  // Play only the reel on screen. Browsers only autoplay muted video, and React
  // doesn't reliably set `muted` on the element, so it's set here directly.
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    v.muted = muted;
    if (active && !paused) {
      const go = () => v.play().catch(() => {
        // Sound on isn't allowed without a tap yet — fall back to muted.
        if (!v.muted) { v.muted = true; v.play().catch(() => {}); }
      });
      if (v.readyState >= 2) go();
      else v.addEventListener("loadeddata", go, { once: true });
      return () => v.removeEventListener("loadeddata", go);
    }
    v.pause();
    if (!active) v.currentTime = 0;
  }, [active, paused, muted]);

  const tap = () => {
    if (muted) { onToggleMute(); return; } // first tap turns the sound on
    setPaused((p) => !p);
  };
  const date = reel.postedAt ? new Date(reel.postedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "";
  const share = () => { void shareText("CLATians", `${reel.caption.slice(0, 120) || "Watch this on CLATians"}\n${reel.permalink || reel.videoUrl}`); };

  return (
    <section data-index={index} style={{ position: "relative", height: "100%", scrollSnapAlign: "start", scrollSnapStop: "always", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
      {reel.videoUrl ? (
        <video ref={video} src={near ? reel.videoUrl : undefined} poster={reel.thumbUrl || undefined} muted={muted} autoPlay={active} loop playsInline preload={near ? "auto" : "none"}
          onClick={tap} className="reels-video"
          style={{ width: "100%", height: "100%", objectFit: "cover", cursor: "pointer", background: "#000" }} />
      ) : reel.embedUrl ? (
        near ? (
          <iframe src={reel.embedUrl} title={reel.caption || "CLATians reel"} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen
            style={{ width: "min(100%, 420px)", height: "calc(100% - 150px)", border: "none", borderRadius: 14, background: "white" }} />
        ) : <span />
      ) : null}

      {/* Tap state */}
      {reel.videoUrl && active && (muted || paused) && (
        <button onClick={tap} aria-label={muted ? "Turn sound on" : "Play"} style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%,-50%)", width: 64, height: 64, borderRadius: "50%", border: "none", background: "rgba(0,0,0,0.45)", color: "white", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
          {muted ? <SpeakerOff /> : <AppIcon name="play" size={28} color="white" fill="white" />}
        </button>
      )}

      {/* Side actions */}
      <div style={{ position: "absolute", right: 12, bottom: "calc(110px + env(safe-area-inset-bottom))", display: "flex", flexDirection: "column", gap: 18, zIndex: 2 }}>
        {reel.videoUrl && <SideBtn label={muted ? "Sound off" : "Sound on"} onClick={onToggleMute}>{muted ? <SpeakerOff /> : <SpeakerOn />}</SideBtn>}
        <SideBtn label="Share" onClick={share}><AppIcon name="share" size={24} color="white" /></SideBtn>
        {reel.permalink && (
          <a href={reel.permalink} target="_blank" rel="noopener noreferrer" aria-label="Open on Instagram" style={sideStyle}>
            <InstaIcon /><span style={sideLabel}>Instagram</span>
          </a>
        )}
      </div>

      {/* Caption */}
      {(reel.caption || date) && (
        <div style={{ position: "absolute", left: 0, right: 70, bottom: 0, padding: "40px 16px calc(96px + env(safe-area-inset-bottom))", background: "linear-gradient(0deg, rgba(0,0,0,0.7), transparent)", zIndex: 1 }}>
          <p style={{ margin: 0, fontSize: 13.5, fontWeight: 800 }}>@clatians{date ? <span style={{ fontWeight: 500, color: "rgba(255,255,255,0.7)" }}> · {date}</span> : null}</p>
          {reel.caption && (
            <p onClick={() => setMore((m) => !m)} style={{ margin: "4px 0 0", fontSize: 13, lineHeight: 1.45, color: "rgba(255,255,255,0.92)", whiteSpace: "pre-wrap", cursor: "pointer", ...(more ? { maxHeight: 220, overflowY: "auto" } : { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }) }}>
              {reel.caption}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6, fontSize: 13, color: "rgba(255,255,255,0.8)", padding: 24 }}>{children}</div>;
}

const sideStyle: React.CSSProperties = { display: "flex", flexDirection: "column", alignItems: "center", gap: 4, background: "none", border: "none", color: "white", cursor: "pointer", textDecoration: "none", padding: 0 };
const sideLabel: React.CSSProperties = { fontSize: 10.5, fontWeight: 700, textShadow: "0 1px 3px rgba(0,0,0,0.6)" };

function SideBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return <button onClick={onClick} aria-label={label} style={sideStyle}>{children}<span style={sideLabel}>{label}</span></button>;
}

const SpeakerOff = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H2v6h4l5 4V5z" /><path d="m23 9-6 6M17 9l6 6" /></svg>
);
const SpeakerOn = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H2v6h4l5 4V5z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" /></svg>
);
const InstaIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="0.6" fill="white" /></svg>
);
