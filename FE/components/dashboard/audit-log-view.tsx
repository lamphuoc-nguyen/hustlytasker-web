"use client"

import { useEffect, useMemo, useState } from "react"
import { ChevronLeft, ChevronRight, ScrollText, X } from "lucide-react"

import { canManageWorkspace } from "@/lib/access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import {
  ApiError,
  getTeamAuditActionTypes,
  getTeamAuditActors,
  getTeamAuditLogs,
  getWorkspaceAuditActionTypes,
  getWorkspaceAuditActors,
  getWorkspaceAuditLogs,
} from "@/lib/api"
import type { AuditLogActorResponse, AuditLogResponse, PageResponse, WorkspaceResponse } from "@/lib/api"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { SegmentedToggle } from "@/components/ui/segmented-toggle"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { NoProfile, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import { DateField } from "@/components/ui/date-field"
import { describeSettingChange } from "@/components/dashboard/settings/automation-settings"

/** What the log covers — the tip on its title. */
export function auditScopeText(scope: "team" | "workspace"): string {
  return scope === "team"
    ? "Changes across this agency and every folder in it, newest first. Personal account changes, like a password change, aren't part of an agency, so they don't appear here."
    : "Changes in this folder, newest first. Agency-wide changes — billing profiles, bonus settings, client share links — only appear in the agency's log."
}

const PAGE_SIZE = 25
/** Select needs a real value for "no filter". */
const ALL = "__all__"

/** The backend stores free-form `module.event` strings with no label of its own. */
const ACTION_LABELS: Record<string, string> = {
  "agency.invite_declined": "Declined an agency invitation",
  "agency.invite_resent": "Sent an agency invitation again",
  "agency.invite_revoked": "Revoked an agency invitation",
  "agency.invited": "Invited someone to the agency",
  "agency.joined": "Joined the agency",
  // History only: error logs were removed in round A2, so nothing writes this action any more, but older entries keep it.
  "analytics.error_log_removed": "Removed an error log entry",
  "billing.cancel_requested": "Cancelled the subscription",
  "billing.checkout_started": "Started checkout",
  "billing.code_redeemed": "Redeemed a code",
  "billing.override_cleared": "Support removed a plan override",
  "billing.override_granted": "Support changed the plan",
  "billing.plan_downgrade_scheduled": "Scheduled a plan downgrade",
  "billing.plan_upgraded": "Upgraded the plan",
  "billing.pool_member_added": "Added an agency to the shared plan",
  "billing.pool_member_removed": "Removed an agency from the shared plan",
  "billing.trial_started": "Started a trial",
  "crm.client_contact_archived": "Archived a client contact",
  "crm.client_contact_created": "Added a client contact",
  "crm.client_contact_updated": "Edited a client contact",
  "crm.client_invite_created": "Invited a client contact",
  "crm.client_invite_revoked": "Revoked a client invite",
  "crm.client_moved": "Moved a client",
  "crm.client_permanently_deleted": "Permanently deleted a client",
  "crm.client_renamed": "Renamed a client",
  "crm.client_requests_disabled": "Turned off client requests",
  "crm.client_requests_enabled": "Turned on client requests",
  "crm.client_restored": "Restored a client",
  "crm.client_soft_deleted": "Deleted a client",
  "crm.clients_reordered": "Reordered clients",
  "crm.clients_swapped": "Swapped two clients",
  "crm.share_link_created": "Created a client share link",
  "crm.share_link_passphrase_cleared": "Removed a share link passphrase",
  "crm.share_link_passphrase_set": "Set a share link passphrase",
  "crm.share_link_revoked": "Revoked a client share link",
  "finance.billing_profile_created": "Added a billing profile",
  "finance.billing_profile_deleted": "Deleted a billing profile",
  "finance.billing_profile_updated": "Updated a billing profile",
  "finance.payment_deleted": "Deleted a client payment",
  "finance.payment_recorded": "Recorded a client payment",
  // QA S6 (BUG-S6-008): membership and invitation steps reach the Activity log from this round on. Rows written
  // before it only ever went to the AUTH_AUDIT log file, so older actions of these kinds are not in the table.
  "member.access_changed": "Changed a member's access",
  "member.added": "Added someone to the folder",
  "member.added_by_assignment": "Added to the folder by a task assignment",
  "member.invite_declined": "Declined an invitation",
  "member.invite_resent": "Sent an invitation again",
  "member.invite_revoked": "Revoked an invitation",
  "member.invited": "Invited someone to the folder",
  "member.joined": "Joined the folder",
  "payroll.bonus_calculated": "Calculated monthly bonuses",
  "payroll.bonus_config_updated": "Changed bonus percentages",
  "payroll.bonus_reverted": "Reverted monthly bonuses",
  "payroll.locked": "Locked payroll",
  "payroll.payment_confirmed": "Recorded a salary payment",
  "payroll.payment_reverted": "Reverted a salary payment",
  "payroll.unlocked": "Unlocked payroll",
  "profile.restored": "Restored the agency",
  "profile.soft_deleted": "Deleted the agency",
  "profile.updated": "Updated agency settings",
  "task.assigned": "Assigned a task",
  "task.client_approved": "Client approved a task",
  "workspace.created": "Created a folder",
  "workspace.hard_deleted": "Folder permanently deleted",
  "workspace.restored": "Restored a folder",
  "workspace.setting_changed": "Changed a folder setting",
  "workspace.soft_deleted": "Deleted a folder",
  "workspace.updated": "Renamed a folder",
}

export function actionLabel(action: string): string {
  const known = ACTION_LABELS[action]
  if (known) return known
  // Something newer than this map: "module.some_event" → "Some event".
  const event = (action.split(".").pop() ?? action).replace(/_/g, " ")
  return event.charAt(0).toUpperCase() + event.slice(1)
}

const TARGET_LABELS: Record<string, string> = {
  BillingProfile: "Billing profile",
  BonusConfig: "Bonus settings",
  Client: "Client",
  ClientContact: "Client contact",
  ClientInvite: "Client invite",
  ClientShareLink: "Share link",
  ErrorLog: "Error log", // history only, like "analytics.error_log_removed" above
  MemberAccess: "Member access",
  Payment: "Payment",
  Payroll: "Payroll",
  PayrollLock: "Payroll",
  PlanSubscription: "Subscription",
  Profile: "Agency",
  ProfileInvitation: "Agency invitation",
  Task: "Task",
  Workspace: "Folder",
  WorkspaceInvitation: "Folder invitation",
  WorkspaceMember: "Member",
  WorkspaceSettings: "Folder settings",
}

export function targetLabel(targetType: string): string {
  return TARGET_LABELS[targetType] ?? targetType
}

const AUDIT_ERROR_MESSAGES: Record<number, string> = {
  1102: "Only the agency's Owners and Admins can see the agency's activity log.",
  1103: "Only this folder's Owners and Supervisors can see its activity log.",
  1227: "This agency is in the trash.",
  1271: "Your plan has lapsed. Renew it in Plans & Billing to see the activity log.",
}

function auditErrorMessage(err: unknown): string {
  if (!(err instanceof ApiError)) return "Couldn't load the activity log."
  return (err.code !== undefined && AUDIT_ERROR_MESSAGES[err.code]) || err.message
}

const timestampFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
})

