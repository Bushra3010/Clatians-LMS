import UsersManager from "@/app/components/manage/UsersManager";

export const dynamic = "force-dynamic";

export default function Page() {
  return <UsersManager view="student" />;
}
