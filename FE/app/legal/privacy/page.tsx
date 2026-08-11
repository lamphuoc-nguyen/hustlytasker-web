import type { Metadata } from "next";
import PrivacyPageClient from "@/components/legal/privacy-page-client";

export const metadata: Metadata = {
  title: "Privacy Policy | HustlyTasker",
  description: "Chính sách bảo mật của HustlyTasker.",
};

export default function PrivacyPage() {
  return <PrivacyPageClient />;
}
