"use client";

import { openDownloads } from "./lib/offline-downloads";
import ScreenGuard from "./components/ScreenGuard";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import TopBar, { TOP_BAR_H } from "./components/TopBar";
import BottomNav from "./components/BottomNav";
import HomeScreen from "./components/HomeScreen";
import CoursesScreen, { type CatalogItem } from "./components/CoursesScreen";
import PracticePage from "./components/detail/PracticePage";
import StudyScreen, { type SyllabusSubject } from "./components/StudyScreen";
import DoubtsScreen from "./components/DoubtsScreen";
import AiPrepScreen from "./components/AiPrepScreen";
import ReelsScreen from "./components/ReelsScreen";
import DesktopSidebar, { type DeskNavKey } from "./components/DesktopSidebar";
import DesktopHeader from "./components/DesktopHeader";
import DesktopHome from "./components/DesktopHome";
import { DeskTitleContext } from "./components/ui/kit";
import AiVocabPage from "./components/detail/AiVocabPage";
import AiTestPage from "./components/detail/AiTestPage";
import CollegePredictorPage from "./components/detail/CollegePredictorPage";
import ProfileScreen, { type ProfileMenuKey } from "./components/ProfileScreen";
import ClassReviewSheet from "./components/ClassReviewSheet";
import { FeeDuePopup, type FeeDue } from "./components/FeeDues";

import ContentListPage, { type ContentItem } from "./components/detail/ContentListPage";
import FreeResourcesPage, { type FreeCategory } from "./components/detail/FreeResourcesPage";
import CurrentAffairsPage from "./components/detail/CurrentAffairsPage";
import { DEMO_VIDEO } from "./lib/demo-media";
import AiPracticePage from "./components/detail/AiPracticePage";
import SlotsPage, { type SlotOpen, type SlotBooking } from "./components/detail/SlotsPage";
import MyPaymentsPage, { type PaymentItem } from "./components/detail/MyPaymentsPage";
import StudyPlannerPage from "./components/detail/StudyPlannerPage";
import type { StudyTask } from "./lib/study-actions";
import NotesPage from "./components/detail/NotesPage";
import type { Note } from "./lib/note-actions";
import ReferPage, { type Referral } from "./components/detail/ReferPage";
import TopperStoriesPage from "./components/detail/TopperStoriesPage";
import WhatsNewPage from "./components/detail/WhatsNewPage";
import TipsTricksPage from "./components/detail/TipsTricksPage";
import LiveClassesPage, { type LiveClassItem } from "./components/detail/LiveClassesPage";
import ClassWatchPage, { youtubeId, type WatchTarget } from "./components/detail/ClassWatchPage";
import { TestSeriesPage, TestTakePage, TestResultPage, type TestListItem } from "./components/detail/TestPages";
import NotificationsPage, { type NotificationItem } from "./components/detail/NotificationsPage";
import ProgressPage, { type StudentProgress } from "./components/detail/ProgressPage";
import LeaderboardPage, { type Engagement } from "./components/detail/LeaderboardPage";
import SavedItemsPage, { type SavedItem } from "./components/detail/SavedItemsPage";
import CertificatePage, { type CertificateItem } from "./components/detail/CertificatePage";
import HelpSupportPage from "./components/detail/HelpSupportPage";
import SettingsPage from "./components/detail/SettingsPage";
import TopicPage from "./components/detail/TopicPage";
import LearningFlow, { ownedItems, type LearningNav, type LearningProgress } from "./components/learning/LearningFlow";

import { logoutAction, selectCourseAction, type NotifyPrefs } from "./lib/session-actions";
import { markNotificationsReadAction } from "./lib/notification-actions";
import { toggleContentDoneAction } from "./lib/progress-actions";
import { toggleSavedAction } from "./lib/saved-actions";
import { joinClassAction } from "./lib/class-actions";
import { askDoubtAction, postDoubtMessageAction, type DoubtMessage } from "./lib/doubt-actions";
import { startCheckoutAction, verifyCheckoutAction } from "./lib/payment-actions";
import { openRazorpayCheckout } from "./lib/razorpay-checkout";
import { startTestAction, submitAttemptAction, type StartResult, type SubmitResult } from "./lib/test-actions";
import { getTopicAction, setTopicDoneAction, askTopicDoubtAction, type TopicDetail } from "./lib/topic-actions";
import type { StudentResources } from "./lib/resource-types";
import { pushBack, goBack, initBack } from "./lib/back-stack";
import { clearOfflineCache } from "./components/OfflineSupport";

export type DoubtItem = {
  id: string;
  subject: string;
  body: string;
  status: string;
  answer: string;
  teacher: string | null;
  createdAt: string;
  messages: DoubtMessage[];
  attachmentUrl?: string;
};

export type StudentProfile = {
  name: string;
  email: string;
  batches: string[];
  contentCount: number;
  attendancePct: number | null;
  doubtsAsked: number;
};

type ContentBuckets = {
  video: ContentItem[];
  notes: ContentItem[];
  practice: ContentItem[];
  "current-affairs": ContentItem[];
};

