import { Suspense } from "react";
import type { Metadata } from "next";
import LoginPageClient from "@/components/auth/login-page-client";

export const metadata: Metadata = {
  title: "Sign In",
  description: "Login to your HustlyTasker account.",
};

export default function LoginPage() {
  // LoginPageClient reads the URL with useSearchParams(), which needs a boundary here.
  return (
    <Suspense>
      <LoginPageClient />
    </Suspense>
  );
}
