import { renderAuth } from "./render-auth";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  return renderAuth(tab === "register" ? "register" : "login");
}
