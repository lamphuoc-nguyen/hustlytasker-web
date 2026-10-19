import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Noto_Sans, Plus_Jakarta_Sans } from "next/font/google";
import { Toaster } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import ThemeSync from "@/components/theme-sync";
import TrialBanner from "@/components/trial-banner";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import "./globals.css";

/**
 * Inter — body / UI font.
 * Purpose-built for screens; exceptional legibility at 11–15 px (labels,
 * input text, error messages). Includes tabular numerals for stable layouts.
 * "vietnamese" subset included — the product's UI copy is bilingual (EN/VI).
 */
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "vietnamese"],
  display: "swap",
});

/**
 * Plus Jakarta Sans — heading / display font.
 * Warm, slightly-rounded terminals give HustlyTasker an approachable yet
 * professional feel. Pairs perfectly with Inter's clinical precision.
 */
const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin", "vietnamese"],
  display: "swap",
});

/**
 * JetBrains Mono — code / tabular font (invite codes, chart figures).
 * Distinguishes ambiguous glyphs (0/O, 1/l/I) at small sizes, which plain
 * Inter tabular numerals don't do for mixed alphanumeric strings.
 */
const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin", "vietnamese"],
  display: "swap",
});

/**
 * Noto Sans — the invoice paper only (Create invoice). The invoice PDF embeds Noto Sans since 2026-10-19 (so Vietnamese
 * and "₫" print), and the paper shows the same face so text wraps where the PDF wraps it. Not preloaded: no other page
 * uses it, and the browser fetches it (only the subsets the text needs) when the paper renders.
 */
const notoSans = Noto_Sans({
  variable: "--font-invoice-paper",
  subsets: ["latin", "latin-ext", "vietnamese", "greek", "cyrillic"],
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "HustlyTasker",
  description: "Manage your tasks, track your hustle, and stay on top of everything that matters.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable} ${notoSans.variable} h-full antialiased`}
      // THEME_INIT_SCRIPT adds `dark` to this element's class before hydration.
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <ThemeSync />
        {process.env.NEXT_PUBLIC_TRIAL_MODE === "true" && <TrialBanner />}
        <TooltipProvider>
          {children}
          <Toaster />
        </TooltipProvider>
      </body>
    </html>
  );
}
