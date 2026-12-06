import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Delete your CLATians account",
  description: "How to delete your CLATians student account and what happens to your data.",
};

/** Public page (no login) — Google Play's account-deletion link points here. */
export default function DeleteAccountPage() {
  const h2 = { fontSize: 18, margin: "26px 0 8px" } as const;
  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "32px 20px 60px", fontFamily: "system-ui, sans-serif", lineHeight: 1.6, color: "#0F172A" }}>
      <h1 style={{ fontSize: 26, margin: "0 0 6px" }}>Delete your CLATians account</h1>
      <p style={{ color: "#475569", margin: 0 }}>For the CLATians student app and website.</p>

      <h2 style={h2}>Delete it yourself in the app</h2>
      <ol>
        <li>Open the CLATians app and log in.</li>
        <li>Open your <b>Profile</b>.</li>
        <li>Tap <b>Delete my account</b>, type <b>DELETE</b> and tap <b>Delete forever</b>.</li>
      </ol>
      <p>Your account is deleted straight away.</p>

      <h2 style={h2}>Can&apos;t open the app?</h2>
      <p>
        Email <a href="mailto:info.ieepatna@gmail.com">info.ieepatna@gmail.com</a> from the email address on your account with the
        subject &quot;Delete my account&quot;. We delete it within 7 days and reply to confirm.
      </p>

      <h2 style={h2}>What is deleted</h2>
      <ul>
        <li>Your profile: name, email and phone number</li>
        <li>Your learning progress, saved items, notes and test attempts</li>
        <li>Your doubts and messages, notifications and sign-in sessions</li>
      </ul>

      <h2 style={h2}>What is kept</h2>
      <p>
        Payment and invoice records are kept without your name for as long as Indian tax law requires. Class attendance
        records may be kept without your name so batch reports stay correct.
      </p>
    </main>
  );
}
