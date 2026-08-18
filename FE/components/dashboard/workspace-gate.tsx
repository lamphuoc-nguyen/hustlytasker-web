import { FormAlert } from "@/components/ui/form-alert"

/**
 * Shared loading/error/empty states for views that depend on
 * `useActiveWorkspace()`. Usage:
 *
 *   if (workspaceLoading) return <WorkspaceLoading />
 *   if (workspaceError) return <WorkspaceError message={workspaceError} />
 *   if (!profile) return <NoProfile />
 *   if (!workspaceId) return <NoWorkspace profileName={profile.name} />
 *
 * Kept as individual early-return components (rather than a single wrapper)
 * so callers retain normal TypeScript control-flow narrowing on `profile`/`workspaceId`.
 */

export function WorkspaceLoading() {
  return <p className="text-sm text-muted-foreground">Loading workspace...</p>
}

export function WorkspaceError({ message }: { message: string }) {
  return <FormAlert variant="error">{message}</FormAlert>
}

export function NoProfile() {
  return (
    <p className="text-sm text-muted-foreground">
      You don&apos;t belong to any team yet.
    </p>
  )
}

export function NoWorkspace({ profileName }: { profileName: string }) {
  return (
    <p className="text-sm text-muted-foreground">
      No workspace found in {profileName} yet.
    </p>
  )
}
