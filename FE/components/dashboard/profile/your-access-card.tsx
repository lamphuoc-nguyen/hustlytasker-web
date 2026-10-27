"use client"

import { useId } from "react"
import { RotateCcw } from "lucide-react"

import type { AccessView } from "@/lib/access"
import type { AccessMode, AccessPermission, AccessPermissionView, MyAccessResponse } from "@/lib/api"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useClientTree, type ClientNode } from "@/lib/hooks/use-client-tree"
import { cn } from "@/lib/utils"
import { RoleTag } from "@/components/dashboard/role-tag"
import { ACCESS_KEY_LABELS, BOARD_ROLE_WORDS } from "@/components/dashboard/top-bar-role"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { HelpTip } from "@/components/ui/help-tip"
import { Skeleton } from "@/components/ui/skeleton"

/**
 * WP3.E · "What may I do?" (AUDIT 2.9, S11/S13). Everything here is read from the caller's resolved access on the open
 * folder (`GET …/me/access`, owner decision D1): each key's mode and source, the managed projects and any delegation. No
 * role decides anything here; role words are display text for the role the API sent (OWNER → Owner, ADMIN → Supervisor,
 * MEMBER → Editor).
 *
 * The scope words follow the server's rules (`API:tenant/access/service/impl/AccessResolver.java`): a view with nothing
 * set for the person is its role default (rule 5) — a Supervisor's managed projects, or their own tasks when none are set
 * ("a missing scope never means all projects"); an Editor's own tasks.
 */

/** The three views a scope applies to, as their access keys. */
const VIEW_KEYS: Record<AccessView, AccessPermission> = {
  WORKLOAD: "VIEW_WORKLOAD",
  CALENDAR: "VIEW_CALENDAR",
  ANALYTICS: "VIEW_ANALYTICS",
}

/** A Supervisor's view on its role default with no managed project: own tasks only, and why (rule 5). */
function ownForLackOfManagedProjects(access: MyAccessResponse, view: AccessPermissionView): boolean {
  return (
    view.mode === "OWN" &&
    view.source === "ROLE_DEFAULT" &&
    view.clientIds.length === 0 &&
    access.role === "ADMIN" &&
    (access.managedProjectIds ?? []).length === 0
  )
}

/**
 * The one visible scope line of Workload, Calendar and Analytics: "Showing only your managed projects", "Showing only
 * your own tasks: no managed projects set"… Null when the access isn't known, or the view is off (its gate says so).
 *
 * Each line states a bound ("only …"), never a completeness: a project page or a filter narrows the view further, and the
 * line stays true there too.
 */
export function viewScopeText(access: MyAccessResponse | null | undefined, view: AccessView): string | null {
  const scope = access?.permissions?.[VIEW_KEYS[view]]
  if (!access || !scope) return null
  switch (scope.mode) {
    case "WORKSPACE":
      return "Your access covers the whole folder"
    case "PROJECTS":
      return scope.source === "ROLE_DEFAULT" ? "Showing only your managed projects" : "Showing only your selected projects"
    case "OWN":
      if (scope.clientIds.length > 0) return "Showing only your own tasks in the selected projects"
      return ownForLackOfManagedProjects(access, scope)
        ? "Showing only your own tasks: no managed projects set"
        : "Showing only your own tasks"
    default:
      return null
  }
}

/** The scope line itself, under a view's title. Renders nothing while the access isn't known. */
export function ViewScopeLine({
  access,
  view,
  className,
}: {
  access: MyAccessResponse | null | undefined
  view: AccessView
  className?: string
}) {
  const text = viewScopeText(access, view)
  if (!text) return null
  return (
    <p data-slot="view-scope" className={cn("type-meta text-muted-foreground", className)}>
      {text}
    </p>
  )
}

