"use client";

import { useEffect, useState } from "react";

/**
 * True inside the Android student app (the Play Store build). Google Play
 * requires Play Billing for digital purchases made inside an app, so paid
 * enrolment and fee payments are turned off there for now; the website keeps
 * Razorpay. Matches STUDENT_APP_UA in student-app.ts.
 *
 * Starts false (same as the server render) and flips after mount, so there is
 * no hydration mismatch.
 */
export function useInStudentApp(): boolean {
  const [inApp, setInApp] = useState(false);
  useEffect(() => {
    setInApp(navigator.userAgent.includes("CLATiansStudentApp"));
  }, []);
  return inApp;
}
