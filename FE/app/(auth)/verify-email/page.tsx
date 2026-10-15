import { Suspense } from "react";
import type { Metadata } from "next";
import VerifyEmailClient from "@/components/auth/verify-email-client";

export const metadata: Metadata = {
  title: "Verify Email",
  description: "Verify your email address to finish setting up your HustlyTasker account.",
};

export default function VerifyEmailPage() {
  // VerifyEmailClient reads the URL with useSearchParams(), which needs a boundary here.
  return (
    <Suspense>
      <VerifyEmailClient />
    </Suspense>
  );
}
