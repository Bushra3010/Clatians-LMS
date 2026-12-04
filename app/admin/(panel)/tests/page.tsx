import TeacherTestsPage from "@/app/teacher/(panel)/tests/page";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // AI question generation can take up to ~40s

/** The admin manages every test with the full builder (the teacher one shows only their own). */
export default function AdminTestsPage() {
  return <TeacherTestsPage />;
}
