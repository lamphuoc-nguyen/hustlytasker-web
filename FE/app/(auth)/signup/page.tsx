// Server Component (SSR) — no "use client" directive
// Route: /signup
import type { Metadata } from "next";
import SignupPageClient from "@/components/auth/signup-page-client";

export const metadata: Metadata = {
  title: "Sign Up",
  description:
    "Create a free HustlyTasker account and start managing your tasks smarter today.",
};

export default function SignupPage() {
  return <SignupPageClient />;
}
