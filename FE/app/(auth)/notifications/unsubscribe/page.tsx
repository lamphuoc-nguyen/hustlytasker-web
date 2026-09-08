import type { Metadata } from "next";
import UnsubscribeClient from "@/components/auth/unsubscribe-client";

export const metadata: Metadata = {
  title: "Unsubscribe | HustlyTasker",
  description: "Turn off notification emails from HustlyTasker.",
};

export default function UnsubscribePage() {
  return <UnsubscribeClient />;
}
