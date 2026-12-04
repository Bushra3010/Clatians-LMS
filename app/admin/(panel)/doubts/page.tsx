import TeacherDoubtsPage from "@/app/teacher/(panel)/doubts/page";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // AI drafting can occasionally take longer than 10s

/** Admins see and answer the same doubt queue the teachers work from. */
export default function AdminDoubtsPage() {
  return <TeacherDoubtsPage />;
}
