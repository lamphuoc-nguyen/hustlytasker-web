import type { Metadata } from "next";
import TermsPageClient from "@/components/legal/terms-page-client";

export const metadata: Metadata = {
  title: "Terms of Service | HustlyTasker",
  description: "Điều khoản dịch vụ của HustlyTasker.",
};

export default function TermsPage() {
  return <TermsPageClient />;
}
