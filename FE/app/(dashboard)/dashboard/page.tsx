import { redirect } from "next/navigation"

/**
 * The old home (task board + widgets column) is gone: like Timeliner, signing in lands on Global View. Kept as a
 * route so every existing "/dashboard" link — sign-in, the brand logo, OAuth callback, invitations — still arrives.
 */
export default function DashboardPage() {
  redirect("/dashboard/tasks")
}
