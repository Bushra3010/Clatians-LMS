"use client";

import { useState } from "react";
import { AppIcon, type IconName } from "./AppIcon";
import type { Owned, LearningProgress } from "./learning/LearningFlow";
import type { StudentProgress } from "./detail/ProgressPage";
import type { Engagement } from "./detail/LeaderboardPage";
import type { LiveClassItem } from "./detail/LiveClassesPage";
import type { TestListItem } from "./detail/TestPages";
import type { NotificationItem } from "./detail/NotificationsPage";
import { fmtIST } from "../lib/dates";

/**
 * Desktop dashboard (≥1024px) — the Home tab as a web app shows it: a
 * greeting, KPI cards, then tables and panels. Phones keep HomeScreen.
 */

type Props = {
  name: string;
  owned: Owned[];
  learning: LearningProgress[];
  progress: StudentProgress;
  engagement: Engagement;
  upcoming: LiveClassItem[];
  tests: TestListItem[];
  notifications: NotificationItem[];
  onOpenBatch: (courseId: string, batchId: string | null) => void;
  onBrowseCourses: () => void;
  onOpenTests: () => void;
  onStartTest: (id: string) => void;
  onJoinClass: (id: string) => void;
  onOpenLive: () => void;
  onOpenNotifications: () => void;
  onOpenProgress: () => void;
  onOpenMyLearning: () => void;
  quick: { tutor: () => void; aiTest: () => void; free: () => void; ca: () => void; slots: () => void; predictor: () => void };
};

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const when = (iso: string) => fmtIST(iso, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
const ago = (iso: string, now: number) => {
  const m = Math.round((now - new Date(iso).getTime()) / 60000);
  if (m < 60) return `${Math.max(1, m)}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
};

function Panel({ title, action, onAction, children, pad = true }: { title: string; action?: string; onAction?: () => void; children: React.ReactNode; pad?: boolean }) {
  return (
    <section className="dp">
      <header className="dp-head">
        <h2>{title}</h2>
        {action && <button onClick={onAction} className="dp-link">{action} <AppIcon name="arrowRight" size={13} /></button>}
      </header>
      <div style={pad ? { padding: "4px 18px 16px" } : undefined}>{children}</div>
    </section>
  );
}

function Kpi({ icon, tone, label, value, sub }: { icon: IconName; tone: string; label: string; value: string; sub?: string }) {
  return (
    <div className="dk">
      <span className="dk-icon" style={{ background: `${tone}14`, color: tone }}><AppIcon name={icon} size={18} color={tone} /></span>
      <span style={{ minWidth: 0 }}>
        <span className="dk-label">{label}</span>
        <span className="dk-value">{value}</span>
        {sub && <span className="dk-sub">{sub}</span>}
      </span>
    </div>
  );
}

export default function DesktopHome(p: Props) {
  // The clock is read once per visit, not on every render.
  const [now] = useState(() => Date.now());
  const hour = new Date(now).getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const first = p.name.split(" ")[0] || p.name;
  const overall = pct(p.progress.contentDone, p.progress.contentTotal);
  const prog = (courseId: string) => p.learning.find((l) => l.courseId === courseId) ?? { lessons: 0, done: 0, minutes: 0 };
  const live = p.upcoming.filter((c) => c.status === "live");
  const next = [...live, ...p.upcoming.filter((c) => c.status !== "live" && new Date(c.startAt).getTime() + c.durationMin * 60000 > now)].slice(0, 5);
  const testRows = [...p.tests].sort((a, b) => (b.myAttempts > 0 ? 1 : 0) - (a.myAttempts > 0 ? 1 : 0)).slice(0, 6);
  const subjects = [...p.progress.subjects].sort((a, b) => a.pct - b.pct).slice(0, 5);
  const color = (v: number) => (v < 40 ? "var(--error-text)" : v < 70 ? "var(--warning-text)" : "var(--green)");

  const quick: { label: string; icon: IconName; tone: string; on: () => void }[] = [
    { label: "Ask AI Tutor", icon: "chat", tone: "#2563EB", on: p.quick.tutor },
    { label: "Take AI Test", icon: "clipboard", tone: "#DC2626", on: p.quick.aiTest },
    { label: "Free Resources", icon: "gift", tone: "#059669", on: p.quick.free },
    { label: "Current Affairs", icon: "newspaper", tone: "#D97706", on: p.quick.ca },
    { label: "Book 1:1 Slot", icon: "calendar", tone: "#7C3AED", on: p.quick.slots },
    { label: "College Predictor", icon: "graduation", tone: "#0891B2", on: p.quick.predictor },
  ];

  return (
    <div className="dhome">
      {/* Greeting */}
      <div className="dhome-hello">
        <div>
          <h2>{greet}, {first}</h2>
          <p>{fmtIST(new Date(now).toISOString(), { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · Here&apos;s your preparation at a glance.</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={p.onBrowseCourses} className="dbtn ghost"><AppIcon name="library" size={15} /> Browse courses</button>
          <button onClick={p.onOpenTests} className="dbtn primary"><AppIcon name="play" size={13} color="white" fill="white" /> Take a mock test</button>
        </div>
      </div>

      {/* KPIs */}
      <div className="dk-row">
        <Kpi icon="book" tone="#2563EB" label="Enrolled batches" value={String(p.owned.length)} sub={p.owned.length ? "Active learning" : "None yet"} />
        <Kpi icon="checkCircle" tone="#059669" label="Course completion" value={`${overall}%`} sub={`${p.progress.contentDone} of ${p.progress.contentTotal} items`} />
        <Kpi icon="clipboard" tone="#7C3AED" label="Tests taken" value={String(p.progress.testsTaken)} sub={p.progress.testAvgPct === null ? "No score yet" : `Avg ${p.progress.testAvgPct}%`} />
        <Kpi icon="trophy" tone="#D97706" label="Best score" value={p.progress.testBestPct === null ? "—" : `${p.progress.testBestPct}%`} sub={p.engagement.myRank ? `Rank #${p.engagement.myRank} of ${p.engagement.totalStudents}` : "Take a test to rank"} />
        <Kpi icon="flame" tone="#DC2626" label="Study streak" value={`${p.engagement.streak} day${p.engagement.streak === 1 ? "" : "s"}`} sub={`${p.engagement.myPoints} points`} />
      </div>

      <div className="dgrid">
        <div className="dcol">
          {/* Continue learning — a table */}
          <Panel title="Continue learning" action="My Learning" onAction={p.onOpenMyLearning} pad={false}>
            {p.owned.length === 0 ? (
              <div className="dp-empty">
                <AppIcon name="book" size={22} color="var(--ink-mute)" />
                <span>You haven&apos;t joined a batch yet.</span>
                <button onClick={p.onBrowseCourses} className="dbtn primary sm">Browse courses</button>
              </div>
            ) : (
              <table className="dt">
                <thead><tr><th>Batch</th><th>Progress</th><th style={{ textAlign: "right" }}>Lessons</th><th /></tr></thead>
                <tbody>
                  {p.owned.slice(0, 6).map(({ key, course: c, batch: b }) => {
                    const pr = prog(c.id);
                    const v = pct(pr.done, pr.lessons);
                    return (
                      <tr key={key} onClick={() => p.onOpenBatch(c.id, b?.id ?? null)}>
                        <td>
                          <span className="dt-main">{b?.name ?? c.name}</span>
                          <span className="dt-sub">{c.name}</span>
                        </td>
                        <td style={{ width: "34%" }}>
                          <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <span className="dbar"><span style={{ width: `${v}%` }} /></span>
                            <b style={{ fontSize: 12.5, minWidth: 34, textAlign: "right" }}>{v}%</b>
                          </span>
                        </td>
                        <td style={{ textAlign: "right", color: "var(--ink-soft)" }}>{pr.lessons ? `${pr.done}/${pr.lessons}` : "—"}</td>
                        <td style={{ textAlign: "right" }}><span className="dt-go">{pr.done > 0 ? "Continue" : "Start"} <AppIcon name="chevronRight" size={13} /></span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Panel>

          {/* Tests — a table */}
          <Panel title="Mock tests" action="Test Series" onAction={p.onOpenTests} pad={false}>
            {testRows.length === 0 ? (
              <div className="dp-empty"><AppIcon name="clipboard" size={22} color="var(--ink-mute)" /><span>No tests available yet.</span></div>
            ) : (
              <table className="dt">
                <thead><tr><th>Test</th><th>Questions</th><th>Duration</th><th>Best score</th><th /></tr></thead>
                <tbody>
                  {testRows.map((t) => {
                    const best = t.bestScore !== null && t.bestTotal ? pct(t.bestScore, t.bestTotal) : null;
                    return (
                      <tr key={t.id}>
                        <td><span className="dt-main">{t.title}</span><span className="dt-sub">{t.free ? "Free" : "Batch"}{t.myAttempts ? ` · ${t.myAttempts} attempt${t.myAttempts > 1 ? "s" : ""}` : ""}</span></td>
                        <td style={{ color: "var(--ink-soft)" }}>{t.questionCount}</td>
                        <td style={{ color: "var(--ink-soft)" }}>{t.durationMin > 0 ? `${t.durationMin} min` : "Untimed"}</td>
                        <td>{best === null ? <span style={{ color: "var(--ink-mute)" }}>—</span> : <span className="dtag" style={{ color: color(best), background: "var(--app-bg)" }}>{best}%</span>}</td>
                        <td style={{ textAlign: "right" }}><button onClick={() => p.onStartTest(t.id)} className="dbtn ghost sm">{t.myAttempts ? "Retake" : "Start"}</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Panel>

          {/* Quick actions */}
          <Panel title="Quick actions">
            <div className="dq">
              {quick.map((q) => (
                <button key={q.label} onClick={q.on} className="dq-item">
                  <span className="dk-icon" style={{ background: `${q.tone}14` }}><AppIcon name={q.icon} size={17} color={q.tone} /></span>
                  {q.label}
                </button>
              ))}
            </div>
          </Panel>
        </div>
        <div className="dcol">
          {/* Live classes */}
          <Panel title="Live classes" action="View all" onAction={p.onOpenLive}>
            {next.length === 0 ? (
              <div className="dp-empty"><AppIcon name="video" size={22} color="var(--ink-mute)" /><span>No classes scheduled.</span></div>
            ) : next.map((c) => {
              const isLive = c.status === "live";
              return (
                <div key={c.id} className="dl-row">
                  <span className="dl-date" style={isLive ? { background: "#FDECEC", color: "#DC2626" } : undefined}>
                    {isLive ? <><span className="dl-dot" />LIVE</> : <>
                      <b>{fmtIST(c.startAt, { day: "numeric" })}</b>{fmtIST(c.startAt, { month: "short" })}
                    </>}
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span className="dt-main" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.title}</span>
                    <span className="dt-sub">{isLive ? `Now · ${c.teacher ?? "Faculty"}` : `${when(c.startAt)} · ${c.teacher ?? "Faculty"}`}</span>
                  </span>
                  {isLive && <button onClick={() => p.onJoinClass(c.id)} className="dbtn danger sm">Join</button>}
                </div>
              );
            })}
          </Panel>

          {/* Subject accuracy */}
          <Panel title="Subject accuracy" action="Full report" onAction={p.onOpenProgress}>
            {subjects.length === 0 ? (
              <div className="dp-empty"><AppIcon name="chart" size={22} color="var(--ink-mute)" /><span>Take a test to see your strengths.</span></div>
            ) : subjects.map((s) => (
              <div key={s.subject} style={{ padding: "9px 0" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
                  <span style={{ fontWeight: 600, color: "var(--ink)" }}>{s.subject}</span>
                  <b style={{ color: color(s.pct) }}>{s.pct}%</b>
                </div>
                <span className="dbar"><span style={{ width: `${s.pct}%`, background: color(s.pct) }} /></span>
              </div>
            ))}
          </Panel>

          {/* Notifications */}
          <Panel title="Recent activity" action="All notifications" onAction={p.onOpenNotifications}>
            {p.notifications.length === 0 ? (
              <div className="dp-empty"><AppIcon name="bell" size={22} color="var(--ink-mute)" /><span>You&apos;re all caught up.</span></div>
            ) : p.notifications.slice(0, 5).map((n) => (
              <div key={n.id} className="dl-row">
                <span className="dn-dot" style={{ background: n.read ? "var(--line-strong)" : "var(--blue)" }} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className="dt-main" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontWeight: n.read ? 600 : 700 }}>{n.title}</span>
                  <span className="dt-sub" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{n.body}</span>
                </span>
                <span style={{ fontSize: 11.5, color: "var(--ink-mute)", flexShrink: 0 }}>{ago(n.createdAt, now)}</span>
              </div>
            ))}
          </Panel>
        </div>
      </div>
    </div>
  );
}
