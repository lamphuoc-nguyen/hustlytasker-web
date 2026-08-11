import type { Metadata } from "next";
import NotFoundView from "@/components/errors/not-found-view";

export const metadata: Metadata = {
  title: "Page not found | HustlyTasker",
  description: "The page you're looking for doesn't exist, was moved, or the link is broken.",
};

export default function NotFound() {
  return <NotFoundView />;
}