/** One key's mode in the card's words. */
export function accessValueWords(access: MyAccessResponse, view: AccessPermissionView): string {
  switch (view.mode) {
    case "OFF":
      return "Off"
    case "OWN":
      if (view.clientIds.length > 0) return "Own tasks in the selected projects"
      return ownForLackOfManagedProjects(access, view) ? "Own tasks · no managed projects set" : "Own tasks"
    case "PROJECTS":
      return view.source === "ROLE_DEFAULT" ? "Managed projects" : "Selected projects"
    case "WORKSPACE":
      return "Whole folder"
    default:
      return "Off"
  }
}

/**
 * QA S6 (BUG-S6-010, and S5's BUG-S5-030 before it) — one scope, one name. The picker that sets this scope calls it
 * "Selected projects" (`member-permissions-panel`), while this card called the very same thing "Listed projects", so
 * a person checking that their access matched what the Owner chose was comparing two different words. "Managed
 * projects" stays: that one is a different thing — a Supervisor's own project list, not a granted scope.
 */
const MODE_WORDS: Record<AccessMode, string> = {
  OFF: "Off",
  OWN: "Own tasks",
  PROJECTS: "Selected projects",
  WORKSPACE: "Whole folder",
}

/**
 * The projects of a list by name: only the top of each branch (the server expands a project to its sub-projects), a
 * sub-project as "Project / Sub project", at most three, then "+N more". Projects the caller's tree doesn't hold are
 * counted, never named. Null for an empty list.
 */
export function projectNamesLine(ids: readonly number[], byId: ReadonlyMap<number, ClientNode>): string | null {
  if (ids.length === 0) return null
  const listed = new Set(ids)
  const names: string[] = []
  let unnamed = 0
  for (const id of listed) {
    const node = byId.get(id)
    if (!node) {
      unnamed++
      continue
    }
    if (node.parentId != null && listed.has(node.parentId)) continue
    const parent = node.parentId != null ? byId.get(node.parentId) : undefined
    names.push(parent ? `${parent.name} / ${node.name}` : node.name)
  }
  if (names.length === 0) return `${unnamed} ${unnamed === 1 ? "project" : "projects"}`
  const shown = names.slice(0, 3)
  const more = names.length - shown.length + unnamed
  return `${shown.join(", ")}${more > 0 ? ` +${more} more` : ""}`
}

function AccessRow({ label, value, detail, off = false }: { label: string; value: string; detail?: string | null; off?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5">
      <dt className="type-body text-foreground">{label}</dt>
      <dd className="flex min-w-0 flex-col items-end text-right">
        <span className={cn("type-body", off ? "text-muted-foreground" : "font-medium text-foreground")}>{value}</span>
        {detail ? <span className="type-meta break-words text-muted-foreground">{detail}</span> : null}
      </dd>
    </div>
  )
}

function KeyRow({
  access,
  permission,
  byId,
}: {
  access: MyAccessResponse
  permission: AccessPermission
  byId: ReadonlyMap<number, ClientNode>
}) {
  const view = access.permissions?.[permission]
  if (!view) return null
  const listsProjects = view.mode === "PROJECTS" || view.mode === "OWN"
  return (
    <AccessRow
      label={ACCESS_KEY_LABELS[permission]}
      value={accessValueWords(access, view)}
      detail={listsProjects ? projectNamesLine(view.clientIds, byId) : null}
      off={view.mode === "OFF"}
    />
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className="flex flex-col">
      <h4 id={headingId} className="type-meta text-muted-foreground">
        {title}
      </h4>
      <dl className="flex flex-col divide-y divide-border">{children}</dl>
    </section>
  )
}

/** The card's (?): what the keys mean, where the rules come from, who sets them. Paragraphs. */
export function yourAccessHelp(access: MyAccessResponse | null, folderName: string | null): string[] {
  const folder = folderName ?? "this folder"
  const defaults =
    access?.role === "OWNER"
      ? "As the folder's Owner, every key here covers the whole folder."
      : access?.role === "ADMIN"
        ? "Where nothing is set for you, a Supervisor's views cover their managed projects, or only their own tasks when none are set. Money and edits are then off."
        : access?.role === "MEMBER"
          ? "Where nothing is set for you, an Editor's views cover their own tasks. Money and edits are then off."
          : null
  return [
    `What you can see and change in ${folder}, the folder you have open. Switch folders to see another one's.`,
    "Workload, Calendar and Analytics show only the tasks in your scope. Money covers client prices, revenue and other people's pay on tasks; your own pay always shows to you. Edits are a project's Brief, Links and Client contacts.",
    ...(defaults ? [defaults] : []),
    "Set in Folder settings by the folder's Owner, or by a Supervisor they let grant access.",
  ]
}

