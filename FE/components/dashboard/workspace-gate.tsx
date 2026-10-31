import { PageError } from "@/components/errors/page-error"

/**
 * Shared loading/error/empty states for views that depend on
 * `useActiveWorkspace()`. Usage:
 *
 *   if (workspaceLoading) return <WorkspaceLoading />
 *   if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reload} />
 *   if (!profile) return <NoProfile />
 *   if (!workspaceId) return <NoWorkspace profileName={profile.name} />
 *
 * Kept as individual early-return components (rather than a single wrapper)
 * so callers retain normal TypeScript control-flow narrowing on `profile`/`workspaceId`.
 */

export function WorkspaceLoading() {
  return <p className="text-sm text-muted-foreground">Loading…</p>
}

export function WorkspaceError({
  message,
  onRetry,
}: {
  message: string
  onRetry?: () => void
}) {
  return <PageError title="Couldn't load your agency" message={message} onRetry={onRetry} />
}

export function NoProfile() {
  return (
    <p className="text-sm text-muted-foreground">
      You don&apos;t belong to any agency yet. Use &quot;Create agency&quot; in the top bar to
      get started.
    </p>
  )
}

export function NoWorkspace({ profileName }: { profileName: string }) {
  return (
    <p className="text-sm text-muted-foreground">
      You don&apos;t have a folder in {profileName} yet. A folder appears here when a task in it is assigned to you.
    </p>
  )
}
