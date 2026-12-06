"use server";

import { revalidatePath } from "next/cache";
import { db, newId } from "./db";
import { requireRole, requireAdmin } from "./auth";

/**
 * Users can report any AI answer, question or plan as wrong or harmful.
 * Google Play's AI-generated content policy requires this in-app reporting;
 * admins review the reports at /admin/ai-reports.
 */
const REASONS = new Set(["wrong", "offensive", "other"]);

export async function reportAiContentAction(input: { source: string; reason: string; note?: string; content: string }): Promise<{ ok: boolean; error?: string }> {
  const user = await requireRole(["student", "teacher", "admin", "parent"]);
  const reason = REASONS.has(input?.reason) ? input.reason : "other";
  const source = String(input?.source ?? "").slice(0, 40);
  const content = String(input?.content ?? "").slice(0, 4000);
  const note = String(input?.note ?? "").trim().slice(0, 500);
  if (!content.trim()) return { ok: false, error: "Nothing to report." };
  await db.prepare("INSERT INTO ai_reports (id, user_id, source, reason, note, content) VALUES (?, ?, ?, ?, ?, ?)")
    .run(newId(), user.id, source, reason, note, content);
  revalidatePath("/admin/ai-reports");
  return { ok: true };
}

export async function resolveAiReportAction(id: string): Promise<void> {
  await requireAdmin();
  await db.prepare("UPDATE ai_reports SET status = 'resolved' WHERE id = ?").run(String(id ?? ""));
  revalidatePath("/admin/ai-reports");
}
