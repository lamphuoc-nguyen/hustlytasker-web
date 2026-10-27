"use client"

import { useEffect, useState } from "react"
import { getMembersAccess, resetMemberAccess, revokeDelegation, setDelegation, setManagedProjects, setMemberAccess } from "@/lib/api/access"
import type { AccessMode, AccessPermission, MemberAccessResponse, MemberPermissionView, MyAccessResponse, SetDelegationRequest } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { Button } from "@/components/ui/button"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"

const LABELS: Record<AccessPermission, string> = {
  VIEW_WORKLOAD: "Workload", VIEW_CALENDAR: "Calendar", VIEW_ANALYTICS: "Analytics", VIEW_MONEY: "Money",
  EDIT_BRIEF: "Edit Brief", EDIT_LINKS: "Edit Links", EDIT_CONTACTS: "Edit Client contacts",
}
const MODES: Record<AccessMode, string> = { OFF: "Off", OWN: "Own tasks", PROJECTS: "Selected projects", WORKSPACE: "Whole folder" }
const selectClass = "h-9 rounded-md border border-input bg-background px-2 text-sm"
type Option = { id: number; name: string; parentId?: number | null }
type Save = (action: () => Promise<{ data: MemberAccessResponse }>) => Promise<void>

function ProjectChoices({ options, value, onChange, disabled }: { options: Option[]; value: number[]; onChange: (ids: number[]) => void; disabled: boolean }) {
  return <fieldset disabled={disabled} className="max-h-44 overflow-auto rounded-md border p-3">
    <legend className="px-1 text-xs">Projects (including their subprojects)</legend>
    {options.length === 0 && <p className="text-xs text-muted-foreground">No projects available.</p>}
    {options.map((p) => <label key={p.id} className="flex items-center gap-2 py-1 text-sm">
      <input type="checkbox" checked={value.includes(p.id)} onChange={(e) => onChange(e.target.checked ? [...value, p.id] : value.filter((id) => id !== p.id))} />{p.name}
    </label>)}
  </fieldset>
}

/**
 * QA S6 (BUG-S6-011, follow-up) — why "Own tasks" is out of reach, and what the Supervisor can actually do instead.
 *
 * <p>Two different things close that option, and the first draft of this sentence named only one of them: it always
 * blamed the caller's own projects, and always advised picking projects. Verified on the UI, with a delegation capped
 * at OWN, "Selected projects" is closed too (`canProjects` needs `ceiling !== "OWN"`), so that advice led nowhere.
 *
 * <p>`callerUnbounded` tells the two apart: when the caller's own reach is bounded, their projects are the limit; when
 * it isn't, the only thing left that can close the option is the ceiling the Owner set on the delegation.
 */
export function ownBlockedReason(callerUnbounded: boolean, canProjects: boolean): string {
  const why = callerUnbounded
    ? "“Own tasks” is more than the Owner lets you hand out."
    : "You can’t grant “Own tasks” here: it reaches every task of theirs, including projects outside your own."
  return `${why} ${canProjects ? "Pick the projects instead, or ask the Owner." : "Only the Owner can give them that."}`
}

