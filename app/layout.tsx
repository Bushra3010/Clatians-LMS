import type { Metadata, Viewport } from "next";
import { Poppins } from "next/font/google";
import "./globals.css";
import OfflineSupport from "./components/OfflineSupport";

// Self-hosted via next/font — no runtime requests, no layout shift.
// Poppins is the geometric, rounded sans that reads as a modern study app.
const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  display: "swap",
  variable: "--font-poppins",
});

export const metadata: Metadata = {
  title: "CLATians LMS",
  description: "India's Best CLAT & CUET Preparation Platform",
};

// An app, not a web page: no pinch or double-tap zoom, no zoom on focusing a field.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={poppins.variable}>
      <body suppressHydrationWarning style={{ margin: 0, padding: 0, minHeight: "100vh", fontFamily: "var(--font-poppins)" }}>
        {children}
        <OfflineSupport />
      </body>
    </html>
  );
}
