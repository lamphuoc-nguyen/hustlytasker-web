import { redirect } from "next/navigation"

/** There's no settings overview — workspace settings is the settings home. */
export default function SettingsPage() {
  redirect("/dashboard/settings/workspace")
}
