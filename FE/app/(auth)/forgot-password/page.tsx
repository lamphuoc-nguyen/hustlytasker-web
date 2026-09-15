import type { Metadata } from "next";
import ForgotPasswordClient from "@/components/auth/forgot-password-client";

export const metadata: Metadata = {
  title: "Reset Password | HustlyTasker",
  description: "Reset your HustlyTasker account password.",
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordClient />;
}
