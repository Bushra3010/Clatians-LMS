import { NextResponse } from "next/server";
import { requireAdmin } from "@/app/lib/auth";
import { syncCatalog } from "@/app/lib/catalog/sync";

export const dynamic = "force-dynamic";

/** Admin-triggered re-sync of the course catalog from the CLATians website. */
export async function POST() {
  await requireAdmin();
  const result = await syncCatalog();
  // Only the catalog — no demo study content is added any more.
  return NextResponse.json(result);
}
