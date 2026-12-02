import { requireRole } from "@/app/lib/auth";
import ClassReviews from "@/app/components/manage/ClassReviews";

export const dynamic = "force-dynamic";

/** A teacher's own class reviews (an admin here sees everyone's). */
export default async function TeacherReviewsPage() {
  const user = await requireRole(["teacher", "admin"]);
  return <ClassReviews teacherId={user.role === "admin" ? null : user.id} />;
}
