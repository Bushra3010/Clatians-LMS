"use server";

import { revalidatePath } from "next/cache";
import { db, newId } from "./db";
import { requireRole } from "./auth";
import { notify } from "./notify";

/**
 * Give some of your referral credit to another registered student, by email.
 * The deduction only succeeds if the balance still covers it, so the same
 * credit can't be sent twice.
 */
export async function transferCreditAction(toEmail: string, amount: number): Promise<{ ok: boolean; error?: string; balance?: number; toName?: string }> {
  const user = await requireRole(["student"]);
  const email = String(toEmail ?? "").trim().toLowerCase();
  const amt = Math.floor(Number(amount));
  if (!/^\S+@\S+\.\S+$/.test(email)) return { ok: false, error: "Enter your friend's email address." };
  if (!(amt >= 1)) return { ok: false, error: "Enter an amount of at least ₹1." };
  if (email === user.email.toLowerCase()) return { ok: false, error: "You can't send credit to yourself." };

  const to = await db.prepare("SELECT id, name FROM users WHERE email = ? AND role = 'student' AND status = 'active'").get(email) as { id: string; name: string } | undefined;
  if (!to) return { ok: false, error: "No CLATians student is registered with that email." };

  const taken = await db.prepare("UPDATE users SET referral_credit = referral_credit - ? WHERE id = ? AND referral_credit >= ?").run(amt, user.id, amt);
  if (taken.changes !== 1) return { ok: false, error: "You don't have that much credit." };
  await db.prepare("UPDATE users SET referral_credit = referral_credit + ? WHERE id = ?").run(amt, to.id);
  await db.prepare("INSERT INTO credit_transfers (id, from_id, to_id, amount) VALUES (?, ?, ?, ?)").run(newId(), user.id, to.id, amt);

  const inr = `₹${amt.toLocaleString("en-IN")}`;
  await notify(to.id, "payment", `You received ${inr} credit 🎁`, `${user.name} sent you ${inr} referral credit. It auto-applies as a discount on your next fee payment.`);
  await notify(user.id, "payment", `${inr} credit sent`, `You sent ${inr} referral credit to ${to.name}.`);

  const left = await db.prepare("SELECT referral_credit FROM users WHERE id = ?").get(user.id) as { referral_credit: number };
  revalidatePath("/");
  return { ok: true, balance: left.referral_credit, toName: to.name };
}
