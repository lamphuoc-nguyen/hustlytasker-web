import { Suspense } from "react";
import type { Metadata } from "next";
import UnsubscribeClient from "@/components/auth/unsubscribe-client";

export const metadata: Metadata = {
  title: "Unsubscribe",
  description: "Turn off notification emails from HustlyTasker.",
};

export default function UnsubscribePage() {
  // UnsubscribeClient reads the URL with useSearchParams(), which needs a boundary here.
  return (
    <Suspense>
      <UnsubscribeClient />
    </Suspense>
  );
}
