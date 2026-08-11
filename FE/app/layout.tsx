import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

/**
 * Inter — body / UI font.
 * Purpose-built for screens; exceptional legibility at 11–15 px (labels,
 * input text, error messages). Includes tabular numerals for stable layouts.
 */
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

/**
 * Plus Jakarta Sans — heading / display font.
 * Warm, slightly-rounded terminals give HustlyTasker an approachable yet
 * professional feel. Pairs perfectly with Inter's clinical precision.
 */
const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "HustlyTasker",
  description: "Manage your tasks, track your hustle, and stay on top of everything that matters.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${plusJakartaSans.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