function actorName(actor: AuditLogActorResponse | null): string {
  return actor ? actor.nickname || actor.username : "System"
}

/** What a row changed, in words, for actions that record it (today: one row per changed workspace setting). */
function entryDetail(entry: AuditLogResponse): { setting: string; from: string; to: string } | null {
  if (entry.action !== "workspace.setting_changed") return null
  return describeSettingChange(entry.beforeData, entry.afterData)
}

/** Support staff acting as the user leave their id in `afterData`. */
function viaSupport(entry: AuditLogResponse): boolean {
  if (!entry.afterData) return false
  try {
    return Boolean((JSON.parse(entry.afterData) as { impersonatorId?: unknown }).impersonatorId)
  } catch {
    return false
  }
}

interface AuditFilters {
  action: string
  actorUserId: string
  /** `YYYY-MM-DD` from a date input. */
  fromDate: string
  toDate: string
}

const NO_FILTERS: AuditFilters = { action: "", actorUserId: "", fromDate: "", toDate: "" }

const triggerClass = "h-9 w-52 justify-between rounded-lg border-border px-3 text-sm font-normal text-foreground"

type ScopeKind = "team" | "workspace"

export default function AuditLogView() {
  const { profile, workspaces, workspaceId, workspaceRole, loading, error, reload } = useActiveWorkspace()
  const [scopeChoice, setScopeChoice] = useState<ScopeKind>("team")

  if (loading) return <WorkspaceLoading />
  if (error) return <WorkspaceError message={error} onRetry={reload} />
  if (!profile) return <NoProfile />

  const isTeamAdmin = profile.role === "OWNER" || profile.role === "ADMIN"
  const isWorkspaceAdmin = Boolean(workspaceId) && canManageWorkspace(workspaceRole)
  // Team admins see the whole team and can narrow to the current workspace; workspace admins only have that workspace.
  const scope: ScopeKind =
    workspaceId && (isTeamAdmin ? scopeChoice === "workspace" : isWorkspaceAdmin) ? "workspace" : "team"
  const workspace = workspaces.find((w) => w.id === workspaceId) ?? null
  const scopeId = scope === "workspace" && workspaceId ? workspaceId : profile.id

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">
            {scope === "workspace" && workspace ? `${profile.name} · ${workspace.name}` : profile.name}
          </p>
          <div className="flex items-center gap-1.5">
            <h1 className="font-heading text-2xl font-semibold text-foreground">Activity log</h1>
            <HelpTip topic="Activity log" content={auditScopeText(scope)} />
          </div>
        </div>
        {isTeamAdmin && isWorkspaceAdmin && workspace && (
          <SegmentedToggle
            value={scope}
            onChange={setScopeChoice}
            options={[
              { value: "team", label: "Whole agency" },
              { value: "workspace", label: "This folder" },
            ]}
          />
        )}
      </div>

      <AuditLog key={`${scope}:${scopeId}`} scope={scope} scopeId={scopeId} workspaces={workspaces} />
    </div>
  )
}

