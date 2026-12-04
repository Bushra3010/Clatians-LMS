import AdminProgressPage from "@/app/admin/(panel)/progress/page";

export const dynamic = "force-dynamic";

/** Teachers see the same student progress view as the admin (read-only). */
export default function TeacherProgressPage() {
  return <AdminProgressPage />;
}
