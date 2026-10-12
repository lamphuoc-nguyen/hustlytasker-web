import WorkspaceSettingsView, { type WorkspaceSettingsTab } from "@/components/dashboard/workspace-settings-view"

const TABS: WorkspaceSettingsTab[] = ["general", "team", "portal", "media", "notifications", "trash"]
/** Older links: the Drive/Dropbox consent callback still returns `?tab=integrations`. */
const TAB_ALIASES: Record<string, WorkspaceSettingsTab> = { access: "team", integrations: "media" }

/**
 * `?tab=` opens a tab directly. `?integration=&status=` is set by /auth/oauth2/callback after a Google Drive or
 * Dropbox consent screen, so the page can say how connecting went.
 */
export default async function WorkspaceSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const { tab, integration, status } = await searchParams
  const requested = typeof tab === "string" ? (TAB_ALIASES[tab] ?? tab) : undefined
  const initialTab =
    requested && (TABS as string[]).includes(requested) ? (requested as WorkspaceSettingsTab) : undefined
  const integrationResult =
    typeof integration === "string"
      ? { provider: integration, status: typeof status === "string" ? status : "error" }
      : null
  return <WorkspaceSettingsView initialTab={initialTab} integrationResult={integrationResult} />
}
