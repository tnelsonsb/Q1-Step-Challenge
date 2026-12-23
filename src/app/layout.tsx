import "@fontsource-variable/commissioner";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Maui Movement Trail", template: "%s | Maui Movement Trail" },
  description: "The Q1 2027 steps challenge for Hyatt Regency Maui staff.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#0d4a68" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
