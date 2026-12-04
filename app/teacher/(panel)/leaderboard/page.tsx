import AdminLeaderboardPage from "@/app/admin/(panel)/leaderboard/page";

export const dynamic = "force-dynamic";

/** Teachers see the same student leaderboard view as the admin (read-only). */
export default function TeacherLeaderboardPage() {
  return <AdminLeaderboardPage />;
}
