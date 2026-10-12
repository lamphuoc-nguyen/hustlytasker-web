import type { Metadata } from "next";
import PrivacyPageClient from "@/components/legal/privacy-page-client";

export const metadata: Metadata = {
  title: "Privacy Policy | Velox",
  description: "Velox's privacy policy.",
};

export default function PrivacyPage() {
  return <PrivacyPageClient />;
}
