import type { Metadata } from "next";
import LoginPageClient from "@/components/auth/login-page-client";

export const metadata: Metadata = {
  title: "Sign In | HustlyTasker",
  description: "Login to your HustlyTasker account.",
};

export default function LoginPage() {
  return <LoginPageClient />;
}
