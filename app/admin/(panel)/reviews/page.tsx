import { requireAdmin } from "@/app/lib/auth";
import ClassReviews from "@/app/components/manage/ClassReviews";

export const dynamic = "force-dynamic";

/** Every teacher's class reviews, with student names. */
export default async function AdminReviewsPage() {
  await requireAdmin();
  return <ClassReviews teacherId={null} />;
}