/**
 * "Your access" on the Profile page: the caller's role in the open folder, and for each access key what it reaches —
 * Workload, Calendar and Analytics, Money, the three project edits — plus a Supervisor's managed projects and what they
 * may grant. Read only; changing it happens in Folder settings.
 */
export default function YourAccessCard() {
  const { workspaceId, workspaces, access, accessLoading, refreshAccess } = useActiveWorkspace()
  const { byId } = useClientTree()
  if (!workspaceId) return null

  const folderName = workspaces?.find((w) => w.id === workspaceId)?.name ?? null
  const role = access ? BOARD_ROLE_WORDS[access.role] : undefined

  let body: React.ReactNode
  if (!access && accessLoading) {
    body = (
      <div className="flex flex-col gap-2" aria-busy="true">
        <span className="sr-only">Loading your access</span>
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-4 w-56" />
        <Skeleton className="h-4 w-40" />
      </div>
    )
  } else if (!access) {
    body = (
      <div className="flex flex-col items-start gap-2" role="alert">
        <p className="type-body text-destructive">Couldn&apos;t load your access.</p>
        <Button variant="outline" size="sm" className="gap-1.5" onClick={refreshAccess}>
          <RotateCcw className="size-3.5" aria-hidden="true" />
          Retry
        </Button>
      </div>
    )
  } else {
    const delegation = access.delegation
    const supervisorRows = access.role === "ADMIN" || delegation
    body = (
      <div className="flex flex-col gap-4">
        <Group title="Views">
          {(["VIEW_WORKLOAD", "VIEW_CALENDAR", "VIEW_ANALYTICS"] as const).map((key) => (
            <KeyRow key={key} access={access} permission={key} byId={byId} />
          ))}
        </Group>
        <Group title="Money and edits">
          {(["VIEW_MONEY", "EDIT_BRIEF", "EDIT_LINKS", "EDIT_CONTACTS"] as const).map((key) => (
            <KeyRow key={key} access={access} permission={key} byId={byId} />
          ))}
        </Group>
        {supervisorRows ? (
          <Group title="Managing">
            {access.role === "ADMIN" && (
              <AccessRow
                label="Managed projects"
                value={(access.managedProjectIds ?? []).length > 0 ? `${access.managedProjectIds.length} set` : "None set"}
                detail={projectNamesLine(access.managedProjectIds ?? [], byId)}
                off={(access.managedProjectIds ?? []).length === 0}
              />
            )}
            {delegation && (
              <AccessRow
                label="May grant Editors"
                value={delegation.allowedPermissions.map((key) => ACCESS_KEY_LABELS[key]).join(", ") || "Nothing"}
                detail={[
                  `Up to ${MODE_WORDS[delegation.maxMode] ?? delegation.maxMode}`,
                  delegation.maxMode === "PROJECTS" ? projectNamesLine(delegation.clientIds, byId) : null,
                  delegation.allEditors
                    ? "All Editors"
                    : `${delegation.editorUserIds.length} ${delegation.editorUserIds.length === 1 ? "Editor" : "Editors"}`,
                ]
                  .filter((part): part is string => !!part)
                  .join(" · ")}
              />
            )}
          </Group>
        ) : null}
      </div>
    )
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-1.5">
          <CardTitle>Your access</CardTitle>
          <HelpTip topic="Your access" content={yourAccessHelp(access, folderName)} />
        </div>
        {role ? (
          <div className="flex min-w-0">
            <RoleTag role={role} scope={folderName} />
          </div>
        ) : folderName ? (
          <p className="type-meta text-muted-foreground">{folderName}</p>
        ) : null}
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  )
}