function AuditLog({
  scope,
  scopeId,
  workspaces,
}: {
  scope: ScopeKind
  /** Profile id for the team log, workspace id for a workspace log. */
  scopeId: string
  workspaces: WorkspaceResponse[]
}) {
  const workspaceNames = useMemo(() => new Map(workspaces.map((w) => [w.id, w.name])), [workspaces])
  const [filters, setFilters] = useState<AuditFilters>(NO_FILTERS)
  const [page, setPage] = useState(0)
  const [reloadKey, setReloadKey] = useState(0)
  // Each result remembers which query produced it, so a slow response never lands on newer filters.
  const [result, setResult] = useState<{ key: string; data: PageResponse<AuditLogResponse> } | null>(null)
  const [loadError, setLoadError] = useState<{ key: string; message: string } | null>(null)
  const [actionTypes, setActionTypes] = useState<string[]>([])
  const [actors, setActors] = useState<AuditLogActorResponse[]>([])

  useEffect(() => {
    let cancelled = false
    const requests =
      scope === "team"
        ? Promise.all([getTeamAuditActionTypes(scopeId), getTeamAuditActors(scopeId)])
        : Promise.all([getWorkspaceAuditActionTypes(scopeId), getWorkspaceAuditActors(scopeId)])
    requests
      .then(([types, people]) => {
        if (cancelled) return
        setActionTypes(types.data)
        setActors(people.data)
      })
      .catch(() => {
        // The filters just stay empty — the log request below reports access problems.
      })
    return () => {
      cancelled = true
    }
  }, [scope, scopeId])

  useEffect(() => {
    let cancelled = false
    const key = JSON.stringify({ filters, page, reloadKey })
    const query = {
      action: filters.action || undefined,
      actorUserId: filters.actorUserId || undefined,
      // Both ends are inclusive, so the end date runs to the last second of that day.
      from: filters.fromDate ? `${filters.fromDate}T00:00:00` : undefined,
      to: filters.toDate ? `${filters.toDate}T23:59:59` : undefined,
      page,
      size: PAGE_SIZE,
    }
    const request = scope === "team" ? getTeamAuditLogs(scopeId, query) : getWorkspaceAuditLogs(scopeId, query)
    request
      .then(({ data }) => {
        if (cancelled) return
        setResult({ key, data })
        setLoadError(null)
      })
      .catch((err) => {
        if (!cancelled) setLoadError({ key, message: auditErrorMessage(err) })
      })
    return () => {
      cancelled = true
    }
  }, [scope, scopeId, filters, page, reloadKey])

  const currentKey = JSON.stringify({ filters, page, reloadKey })
  const current = result?.key === currentKey ? result.data : null
  const currentError = loadError?.key === currentKey ? loadError.message : null
  // Keep the previous page on screen (dimmed) while the next one loads.
  const shown = current ?? result?.data ?? null
  const stale = !current && !currentError

  const hasFilters = filters.action !== "" || filters.actorUserId !== "" || filters.fromDate !== "" || filters.toDate !== ""
  const badRange = filters.fromDate !== "" && filters.toDate !== "" && filters.fromDate > filters.toDate

  function updateFilters(patch: Partial<AuditFilters>) {
    setFilters((prev) => ({ ...prev, ...patch }))
    setPage(0)
  }

  const actionItems = [
    { value: ALL, label: "All actions" },
    ...actionTypes.map((action) => ({ value: action, label: actionLabel(action) })),
  ]
  const actorItems = [
    { value: ALL, label: "Everyone" },
    ...actors.map((actor) => ({ value: actor.id, label: actorName(actor) })),
  ]

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-wrap items-end gap-3 border-b border-border px-5 py-3">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-muted-foreground">Action</span>
          <Select
            items={actionItems}
            value={filters.action || ALL}
            onValueChange={(v) => updateFilters({ action: !v || v === ALL ? "" : v })}
          >
            <SelectTrigger className={triggerClass}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {actionItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-muted-foreground">Person</span>
          <Select
            items={actorItems}
            value={filters.actorUserId || ALL}
            onValueChange={(v) => updateFilters({ actorUserId: !v || v === ALL ? "" : v })}
          >
            <SelectTrigger className={triggerClass}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {actorItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-muted-foreground">From</span>
          <DateField
            className="w-40"
            clearable
            value={filters.fromDate}
            max={filters.toDate || undefined}
            onChange={(fromDate) => updateFilters({ fromDate })}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-muted-foreground">To</span>
          <DateField
            className="w-40"
            clearable
            value={filters.toDate}
            min={filters.fromDate || undefined}
            onChange={(toDate) => updateFilters({ toDate })}
          />
        </label>
        {hasFilters && (
          <Button variant="ghost" size="sm" className="h-9 gap-1.5" onClick={() => updateFilters(NO_FILTERS)}>
            <X className="size-3.5" />
            Clear
          </Button>
        )}
        {badRange && <p className="w-full text-xs text-destructive">The start date is after the end date.</p>}
      </div>

      {currentError && (
        <div className="border-b border-border px-5 py-3">
          <FormAlert variant="error">
            {currentError}{" "}
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="font-medium underline underline-offset-2"
            >
              Try again
            </button>
          </FormAlert>
        </div>
      )}

      {!shown ? (
        !currentError && (
          <div className="flex items-center justify-center gap-2 px-5 py-10 text-sm text-muted-foreground">
            <Spinner className="size-4" />
            Loading…
          </div>
        )
      ) : shown.content.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
          <ScrollText className="size-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            {hasFilters
              ? "No entries match these filters."
              : scope === "team"
                ? "Nothing has been logged for this agency yet."
                : "Nothing has been logged for this folder yet."}
          </p>
        </div>
      ) : (
        <ul className={`divide-y divide-border transition-opacity ${stale ? "opacity-60" : ""}`}>
          {shown.content.map((entry) => {
            const workspaceName =
              scope === "team" && entry.workspaceId ? workspaceNames.get(entry.workspaceId) : undefined
            const detail = entryDetail(entry)
            return (
              <li key={entry.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-foreground">
                    <span className="font-medium">{actorName(entry.actor)}</span>
                    <span className="text-muted-foreground"> · </span>
                    {actionLabel(entry.action)}
                  </p>
                  {detail && (
                    <p className="mt-0.5 text-xs text-foreground">
                      <span className="font-medium">{detail.setting}</span>
                      <span className="text-muted-foreground">: </span>
                      {detail.from} <span aria-hidden="true">→</span>
                      <span className="sr-only">to</span> {detail.to}
                    </p>
                  )}
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <Badge variant="outline">{targetLabel(entry.targetType)}</Badge>
                    {workspaceName && <span>in {workspaceName}</span>}
                    {viaSupport(entry) && <Badge variant="secondary">via support access</Badge>}
                  </div>
                </div>
                <time dateTime={entry.createdAt} className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {timestampFormatter.format(new Date(entry.createdAt))}
                </time>
              </li>
            )
          })}
        </ul>
      )}

      {shown && shown.totalElements > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-xs text-muted-foreground">
          <span>
            {shown.totalElements} {shown.totalElements === 1 ? "entry" : "entries"}
            {shown.totalPages > 1 && ` · page ${shown.number + 1} of ${shown.totalPages}`}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              className="gap-1"
              disabled={shown.first || stale}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              <ChevronLeft className="size-3.5" />
              Newer
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="gap-1"
              disabled={shown.last || stale}
              onClick={() => setPage((p) => p + 1)}
            >
              Older
              <ChevronRight className="size-3.5" />
            </Button>
          </div>
        </div>
      )}
    </Card>
  )
}
