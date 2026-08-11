import { redirect } from "next/navigation";

/**
 * Root page — redirects visitors to the login screen.
 * Replace this with a landing page when ready.
 */
export default function Home() {
  redirect("/login");
}
