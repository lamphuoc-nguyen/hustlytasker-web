import type { Metadata } from "next";
import TermsPageClient from "@/components/legal/terms-page-client";

export const metadata: Metadata = {
  title: "Terms of Service | HustlyTasker",
  description: "HustlyTasker's terms of service.",
};

export default function TermsPage() {
  return <TermsPageClient />;
}