function PermissionRow({ member, permission, current, owner, caller, projects, busy, save, workspaceId }: {
  member: MemberAccessResponse; permission: AccessPermission; current: MemberPermissionView; owner: boolean;
  caller: MyAccessResponse; projects: Option[]; busy: boolean; save: Save; workspaceId: string;
}) {
  const stored = owner ? current.ownerRow : current.delegatedRow
  const [mode, setMode] = useState<AccessMode | "DEFAULT">(stored?.mode ?? "DEFAULT")
  const [ids, setIds] = useState(stored?.clientIds ?? [])
  const ownAllowed = permission.startsWith("VIEW_") && permission !== "VIEW_MONEY"
  const ceiling = caller.delegation?.maxMode
  const callerScope = caller.permissions[permission]
  const canWorkspace = owner || (ceiling === "WORKSPACE" && callerScope.mode === "WORKSPACE")
  const canProjects = owner || (ceiling !== "OWN" && ["PROJECTS", "WORKSPACE"].includes(callerScope.mode))
  /**
   * QA S6 (BUG-S6-011) — "Own tasks" is an UNBOUNDED scope: every task assigned to that person, in any project. A
   * Supervisor whose own reach is a list of projects cannot hand that out, because the editor's own tasks outside
   * those projects would come with it; the server refuses with 1613 ("beyond the supervisor's own scope"). The menu
   * offered it anyway and the refusal only arrived on Save, which read as the server contradicting the UI.
   *
   * <p>Giving a Supervisor Managed projects is itself what bounds them: with no Owner row for this key their role
   * default becomes PROJECTS(managed) (`AccessResolver.roleDefault`), so managing projects and handing out
   * "Own tasks" are mutually exclusive by design — not a bug, and not something to widen.
   */
  const callerUnbounded =
    callerScope.mode === "WORKSPACE" || (callerScope.mode === "OWN" && callerScope.clientIds.length === 0)
  const canOwn = ownAllowed && (owner || ((ceiling === "OWN" || ceiling === "WORKSPACE") && callerUnbounded))
  const available = owner ? projects : projects.filter((p) =>
    (ceiling === "WORKSPACE" || caller.delegation?.clientIds.includes(p.id) || (p.parentId != null && caller.delegation?.clientIds.includes(p.parentId))) &&
    (callerScope.mode === "WORKSPACE" || callerScope.clientIds.includes(p.id)))
  const unchanged = mode === (stored?.mode ?? "DEFAULT") && JSON.stringify([...ids].sort()) === JSON.stringify([...(stored?.clientIds ?? [])].sort())
  return <div className="grid gap-2 border-t py-3 sm:grid-cols-[11rem_1fr_auto]">
    <div><p className="text-sm font-medium">{LABELS[permission]}</p>
      <p className="text-xs text-muted-foreground">Effective: {MODES[current.mode]}</p>
      <p className="text-xs text-muted-foreground">{current.source === "DELEGATED" ? "Granted by Supervisor" : current.source === "ROLE_DEFAULT" ? "Role default" : current.source === "MIGRATION" ? "Preserved during migration" : "Set by Owner"}</p>
      {current.delegatedRow && <p className="text-xs text-muted-foreground">Supervisor grant: {current.delegatedRow.active ? "active" : "inactive or overridden"}</p>}
    </div>
    <div className="flex flex-col gap-2">
      <select aria-label={`${member.name ?? member.username}: ${LABELS[permission]}`} className={selectClass} value={mode} disabled={busy}
        onChange={(e) => setMode(e.target.value as AccessMode | "DEFAULT")}>
        <option value="DEFAULT">{owner ? "Use role default" : "Remove my grant"}</option>
        <option value="OFF">Off</option>
        {ownAllowed && (canOwn || mode === "OWN") && <option value="OWN" disabled={!canOwn}>Own tasks</option>}
        {(canProjects || mode === "PROJECTS") && <option value="PROJECTS" disabled={!canProjects}>Selected projects</option>}
        {(canWorkspace || mode === "WORKSPACE") && <option value="WORKSPACE" disabled={!canWorkspace}>Whole folder</option>}
      </select>
      {mode === "PROJECTS" && <ProjectChoices options={available} value={ids} onChange={setIds} disabled={busy} />}
      {!owner && ownAllowed && !canOwn && (
        <p className="text-xs text-muted-foreground">{ownBlockedReason(callerUnbounded, canProjects)}</p>
      )}
      {!owner && current.ownerRow && <p className="text-xs text-muted-foreground">The Owner&apos;s setting takes priority over your grant.</p>}
    </div>
    <Button size="sm" variant="outline" disabled={busy || unchanged || (mode === "PROJECTS" && ids.length === 0)}
      onClick={() => void save(() => mode === "DEFAULT" ? resetMemberAccess(workspaceId, member.userId, permission)
        : setMemberAccess(workspaceId, member.userId, permission, { mode, ...(mode === "PROJECTS" ? { clientIds: ids } : {}) }))}>Save</Button>
  </div>
}