type Screen = "home" | "courses" | "study" | "ai" | "reels";
type DetailPage = "videos" | "notes" | "practice" | "practice-material" | "ai-practice" | "current-affairs" | "toppers" | "whats-new" | "tips" | "live-classes" | "watch-class" | "slots" | "planner" | "my-notes" | "refer" | "tests" | "test-take" | "test-result" | "notifications" | "progress" | "leaderboard" | "saved" | "payments" | "certificates" | "help" | "settings" | "topic" | "study-library" | "free-resources" | "doubts" | "study-coach" | "ai-vocab" | "ai-test" | "college-predictor" | null;

// Phone-app shell: fluid width up to a phablet cap, centered on desktop.
const SHELL_MAX_W = 430;

interface StudentAppProps {
  upcomingClasses: LiveClassItem[];
  pastClasses: LiveClassItem[];
  attendancePct: number | null;
  content: ContentBuckets;
  doubts: DoubtItem[];
  profile: StudentProfile;
  catalog: CatalogItem[];
  tests: TestListItem[];
  practicePapers: TestListItem[];
  notifications: NotificationItem[];
  unreadCount: number;
  progress: StudentProgress;
  engagement: Engagement;
  saved: SavedItem[];
  savedTipKeys: string[];
  resources: StudentResources;
  slots: { open: SlotOpen[]; mine: SlotBooking[] };
  payments: PaymentItem[];
  tasks: StudyTask[];
  notes: Note[];
  referral: Referral;
  notifyPrefs: NotifyPrefs;
  certificates: CertificateItem[];
  syllabus: SyllabusSubject[];
  /** Classes behind no batch — Free Resources ▸ Live Classes. */
  freeClasses: { upcoming: LiveClassItem[]; past: LiveClassItem[] };
  /** The course heading the home screen — null until one is chosen or bought. */
  currentCourse: { id: string; name: string; purchased: boolean } | null;
  /** My Learning progress per enrolled course. */
  learning: LearningProgress[];
  /** Unpaid fee installments, with today's late fine. */
  feeDues: FeeDue[];
}

