import type { Metadata } from "next";
import VerifyEmailClient from "@/components/auth/verify-email-client";

export const metadata: Metadata = {
  title: "Verify Email | HustlyTasker",
  description: "Verify your email address to finish setting up your HustlyTasker account.",
};

export default function VerifyEmailPage() {
  return <VerifyEmailClient />;
}
