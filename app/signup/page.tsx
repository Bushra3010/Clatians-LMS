import { renderAuth } from "../login/render-auth";

export const dynamic = "force-dynamic";

export default async function Page() {
  return renderAuth("register");
}