function SupervisorControls({ member, members, projects, workspaceId, save, busy }: {
  member: MemberAccessResponse; members: MemberAccessResponse[]; projects: Option[]; workspaceId: string; save: Save; busy: boolean;
}) {
  const [managed, setManaged] = useState(member.managedProjectIds)
  const [delegation, setDraft] = useState<SetDelegationRequest>({
    allowedPermissions: member.delegation?.allowedPermissions ?? [], maxMode: member.delegation?.maxMode === "OFF" ? "OWN" : member.delegation?.maxMode ?? "PROJECTS",
    clientIds: member.delegation?.clientIds ?? [], allEditors: member.delegation?.allEditors ?? false,
    editorUserIds: member.delegation?.editorUserIds ?? [],
  })
  const valid = delegation.allowedPermissions.length > 0 && (delegation.maxMode !== "PROJECTS" || (delegation.clientIds?.length ?? 0) > 0)
    && (delegation.allEditors || (delegation.editorUserIds?.length ?? 0) > 0)
    && (delegation.maxMode !== "OWN" || delegation.allowedPermissions.every((key) => key.startsWith("VIEW_") && key !== "VIEW_MONEY"))
  return <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1.5"><h4 className="text-sm font-medium">Managed projects</h4>
        <HelpTip topic="Managed projects" content="Default views cover these projects. An empty list means own tasks only." /></div>
      <ProjectChoices options={projects} value={managed} onChange={setManaged} disabled={busy} />
      <Button variant="outline" size="sm" disabled={busy} onClick={() => void save(() => setManagedProjects(workspaceId, member.userId, managed))}>Save managed projects</Button>
    </div>
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1.5"><h4 className="text-sm font-medium">Allow this Supervisor to grant access</h4>
        <HelpTip topic="granting access" content="They can grant only these permissions, to these Editors, within this limit and their own current access." /></div>
      <fieldset disabled={busy} className="grid grid-cols-2 gap-2 text-sm">
        {(Object.keys(LABELS) as AccessPermission[]).map((key) => <label key={key} className="flex gap-2">
          <input type="checkbox" checked={delegation.allowedPermissions.includes(key)} onChange={(e) => setDraft({ ...delegation,
            allowedPermissions: e.target.checked ? [...delegation.allowedPermissions, key] : delegation.allowedPermissions.filter((p) => p !== key) })} />{LABELS[key]}
        </label>)}
      </fieldset>
      <select aria-label="Maximum delegated scope" className={selectClass} disabled={busy} value={delegation.maxMode}
        onChange={(e) => setDraft({ ...delegation, maxMode: e.target.value as SetDelegationRequest["maxMode"] })}>
        <option value="OWN">Own tasks (view permissions only)</option><option value="PROJECTS">Selected projects</option><option value="WORKSPACE">Whole folder</option>
      </select>
      {delegation.maxMode === "PROJECTS" && <ProjectChoices options={projects} value={delegation.clientIds ?? []} onChange={(clientIds) => setDraft({ ...delegation, clientIds })} disabled={busy} />}
      <label className="flex gap-2 text-sm"><input type="checkbox" disabled={busy} checked={delegation.allEditors}
        onChange={(e) => setDraft({ ...delegation, allEditors: e.target.checked })} />All Editors, including future members</label>
      {!delegation.allEditors && <fieldset disabled={busy} className="max-h-36 overflow-auto rounded-md border p-2">
        <legend className="text-xs">Editors</legend>
        {members.filter((m) => m.role === "MEMBER").map((m) => <label key={m.userId} className="flex gap-2 py-1 text-sm">
          <input type="checkbox" checked={delegation.editorUserIds?.includes(m.userId) ?? false} onChange={(e) => setDraft({ ...delegation,
            editorUserIds: e.target.checked ? [...(delegation.editorUserIds ?? []), m.userId] : delegation.editorUserIds?.filter((id) => id !== m.userId) })} />{m.name ?? m.username}
        </label>)}
      </fieldset>}
      <div className="flex gap-2"><Button size="sm" disabled={busy || !valid} onClick={() => void save(() => setDelegation(workspaceId, member.userId,
        { ...delegation, clientIds: delegation.maxMode === "PROJECTS" ? delegation.clientIds : [], editorUserIds: delegation.allEditors ? [] : delegation.editorUserIds }))}>Save delegation</Button>
        {member.delegation && <Button size="sm" variant="outline" disabled={busy} onClick={() => void save(() => revokeDelegation(workspaceId, member.userId))}>Revoke delegation</Button>}</div>
    </div>
  </div>
}

