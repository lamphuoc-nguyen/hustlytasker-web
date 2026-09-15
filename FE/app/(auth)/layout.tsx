// Server Component (SSR) — no "use client" directive
// Route group: (auth) — parentheses mean this folder name is NOT part of the URL.
// Both /login and /signup share this layout.
import type { Metadata } from "next";
import Navbar from "@/components/layout/navbar";
import ConditionalFooter from "@/components/layout/conditional-footer";

export const metadata: Metadata = {
  // Override the root layout title for auth pages
  title: {
    template: "%s | HustlyTasker",
    default: "HustlyTasker",
  },
  description:
    "Sign in or create an account to start managing your tasks with HustlyTasker.",
};

/**
 * Auth layout — wraps /login and /signup with Navbar + Footer.
 * Rendered as a Server Component on every request.
 *
 * Note: We use `{ children: React.ReactNode }` directly because the
 * generated LayoutRoutes type only includes "/" — route-group layouts
 * are not separate entries in Next.js's generated types.
 */
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      {/* Main auth content area — vertically centered between nav and footer */}
      <main className="flex flex-1 items-center justify-center bg-white px-4 py-12 sm:px-6 lg:px-8">
        {children}
      </main>
      <ConditionalFooter />
    </div>
  );
}