export default function StudentApp({ upcomingClasses, pastClasses, attendancePct, content, doubts, profile, catalog, tests, practicePapers, notifications, unreadCount, progress, engagement, saved, savedTipKeys, resources, slots, payments, tasks, notes, referral, notifyPrefs, certificates, syllabus, freeClasses, currentCourse, learning, feeDues }: StudentAppProps) {
  const router = useRouter();
  const [activeScreen, setActiveScreen] = useState<Screen>("home");
  const [showProfile, setShowProfile] = useState(false);

  // After a class: ask the student to rate the most recent one they attended
  // (ended within 3 days, not yet reviewed, not already skipped on this device).
  const [reviewPrompt, setReviewPrompt] = useState<LiveClassItem | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      const recent = [...pastClasses, ...freeClasses.past]
        .filter((c) => c.attended && !c.myRating && Date.now() - new Date(c.startAt).getTime() < 3 * 86_400_000)
        .sort((a, b) => b.startAt.localeCompare(a.startAt));
      let skipped: string[] = [];
      try { skipped = JSON.parse(localStorage.getItem("review-skipped") || "[]"); } catch { /* storage blocked */ }
      const next = recent.find((c) => !skipped.includes(c.id));
      if (next) setReviewPrompt(next);
    }, 1500);
    return () => clearTimeout(t);
  }, [pastClasses, freeClasses.past]);
  const skipReview = (id: string) => {
    try {
      const skipped: string[] = JSON.parse(localStorage.getItem("review-skipped") || "[]");
      localStorage.setItem("review-skipped", JSON.stringify([...skipped, id].slice(-50)));
    } catch { /* storage blocked */ }
    setReviewPrompt(null);
  };
  const [detailPage, setDetailPage] = useState<DetailPage>(null);
  // Which format Free Resources opens on — null lands on the format list.
  const [freeCategory, setFreeCategory] = useState<FreeCategory | null>(null);
  const [watchTarget, setWatchTarget] = useState<WatchTarget | null>(null);
  const [testSession, setTestSession] = useState<Extract<StartResult, { ok: true }> | null>(null);
  const [testResult, setTestResult] = useState<{ title: string; result: Extract<SubmitResult, { ok: true }> } | null>(null);
  const [topic, setTopic] = useState<TopicDetail | null>(null);
  // The Study tab's open subject/chapter, kept here so a student returning
  // from a topic lands back on the same chapter.
  const [syllabusNav, setSyllabusNav] = useState<{ subjectId: string | null; chapterId: string | null }>({ subjectId: null, chapterId: null });
  // My Learning's course → batch → chapter position, kept here (like
  // syllabusNav) so closing a topic returns to the chapter it came from.
  const [learningNav, setLearningNav] = useState<LearningNav>({ view: "list" });
  const learningRef = useRef<LearningNav>(learningNav);
  const showLearning = (n: LearningNav) => { learningRef.current = n; setLearningNav(n); };
  const navLearning = (next: LearningNav) => {
    const prev = learningRef.current;
    pushBack(() => showLearning(prev));
    showLearning(next);
  };
  // Where a test was opened from, so Exit / Back return there instead of the test list.
  const [testOrigin, setTestOrigin] = useState<"tests" | "topic">("tests");

  useEffect(() => {
    const el = document.getElementById("screen-content");
    if (el) el.scrollTop = 0;
  }, [activeScreen, detailPage]);

  // ── Navigation ──
  // Every screen change goes through navigate(), which records how to undo it
  // (see back-stack.ts). That keeps the phone's back gesture inside the app
  // instead of dropping the student back on the login page.
  type Nav = { screen: Screen; detail: DetailPage; profile: boolean };
  const navRef = useRef<Nav>({ screen: activeScreen, detail: detailPage, profile: showProfile });
  const restore = (n: Nav) => {
    navRef.current = n;
    setActiveScreen(n.screen);
    setDetailPage(n.detail);
    setShowProfile(n.profile);
  };
  /** Go somewhere new. "replace" swaps the current step instead of adding one. */
  const navigate = (next: Partial<Nav>, mode: "push" | "replace" = "push") => {
    const prev = navRef.current;
    const target = { ...prev, ...next };
    if (target.screen === prev.screen && target.detail === prev.detail && target.profile === prev.profile) return;
    if (mode === "push") pushBack(() => restore(prev));
    restore(target);
  };
  const back = () => goBack(() => restore({ ...navRef.current, detail: null, profile: false }));
  // Back on a root screen: another tab (or a leftover sheet) goes to Home first; on Home it closes the app.
  useEffect(() => {
    initBack(() => {
      const n = navRef.current;
      if (n.screen === "home" && !n.detail && !n.profile) return false;
      restore({ screen: "home", detail: null, profile: false });
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openDetail = (page: DetailPage) => navigate({ detail: page, profile: false });
  const closeDetail = back;
  const goScreen = (screen: Screen) => navigate({ screen, detail: null, profile: false });

  const handleToolClick = (tool: string) => {
    // "Video lectures" and "Study Notes" open the same subject-wise pages as
    // My Learning → Free Resources (CLAT sections → topics).
    const free: Record<string, FreeCategory> = { "videos": "video", "notes": "notes" };
    if (free[tool]) { setFreeCategory(free[tool]); openDetail("free-resources"); return; }
    const map: Record<string, DetailPage> = {
      "practice": "practice",
      "ai-practice": "ai-practice",
      "current-affairs": "current-affairs",
      "slots": "slots",
    };
    if (map[tool]) openDetail(map[tool]);
  };

  const handleKnowMoreClick = (item: string) => {
    const map: Record<string, DetailPage> = {
      "toppers": "leaderboard", // real leaderboard replaces the mock toppers page
      "whats-new": "whats-new",
      "tips": "tips",
    };
    if (map[item]) openDetail(map[item]);
  };

  // Open a class inside the app, with the private teacher chat underneath. A
  // YouTube stream/recording is embedded; any other link (Meet, Zoom…) can't
  // play in the app, so the demo lecture plays and the real link is one tap
  // away. Joining a class that is live records attendance.
  const openClass = async (cls: LiveClassItem | undefined, kind: "live" | "recording") => {
    if (!cls) return;
    const url = kind === "live" ? cls.joinUrl : cls.recordingUrl ?? "";
    const ytId = youtubeId(url);
    const joined = kind === "live" && cls.status === "live" ? await joinClassAction(cls.id) : { attended: false };
    if (joined.attended) router.refresh();
    setWatchTarget({
      title: cls.title,
      subtitle: [cls.subject, cls.teacher].filter(Boolean).join(" · "),
      ytId: ytId ?? "",
      videoUrl: ytId ? undefined : DEMO_VIDEO,
      externalUrl: !ytId && url ? url : undefined,
      demo: !ytId,
      notes: cls.notes,
      isLive: kind === "live" && cls.status === "live",
      classId: cls.id,
      attended: joined.attended || cls.attended,
    });
    openDetail("watch-class");
  };

  /** A sample live class or recording for a topic that has none — shows how joining and watching work. */
  const openDemoClass = (title: string, subject: string, kind: "live" | "recording") => {
    setWatchTarget({
      title: kind === "live" ? `${title} — Live Session` : `${title} — Doubt Session`,
      subtitle: [subject, "CLATians Faculty"].filter(Boolean).join(" · "),
      ytId: "",
      videoUrl: DEMO_VIDEO,
      demo: true,
      isLive: kind === "live",
    });
    openDetail("watch-class");
  };

  const allClasses = [...upcomingClasses, ...pastClasses];
  const handleJoinClass = (id: string) => openClass(allClasses.find((c) => c.id === id), "live");
  const handleWatchRecording = (cls: LiveClassItem) => openClass(cls, "recording");

  const handleAskDoubt = async (subject: string, body: string, attachmentUrl = "") => {
    await askDoubtAction(subject, body, attachmentUrl);
    router.refresh(); // re-fetch server props so the new doubt shows
  };

  const handleFollowUp = async (doubtId: string, body: string) => {
    const res = await postDoubtMessageAction(doubtId, body);
    if (res.ok) router.refresh();
    return res;
  };

  // Buying a batch: the server makes a Razorpay order, Razorpay Checkout
  // takes the payment, and the server verifies it before unlocking anything.
  const checkout = async (kind: "course" | "batch", id: string, method: string) => {
    const start = await startCheckoutAction(kind, id, method);
    if (!start.ok) return { ok: false, error: start.error };
    if (start.done) { router.refresh(); return { ok: true, invoiceNo: start.invoiceNo, amount: start.amount }; }
    const outcome = await openRazorpayCheckout(start.order, method);
    if (outcome.status === "dismissed") return { ok: false, error: "Payment cancelled — you can try again any time." };
    if (outcome.status === "failed") return { ok: false, error: outcome.error };
    const res = await verifyCheckoutAction({ orderId: outcome.orderId, paymentId: outcome.paymentId, signature: outcome.signature });
    if (res.ok) router.refresh(); // unlock the batch's content/classes
    return res;
  };
  const handleEnroll = (courseId: string, method: string) => checkout("course", courseId, method);
  const handleEnrollBatch = (batchId: string, method: string) => checkout("batch", batchId, method);

  const handleStartTest = async (testId: string, origin: "tests" | "topic" = "tests"): Promise<StartResult> => {
    const res = await startTestAction(testId);
    if (res.ok) {
      setTestOrigin(origin);
      setTestSession(res);
      openDetail("test-take");
    }
    return res;
  };

  // Re-read the open topic after anything that changes it (a doubt, a tick, a test).
  const reloadTopic = async (id: string) => {
    const res = await getTopicAction(id);
    if (res.ok) setTopic(res.topic);
  };

  const handleOpenTopic = async (id: string) => {
    const res = await getTopicAction(id);
    if (res.ok) {
      setTopic(res.topic);
      openDetail("topic");
    } else if (res.locked) {
      if (confirm(`${res.error}\n\nSee the batches you can join?`)) goScreen("courses");
    } else {
      alert(res.error);
    }
  };

  // The result screen replaced the test-taking step, so one step back lands
  // wherever the test was started from — the Test Series list or the topic.
  const leaveTest = () => {
    if (testOrigin === "topic" && topic) reloadTopic(topic.id);
    back();
  };

  const handleSubmitTest = async (answers: Record<string, string>) => {
    if (!testSession) return;
    const res = await submitAttemptAction(testSession.attemptId, answers);
    if (res.ok) {
      setTestResult({ title: testSession.title, result: res });
      navigate({ detail: "test-result" }, "replace");
      router.refresh();
    }
  };

  const openNotifications = () => {
    openDetail("notifications");
    if (unreadCount > 0) markNotificationsReadAction().then(() => router.refresh());
  };

  const handleProfileMenu = (key: ProfileMenuKey) => {
    // Leaving the profile sheet for a page replaces the sheet's step, so Back
    // from that page returns to the screen underneath, not to the sheet.
    const openFromProfile = (page: DetailPage) => navigate({ detail: page, profile: false }, "replace");
    switch (key) {
      case "progress": openFromProfile("progress"); break;
      case "planner": openFromProfile("planner"); break;
      case "notes": openFromProfile("my-notes"); break;
      case "ai-tutor": router.push("/tutor"); break;
      case "refer": openFromProfile("refer"); break;
      case "courses":
      case "browse-courses": navigate({ screen: "courses", detail: null, profile: false }, "replace"); break;
      case "tests": openFromProfile("tests"); break;
      case "saved": openFromProfile("saved"); break;
      case "downloads": openDownloads(); break;
      case "payments": openFromProfile("payments"); break;
      case "certificates": openFromProfile("certificates"); break;
      case "achievements": openFromProfile("leaderboard"); break;
      case "notifications":
        navigate({ detail: "notifications", profile: false }, "replace");
        if (unreadCount > 0) markNotificationsReadAction().then(() => router.refresh());
        break;
      case "help": openFromProfile("help"); break;
      case "settings": openFromProfile("settings"); break;
    }
  };

  const handleToggleDone = async (contentId: string) => {
    await toggleContentDoneAction(contentId);
    router.refresh();
  };

  const handleToggleSave = async (kind: string, key: string, title = "", subtitle = "") => {
    await toggleSavedAction(kind, key, title, subtitle);
    router.refresh();
  };

  // Tests is a nav tab even though it opens as a detail page, so it keeps the nav.
  // Always on, so every page can jump to another tab — except mid-test, where a stray tap would abandon the attempt.
  const showNav = detailPage !== "test-take";

  // ── Desktop (≥1024px): sidebar key, page title and breadcrumb ──
  const DESK_DETAIL: Partial<Record<NonNullable<DetailPage>, { key: DeskNavKey | null; title: string; parent?: string }>> = {
    "tests": { key: "tests", title: "Test Series", parent: "Practice" },
    "test-result": { key: "tests", title: "Test Result", parent: "Test Series" },
    "live-classes": { key: "live", title: "Live Classes", parent: "Practice" },
    "watch-class": { key: "live", title: "Class", parent: "Live Classes" },
    "free-resources": { key: "free", title: "Free Resources", parent: "Practice" },
    "college-predictor": { key: "predictor", title: "College Predictor", parent: "Tools" },
    "planner": { key: "planner", title: "Study Planner", parent: "Tools" },
    "doubts": { key: "doubts", title: "My Doubts", parent: "Tools" },
    "help": { key: "help", title: "Help & Support" },
    "settings": { key: "settings", title: "Settings" },
    "notifications": { key: null, title: "Notifications" },
    "progress": { key: null, title: "My Progress", parent: "Profile" },
    "study-coach": { key: "ai", title: "Study Coach", parent: "AI Prep" },
    "ai-practice": { key: "ai", title: "AI Practice", parent: "AI Prep" },
    "ai-test": { key: "ai", title: "AI Test", parent: "AI Prep" },
    "ai-vocab": { key: "ai", title: "Vocab Builder", parent: "AI Prep" },
    "current-affairs": { key: "free", title: "Current Affairs", parent: "Practice" },
    "topic": { key: "study", title: "Lesson", parent: "My Learning" },
    "payments": { key: null, title: "Payments & Invoices", parent: "Profile" },
    "certificates": { key: null, title: "Certificates", parent: "Profile" },
    "saved": { key: null, title: "Saved Content", parent: "Profile" },
    "leaderboard": { key: null, title: "Achievements", parent: "Profile" },
    "my-notes": { key: null, title: "My Notes", parent: "Profile" },
    "refer": { key: null, title: "Refer & Earn", parent: "Profile" },
    "slots": { key: null, title: "1:1 Sessions", parent: "Tools" },
  };
  const SCREEN_TITLE: Record<Screen, string> = { home: "Dashboard", courses: "Courses", study: "My Learning", ai: "AI Prep", reels: "Reels" };
  const deskDetail = detailPage ? DESK_DETAIL[detailPage] : undefined;
  const deskActive: DeskNavKey | null = showProfile ? "profile" : detailPage ? (deskDetail ? deskDetail.key : activeScreen) : activeScreen;
  const deskTitle = showProfile ? "My Profile" : deskDetail?.title ?? (detailPage ? SCREEN_TITLE[activeScreen] : SCREEN_TITLE[activeScreen]);
  const deskCrumbs = ["CLATians", ...(deskDetail?.parent ? [deskDetail.parent] : []), deskTitle];
  const deskNav = (k: DeskNavKey) => {
    if (k === "home" || k === "courses" || k === "ai" || k === "reels") return goScreen(k);
    if (k === "study") { showLearning({ view: "list" }); return goScreen("study"); }
    if (k === "profile") { if (!showProfile) navigate({ profile: true }); return; }
    const map: Partial<Record<DeskNavKey, NonNullable<DetailPage>>> = { tests: "tests", live: "live-classes", predictor: "college-predictor", planner: "planner", doubts: "doubts", help: "help", settings: "settings" };
    if (k === "free") { setFreeCategory(null); return openDetail("free-resources"); }
    const d = map[k];
    if (d) openDetail(d);
  };

  return (
    // Pinned to the viewport so the page itself never scrolls — only #screen-content does.
    // A scrolling document lets mobile Chrome slide its URL bar, and the bottom nav jumps with it.
    <div className="app-frame" style={{ position:"fixed", inset:0, background:"var(--app-bg)", display:"flex", alignItems:"stretch", justifyContent:"center" }}>
      <ScreenGuard />
      {/* Desktop (≥1024px): a left rail replaces the bottom bar. Hidden by CSS on phones. */}
      {detailPage !== "test-take" && (
        <DesktopSidebar active={deskActive} onNav={deskNav} name={profile.name} email={profile.email} />
      )}
      <div className="app-shell" style={{ width:"100%", maxWidth:SHELL_MAX_W, height:"100%", display:"flex", flexDirection:"column", position:"relative", background:"var(--app-bg)", overflow:"hidden", boxShadow:"var(--shadow-float)" }}>

        {detailPage !== "test-take" && <FeeDuePopup dues={feeDues} />}
        {reviewPrompt && detailPage !== "test-take" && !feeDues.some((d) => d.overdue) && (
          <ClassReviewSheet prompt cls={reviewPrompt} onClose={() => skipReview(reviewPrompt.id)} onDone={() => { setReviewPrompt(null); router.refresh(); }} />
        )}

        {showProfile && (
          <ProfileScreen
            profile={profile}
            onLogout={() => { clearOfflineCache(); logoutAction(); }}
            onClose={back}
            onMenu={handleProfileMenu}
          />
        )}

        {/* Top Bar — hidden while taking a test, which needs the whole screen */}
        {detailPage !== "test-take" && (
          <DesktopHeader
            title={deskTitle}
            crumbs={deskCrumbs}
            unreadCount={unreadCount}
            name={profile.name}
            onBell={openNotifications}
            onTests={() => openDetail("tests")}
            onPredictor={() => openDetail("college-predictor")}
            onProfile={() => { if (!showProfile) navigate({ profile: true }); }}
            onSettings={() => openDetail("settings")}
            onLogout={() => { clearOfflineCache(); logoutAction(); }}
          />
        )}
        {detailPage !== "test-take" && <TopBar onLogoClick={() => goScreen("home")} onBellClick={openNotifications} unreadCount={unreadCount} onPredictorClick={() => openDetail("college-predictor")}
          name={profile.name} onProfileClick={() => { if (!showProfile) navigate({ profile: true }); }} />}

        {/* Reels: a full-screen feed over the page (the bottom bar stays on top). */}
        {!detailPage && activeScreen === "reels" && <ReelsScreen />}

        {/* Scrollable content */}
        <div
          id="screen-content"
          className="no-scroll app-scroll"
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            overscrollBehavior: "contain",
            WebkitOverflowScrolling: "touch",
            // Clear the floating bottom nav so the last card can scroll above it.
            paddingBottom: showNav ? "calc(76px + env(safe-area-inset-bottom))" : undefined,
            // Bottom-pinned action bars sit on top of the nav, not under it.
            ["--nav-h" as string]: showNav ? "calc(70px + env(safe-area-inset-bottom))" : "0px",
            // The top bar floats over the page; start content below it, and let
            // sticky bars pin just under it.
            paddingTop: detailPage !== "test-take" ? TOP_BAR_H : undefined,
            ["--top-h" as string]: detailPage !== "test-take" ? `${TOP_BAR_H}px` : "0px",
          }}
        >
          <DeskTitleContext.Provider value={deskTitle}>
          <div className={detailPage ? "app-content is-detail" : "app-content"}>
          {/* ── Detail pages (no bottom nav) ── */}
          {detailPage === "videos"          && <ContentListPage onBack={closeDetail} type="video" items={content.video} onToggleDone={handleToggleDone} />}
          {detailPage === "notes"           && <ContentListPage onBack={closeDetail} type="notes" items={content.notes} onToggleDone={handleToggleDone} />}
          {detailPage === "practice" && (
            <PracticePage
              onBack={closeDetail}
              papers={practicePapers}
              material={content.practice}
              onStart={handleStartTest}
              onOpenMaterial={() => openDetail("practice-material")}
              onGenerate={() => openDetail("ai-practice")}
            />
          )}
          {detailPage === "practice-material" && <ContentListPage onBack={back} type="practice" items={content.practice} onToggleDone={handleToggleDone} />}
          {detailPage === "ai-practice"     && <AiPracticePage onBack={closeDetail} />}
          {detailPage === "ai-test" && <AiTestPage onBack={closeDetail} />}
          {detailPage === "college-predictor" && <CollegePredictorPage onBack={closeDetail} nlus={resources.nlus} />}
          {detailPage === "ai-vocab" && (
            <AiVocabPage
              onBack={closeDetail}
              vocab={resources.vocab}
              learned={saved.filter((it) => it.kind === "vocab").map((it) => it.key)}
              onToggleLearned={(word, meaning) => handleToggleSave("vocab", word, word, meaning)}
            />
          )}
          {detailPage === "doubts" && (
            <DoubtsScreen doubts={doubts} onAskDoubt={handleAskDoubt} onFollowUp={handleFollowUp} onBack={closeDetail} />
          )}
          {detailPage === "slots"           && <SlotsPage onBack={closeDetail} openSlots={slots.open} myBookings={slots.mine} />}
          {detailPage === "payments"        && <MyPaymentsPage onBack={closeDetail} payments={payments} studentName={profile.name} studentEmail={profile.email} dues={feeDues} />}
          {detailPage === "planner"         && <StudyPlannerPage onBack={closeDetail} initialTasks={tasks} />}
          {detailPage === "my-notes"        && <NotesPage onBack={closeDetail} initialNotes={notes} />}
          {detailPage === "refer"           && <ReferPage onBack={closeDetail} referral={referral} />}
          {detailPage === "current-affairs" && (
            <CurrentAffairsPage
              onBack={closeDetail}
            />
          )}
          {detailPage === "toppers"         && <TopperStoriesPage onBack={closeDetail} stories={resources.stories} />}
          {detailPage === "whats-new"       && <WhatsNewPage onBack={closeDetail} updates={resources.updates} />}
          {detailPage === "tips"            && (
            <TipsTricksPage
              onBack={closeDetail}
              tips={resources.tips}
              savedKeys={savedTipKeys}
              onToggleSave={(key, title, subtitle) => handleToggleSave("tip", key, title, subtitle)}
            />
          )}
          {detailPage === "live-classes"    && (
            <LiveClassesPage
              onBack={closeDetail}
              upcoming={upcomingClasses}
              past={pastClasses}
              attendancePct={attendancePct}
              onJoin={handleJoinClass}
              onWatchRecording={handleWatchRecording}
            />
          )}
          {detailPage === "watch-class" && watchTarget && (
            <ClassWatchPage onBack={closeDetail} target={watchTarget} />
          )}
          {detailPage === "tests" && (
            <TestSeriesPage onBack={closeDetail} tests={tests} onStart={handleStartTest} />
          )}
          {detailPage === "test-take" && testSession && (
            <TestTakePage session={testSession} onSubmit={handleSubmitTest} onExit={leaveTest} />
          )}
          {detailPage === "test-result" && testResult && (
            <TestResultPage title={testResult.title} result={testResult.result} onBack={leaveTest} />
          )}
          {detailPage === "notifications" && (
            <NotificationsPage onBack={closeDetail} items={notifications} />
          )}
          {(detailPage === "progress" || detailPage === "study-coach") && (
            <ProgressPage onBack={closeDetail} progress={progress} student={{ name: profile.name, batch: profile.batches[0] ?? "", attendancePct: profile.attendancePct }} title={detailPage === "study-coach" ? "Study Coach" : "My Progress"} />
          )}
          {detailPage === "leaderboard" && (
            <LeaderboardPage onBack={closeDetail} engagement={engagement} />
          )}
          {detailPage === "saved" && (
            <SavedItemsPage
              onBack={closeDetail}
              items={saved}
              onRemove={(kind, key) => handleToggleSave(kind, key)}
              onOpen={(kind, key) => {
                if (kind === "topic") { handleOpenTopic(key); return; }
                if (kind === "batch") {
                  const [courseId, batchId] = key.split(":");
                  showLearning({ view: "list", tab: "enrolled" });
                  goScreen("study");
                  navLearning({ view: "batch", courseId, batchId: batchId || null });
                  return;
                }
                openDetail(kind === "vocab" ? "ai-vocab" : "tips");
              }}
            />
          )}
          {detailPage === "certificates" && (
            <CertificatePage onBack={closeDetail} certificates={certificates} studentName={profile.name} />
          )}
          {detailPage === "topic" && topic && (
            <TopicPage
              key={topic.id}
              topic={topic}
              saved={saved.some((it) => it.kind === "topic" && it.key === topic.id)}
              onToggleSave={() => handleToggleSave("topic", topic.id, topic.title, `${topic.chapter} · ${topic.subject}`)}
              onBack={closeDetail}
              onStartTest={(testId) => handleStartTest(testId, "topic")}
              onDemoClass={(kind) => openDemoClass(topic.title, topic.subject, kind)}
              onAskDoubt={async (body, attachmentUrl) => {
                const res = await askTopicDoubtAction(topic.id, body, attachmentUrl ?? "");
                if (res.ok) await reloadTopic(topic.id);
                return res;
              }}
              onToggleDone={async (done) => {
                await setTopicDoneAction(topic.id, done);
                await reloadTopic(topic.id);
                router.refresh();
              }}
              onOpenTopic={handleOpenTopic}
              onJoinClass={handleJoinClass}
              onWatchRecording={handleWatchRecording}
            />
          )}
          {detailPage === "study-library" && (
            <StudyScreen
              videos={content.video}
              notes={content.notes}
              currentAffairs={content["current-affairs"]}
              tests={tests}
              progress={progress}
              onStartTest={handleStartTest}
              upcomingClasses={upcomingClasses}
              pastClasses={pastClasses}
              onJoinClass={handleJoinClass}
              onWatchRecording={handleWatchRecording}
              subjects={syllabus}
              onOpenTopic={handleOpenTopic}
              onBrowseCourses={() => goScreen("courses")}
              syllabusNav={syllabusNav}
              onSyllabusNav={setSyllabusNav}
              onOpenCurrentAffairs={() => openDetail("current-affairs")}
            />
          )}
          {detailPage === "free-resources" && (
            <FreeResourcesPage
              onBack={closeDetail}
              initialCategory={freeCategory}
              content={content}
              papers={practicePapers}
              tests={tests}
              classes={freeClasses}
              onToggleDone={handleToggleDone}
              onStartTest={(id) => handleStartTest(id)}
              onJoinClass={handleJoinClass}
              onWatchRecording={handleWatchRecording}
              onBrowseCourses={() => goScreen("courses")}
            />
          )}
          {detailPage === "help" && <HelpSupportPage onBack={closeDetail} />}
          {detailPage === "settings" && (
            <SettingsPage onBack={closeDetail} profile={profile} initialPrefs={notifyPrefs} onLogout={() => { clearOfflineCache(); logoutAction(); }} />
          )}

          {/* ── Main screens ── */}
          {!detailPage && activeScreen === "home" && (
            <div className="desk-only">
              <DesktopHome
                name={profile.name}
                owned={ownedItems(catalog)}
                learning={learning}
                progress={progress}
                engagement={engagement}
                upcoming={upcomingClasses}
                tests={[...tests, ...practicePapers]}
                notifications={notifications}
                onOpenBatch={(courseId, batchId) => { showLearning({ view: "list", tab: "enrolled" }); goScreen("study"); navLearning({ view: "batch", courseId, batchId }); }}
                onBrowseCourses={() => goScreen("courses")}
                onOpenTests={() => openDetail("tests")}
                onStartTest={(id) => { handleStartTest(id, "tests"); }}
                onJoinClass={handleJoinClass}
                onOpenLive={() => openDetail("live-classes")}
                onOpenNotifications={openNotifications}
                onOpenProgress={() => openDetail("progress")}
                onOpenMyLearning={() => { showLearning({ view: "list", tab: "enrolled" }); goScreen("study"); }}
                quick={{
                  tutor: () => router.push("/tutor"),
                  aiTest: () => openDetail("ai-test"),
                  free: () => { setFreeCategory(null); openDetail("free-resources"); },
                  ca: () => openDetail("current-affairs"),
                  slots: () => openDetail("slots"),
                  predictor: () => openDetail("college-predictor"),
                }}
              />
            </div>
          )}
          {!detailPage && activeScreen === "home" && (
            <div className="mobile-only">
            <HomeScreen
              onNavigate={(s) => goScreen(s as Screen)}
              onLogoClick={() => goScreen("home")}
              onToolClick={handleToolClick}
              onKnowMoreClick={handleKnowMoreClick}
              nextBooking={slots.mine[0] ? { teacher: slots.mine[0].teacher, startAt: slots.mine[0].startAt } : null}
              onOpenTests={() => openDetail("tests")}
              onOpenTutor={() => router.push("/tutor")}
              onOpenStories={() => openDetail("toppers")}
              stories={resources.stories}
              banners={resources.banners}
              onOpenBanner={(link) => {
                if (link === "tests") openDetail("tests");
                else if (link === "courses") goScreen("courses");
                else if (/^https?:\/\//i.test(link)) window.open(link, "_blank", "noopener");
              }}
            />
            </div>
          )}
          {!detailPage && activeScreen === "courses" && (
            <CoursesScreen
              catalog={catalog}
              onEnroll={handleEnroll}
              onEnrollBatch={handleEnrollBatch}
              onOpenContent={(key) => openDetail(key)}
              onOpenTests={() => openDetail("tests")}
              onOpenStudy={() => { showLearning({ view: "list", tab: "enrolled" }); goScreen("study"); }}
              onOpenCourseLearning={(courseId, batchId) => {
                // Land on their batch, with My Learning's list one Back away.
                showLearning({ view: "list", tab: "enrolled" });
                goScreen("study");
                navLearning({ view: "batch", courseId, batchId: batchId ?? null });
              }}
              onViewOrder={() => openDetail("payments")}
              selectedCourseId={currentCourse?.id ?? null}
              onSelectCourse={async (id) => {
                await selectCourseAction(id);
                router.refresh();
              }}
            />
          )}
          {!detailPage && activeScreen === "study"   && (
            <LearningFlow
              catalog={catalog}
              progress={learning}
              nav={learningNav}
              onNav={navLearning}
              onBack={back}
              onOpenTopic={handleOpenTopic}
              onBrowseCourses={() => goScreen("courses")}
              onOpenLibrary={() => { setFreeCategory(null); openDetail("free-resources"); }}
              onOpenFree={(cat) => { setFreeCategory(cat); openDetail("free-resources"); }}
              onReplaceNav={showLearning}
              onStartTest={(testId) => handleStartTest(testId, "tests")}
              onOpenNotifications={() => openDetail("notifications")}
              unreadCount={unreadCount}
              savedBatchKeys={saved.filter((it) => it.kind === "batch").map((it) => it.key)}
              onToggleSaveBatch={(key, title, subtitle) => handleToggleSave("batch", key, title, subtitle)}
              onBookSession={() => openDetail("slots")}
              onAskDoubt={() => openDetail("doubts")}
              onOpenPlanner={() => openDetail("planner")}
              onOpenMocks={() => openDetail("tests")}
              mentorBookings={slots.mine}
            />
          )}
          {!detailPage && activeScreen === "ai" && (
            <AiPrepScreen
              onOpenTutor={() => router.push("/tutor")}
              onOpenPractice={() => openDetail("ai-practice")}
              onOpenCoach={() => openDetail("study-coach")}
              onOpenVocab={() => openDetail("ai-vocab")}
              onOpenTest={() => openDetail("ai-test")}
              onOpenDoubts={() => openDetail("doubts")}
              activity={{
                sessions: progress.practice.sessions,
                accuracy: progress.practice.accuracy,
                words: saved.filter((it) => it.kind === "vocab").length,
              }}
            />
          )}
          </div>
          </DeskTitleContext.Provider>
        </div>

        {/* Bottom Nav — on every page except while taking a test */}
        {showNav && (
          <BottomNav
            active={showProfile ? "profile" : activeScreen}
            onChange={(s) => {
              // The My Learning tab always opens on its main list, not on whatever batch / chapter was open last.
              if (s === "study") showLearning({ view: "list" });
              goScreen(s);
            }}
            onOpenProfile={() => { if (!showProfile) navigate({ profile: true }); }}
          />
        )}
      </div>
    </div>
  );
}