export default function MemberPermissionsPanel({ workspaceId }: { workspaceId: string }) {
  return <PermissionPanel key={workspaceId} workspaceId={workspaceId} />
}

function PermissionPanel({ workspaceId }: { workspaceId: string }) {
  const { access, refreshAccess } = useActiveWorkspace()
  const { byId, reload: reloadTree } = useClientTree()
  const requestKey = JSON.stringify([workspaceId, access])
  const [result, setResult] = useState<{ key: string; rows: MemberAccessResponse[] } | null>(null)
  const rows = result?.key === requestKey ? result.rows : null
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const owner = access?.role === "OWNER"
  const allowed = owner || Boolean(access?.delegation)
  useEffect(() => {
    if (!allowed) return
    let cancelled = false
    getMembersAccess(workspaceId).then(({ data }) => { if (!cancelled) { setResult({ key: requestKey, rows: data }); setError(null) } })
      .catch((err) => { if (!cancelled) { setResult(null); setError(apiErrorMessage(err, "Couldn't load member permissions.")) } })
    return () => { cancelled = true }
  }, [workspaceId, allowed, access, requestKey])
  if (!allowed || !access) return null
  const projects = [...byId.values()].map((p) => ({ id: p.id, parentId: p.parentId, name: p.parentId ? `${byId.get(p.parentId)?.name ?? ""} / ${p.name}` : p.name }))
  const save: Save = async (action) => {
    setBusy(true); setError(null)
    try {
      await action()
      const { data } = await getMembersAccess(workspaceId)
      setResult({ key: requestKey, rows: data }); refreshAccess(); reloadTree()
    } catch (err) { setError(apiErrorMessage(err, "Couldn't save permissions. Reload and try again.")) }
    finally { setBusy(false) }
  }
  return <section className="flex flex-col gap-3" aria-label="Individual permissions">
    <div className="flex items-center gap-1.5"><h2 className="font-heading text-lg font-semibold">Individual permissions</h2>
      <HelpTip topic="Individual permissions" content={[
        "Each person can have different access. Viewing data does not grant permission to edit tasks.",
        "Off is an explicit restriction. Use role default removes the Owner's override; an active Supervisor grant may still apply.",
        "Clients use their shared review links. A contact entry alone grants no access.",
      ]} />
    </div>
    {error && <FormAlert variant="error">{error}</FormAlert>}
    {!rows && !error && <p role="status">Loading…</p>}
    {rows?.map((member) => <details key={member.userId} className="rounded-xl border p-4">
      <summary className="cursor-pointer text-sm font-semibold">{member.name ?? member.username ?? "Member"} · {member.businessRole === "OWNER" ? "Owner" : member.businessRole === "SUPERVISOR" ? "Supervisor" : "Editor"}</summary>
      {member.role === "OWNER" ? <p className="mt-3 text-sm text-muted-foreground">The folder&apos;s Owner always has full access.</p> : <>
        {(Object.entries(member.permissions) as [AccessPermission, MemberPermissionView][]).filter(([key]) => owner || access.delegation?.allowedPermissions.includes(key)).map(([permission, current]) =>
          <PermissionRow key={`${permission}:${JSON.stringify(current)}`} {...{ member, permission, current, owner, caller: access, projects, busy, save, workspaceId }} />)}
        {owner && member.role === "ADMIN" && <SupervisorControls key={JSON.stringify([member.managedProjectIds, member.delegation])} {...{ member, members: rows, projects, workspaceId, save, busy }} />}
      </>}
    </details>)}
  </section>
}
