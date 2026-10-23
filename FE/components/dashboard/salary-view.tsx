"use client"

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import { ShieldAlert } from "lucide-react"

import { recordPayrollPayment } from "@/lib/api"
import type {
  PayrollDiscrepanciesResponse,
  PayrollDiscrepancy,
  PayrollPeriod,
  PayrollPeriodEditorRow,
  PayrollPeriodItem,
  ProfileResponse,
} from "@/lib/api"
import { canSeeMoney, canWritePayroll } from "@/lib/access"
import { payrollErrorMessage } from "@/lib/payroll-errors"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { refreshPayrollPeriods, usePayrollPeriods } from "@/lib/hooks/use-payroll-periods"
import { memberDisplayName, useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import { PageError } from "@/components/errors/page-error"
import AdjustmentDialog, { type AdjustmentTarget } from "@/components/dashboard/salary/adjustment-dialog"
import BonusTiersCard from "@/components/dashboard/salary/bonus-tiers-card"
import DiscrepanciesPanel, { liveEditorToPay } from "@/components/dashboard/salary/discrepancies-panel"
import FirstPeriodEmpty from "@/components/dashboard/salary/first-period-empty"
import PeriodActions from "@/components/dashboard/salary/period-actions"
import PeriodPicker from "@/components/dashboard/salary/period-picker"
import PeriodSummary from "@/components/dashboard/salary/period-summary"
import PeriodTable, { focusPaymentAction } from "@/components/dashboard/salary/period-table"
import RecordPaymentDialog from "@/components/dashboard/salary/record-payment-dialog"
import RemoveAdjustmentDialog from "@/components/dashboard/salary/remove-adjustment-dialog"
import RevertPaymentDialog from "@/components/dashboard/salary/revert-payment-dialog"
import { editorName } from "@/components/dashboard/salary/salary-format"
import TasksWithoutPeriod from "@/components/dashboard/salary/tasks-without-period"
import { usePeriodDetail } from "@/components/dashboard/salary/use-period-detail"
import { NoProfile, NoWorkspace, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import { HelpTip } from "@/components/ui/help-tip"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/toast"

/**
 * The Salary page, per payroll period (plan §2.1-§2.4): pick a period, see every editor's server-computed pay with
 * its Brand › Project › Sub-folder breakdown, calculate bonuses (lock), record and revert payments, make up for changes
 * after lock, close the period, and give the tasks without a period one. A workspace can have no period at all — then
 * it offers "Create your first period". Reading needs a team admin; writing also a workspace owner/admin.
 */
export default function SalaryView() {
  const {
    profile,
    workspaceId,
    workspaceRole,
    access,
    accessLoading,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()

  if (workspaceLoading || accessLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />
  if (!canSeeMoney(access)) return <p role="alert" className="p-5 text-sm text-muted-foreground">Money access on the whole folder is required to view payroll. Your own pay remains available from your account.</p>

  const isTeamAdmin = profile.role === "OWNER" || profile.role === "ADMIN"
  // `role` is only unknown outside "my profiles"; then the server decides.
  const knownNotTeamAdmin = profile.role != null && !isTeamAdmin

  return (
    <SalaryPage
      key={workspaceId}
      profile={profile}
      workspaceId={workspaceId}
      canWrite={canWritePayroll(workspaceRole, profile.role)}
      isTeamAdmin={isTeamAdmin}
      readBlocked={knownNotTeamAdmin}
    />
  )
}

function Heading({ subtitle, children }: { subtitle: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-heading text-2xl font-semibold text-foreground">Salary</h1>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {children}
    </div>
  )
}

function SummarySkeleton() {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-busy="true" aria-label="Loading the period">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col gap-2 rounded-xl border border-border p-4">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-6 w-36" />
          <Skeleton className="h-3 w-28" />
        </div>
      ))}
    </div>
  )
}

function SalaryPage({
  profile,
  workspaceId,
  canWrite,
  isTeamAdmin,
  readBlocked,
}: {
  profile: ProfileResponse
  workspaceId: string
  canWrite: boolean
  isTeamAdmin: boolean
  /** The account is known not to be a team admin: payroll can't be read, so don't try. */
  readBlocked: boolean
}) {
  const periods = usePayrollPeriods(workspaceId)
  const [picked, setPicked] = useState<string | null>(null)
  // The picked period while the list has it (or isn't in yet); else the newest open one, else the newest.
  const periodId =
    picked !== null && (!periods.loaded || periods.findPeriod(picked))
      ? picked
      : (periods.defaultPeriodId ?? periods.periods[0]?.id ?? null)
  // Keep the period the page settled on. A Lock, a Close or a period created from a dialog changes the list's default,
  // and the page must not jump with it (the open dialog would unmount mid-task) — only a pick, a create from the
  // picker or a delete moves it. Set during render, as React's "adjusting state when a prop changes" pattern.
  if (periods.loaded && periodId !== null && picked !== periodId) setPicked(periodId)
  const listed = periods.findPeriod(periodId)
  const detailState = usePeriodDetail(readBlocked ? null : workspaceId, readBlocked ? null : periodId)
  const detail = detailState.detail && detailState.detail.period.id === periodId ? detailState.detail : null
  const { members } = useWorkspaceMembers(readBlocked ? null : profile.id, readBlocked ? null : workspaceId)

  const [recordRow, setRecordRow] = useState<PayrollPeriodEditorRow | null>(null)
  const [revertRow, setRevertRow] = useState<PayrollPeriodEditorRow | null>(null)
  const [adjustTarget, setAdjustTarget] = useState<AdjustmentTarget | null>(null)
  const [adjustDefault, setAdjustDefault] = useState<string | null>(null)
  const [removeTarget, setRemoveTarget] = useState<{ item: PayrollPeriodItem; editor: string } | null>(null)

  // The first period created, or the last one deleted, swaps the whole layout — and the control focus was on (with its
  // dialog) is gone. Put focus on what replaced it: the period picker, or "Create your first period".
  const pickerId = useId()
  const firstPeriodButtonId = useId()
  const focusAfterSwap = useRef<"picker" | "create" | null>(null)
  const periodCount = periods.periods.length
  useEffect(() => {
    const target = focusAfterSwap.current
    if (!target || !periods.loaded) return
    focusAfterSwap.current = null
    if (target === "picker" ? periodCount === 0 : periodCount > 0) return
    const id = target === "picker" ? pickerId : firstPeriodButtonId
    window.setTimeout(() => document.getElementById(id)?.focus(), 50)
  })

  const { reload } = detailState
  const afterChange = useCallback(async () => {
    void refreshPayrollPeriods(workspaceId)
    await reload()
  }, [workspaceId, reload])

  const names = useMemo(() => {
    const map = new Map<string, string>()
    for (const m of members) map.set(m.userId, memberDisplayName(m))
    for (const e of detail?.editors ?? []) map.set(e.userId, editorName(e))
    return map
  }, [members, detail])
  const nameOf = useCallback((userId: string | null) => (userId && names.get(userId)) || "an Owner or Supervisor", [names])
  // O4: the adjustment dialog says the person will read the reason only when they can (a member of this folder). The
  // payroll row knows it; for a change after lock the folder's member list does, and before it loads nothing is promised.
  const memberIds = useMemo(() => new Set(members.map((m) => m.userId)), [members])
  const isMember = useCallback((userId: string) => (memberIds.has(userId) ? true : undefined), [memberIds])

  // After a payment is recorded or reverted the row's button changes: read the period, then focus the new button.
  const afterPayment = useCallback(
    async (userId: string) => {
      await afterChange()
      focusPaymentAction(userId)
    },
    [afterChange]
  )

  const recordMany = useCallback(
    async (rows: PayrollPeriodEditorRow[]) => {
      if (!detail) return 0
      const results = await Promise.allSettled(
        rows.map((row) => recordPayrollPayment(workspaceId, detail.period.id, { userId: row.userId }))
      )
      const failures = results.filter((r): r is PromiseRejectedResult => r.status === "rejected")
      const succeeded = results.length - failures.length
      if (failures.length === 0) {
        toast.add({
          type: "success",
          title: `Recorded ${succeeded} ${succeeded === 1 ? "payment" : "payments"}`,
        })
      } else {
        toast.add({
          type: "error",
          title: succeeded > 0 ? `Recorded ${succeeded} of ${results.length} payments` : "Couldn't record payments",
          description: payrollErrorMessage(failures[0].reason, "recordPayment", "Please try again."),
        })
      }
      // Reload even on failure — a partial run still paid some editors.
      await afterChange()
      return succeeded
    },
    [detail, workspaceId, afterChange]
  )

  const addAdjustmentFor = useCallback(
    (row: PayrollPeriodEditorRow) => {
      setAdjustDefault(detail?.period.status === "OPEN" ? detail.period.id : periods.defaultPeriodId)
      setAdjustTarget({ userId: row.userId, name: editorName(row), member: row.member })
    },
    [detail, periods.defaultPeriodId]
  )

  const adjustDiscrepancy = useCallback(
    (item: PayrollDiscrepancy, response: PayrollDiscrepanciesResponse) => {
      setAdjustDefault(periods.defaultPeriodId)
      setAdjustTarget({
        userId: item.assigneeId,
        name: item.assigneeName ?? "this editor",
        member: isMember(item.assigneeId),
        source: {
          itemId: item.itemId,
          title: item.title,
          suggestedAmount: item.deltaVnd,
          periodName: response.periodName,
        },
      })
    },
    [periods.defaultPeriodId, isMember]
  )

  // Review fix (round D): the editor who completed a task after it changed hands is paid with a free adjustment; the
  // change's own (sourced) adjustment stays the snapshot editor's, one per change.
  const payLiveEditor = useCallback(
    (item: PayrollDiscrepancy, response: PayrollDiscrepanciesResponse) => {
      const live = liveEditorToPay(item)
      if (!live) return
      const title = item.title ?? "a task"
      setAdjustDefault(periods.defaultPeriodId)
      setAdjustTarget({
        userId: live.userId,
        name: live.name,
        member: isMember(live.userId),
        prefill: {
          amount: live.amount,
          // The reason is read by the person paid (O4), so it doesn't name the other editor; the description does.
          reason: `Completed "${title}" after ${response.periodName} was locked`,
          description: `Pays ${live.name} for "${title}", which ${response.periodName}'s snapshot pays to ${item.assigneeName ?? "another editor"}. This adjustment isn't linked to the change: check ${live.name}'s adjustments before adding it again.`,
        },
      })
    },
    [periods.defaultPeriodId, isMember]
  )

  const removeAdjustment = useCallback((row: PayrollPeriodEditorRow, item: PayrollPeriodItem) => {
    setRemoveTarget({ item, editor: editorName(row) })
  }, [])

  const subtitle = listed ? `${listed.name} · Payroll period` : "Payroll periods"
  const picker = (
    <PeriodPicker
      workspaceId={workspaceId}
      value={periodId}
      onValueChange={setPicked}
      canWrite={canWrite}
      id={pickerId}
      onDeleted={() => {
        focusAfterSwap.current = "create"
        setPicked(null)
      }}
      // The table, the CSV name and the dialogs use the period's own name: read it again.
      onRenamed={() => void afterChange()}
    />
  )

  if (readBlocked) {
    return (
      <div className="flex w-full flex-col gap-5">
        <Heading subtitle="Payroll periods" />
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-card px-6 py-12 text-center">
          <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <ShieldAlert className="size-5" aria-hidden="true" />
          </span>
          <div className="flex items-center gap-1.5">
            <h2 className="text-base font-semibold text-foreground">Payroll is for the agency&apos;s Owners and Admins</h2>
            <HelpTip topic="payroll access" content="Your own pay is on your profile page under My pay." />
          </div>
          <p className="max-w-sm text-sm text-muted-foreground">
            Ask the agency Owner to make you an agency Admin if you need to see or record pay.
          </p>
        </div>
      </div>
    )
  }

  // The period list: loading, failed, empty (no period yet — created by hand only).
  if (periods.loading) {
    return (
      <div className="flex w-full flex-col gap-5">
        <Heading subtitle="Payroll periods" />
        <SummarySkeleton />
      </div>
    )
  }
  if (!periods.loaded) {
    return (
      <div className="flex w-full flex-col gap-5">
        <Heading subtitle="Payroll periods" />
        <PageError
          title="Couldn't load the payroll periods"
          message={periods.error ?? "Please try again."}
          onRetry={() => void periods.refresh()}
        />
      </div>
    )
  }
  if (periods.periods.length === 0) {
    return (
      <div className="flex w-full flex-col gap-5">
        <Heading subtitle="Payroll periods" />
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <FirstPeriodEmpty
            workspaceId={workspaceId}
            suggestedName={periods.suggestedName}
            canWrite={canWrite}
            tasksWithoutPeriodCount={periods.tasksWithoutPeriodCount}
            buttonId={firstPeriodButtonId}
            onCreated={(period: PayrollPeriod) => {
              focusAfterSwap.current = "picker"
              setPicked(period.id)
            }}
          />
          <BonusTiersCard key={profile.id} profileId={profile.id} canEdit={isTeamAdmin} />
        </div>
      </div>
    )
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-5">
      <Heading subtitle={subtitle}>
        <div className="flex flex-wrap items-center gap-2">
          {picker}
          {detail && (
            <PeriodActions workspaceId={workspaceId} detail={detail} canWrite={canWrite} onChanged={afterChange} />
          )}
        </div>
      </Heading>

      {detailState.error && !detail ? (
        <PageError
          title="Couldn't load this period's payroll"
          message={detailState.error}
          onRetry={() => {
            void periods.refresh()
            void detailState.reload()
          }}
        />
      ) : (
        <>
          {detailState.error && detail && (
            <p role="alert" className="text-sm text-destructive">
              {detailState.error}
            </p>
          )}
          {detail && (
            <TasksWithoutPeriod
              workspaceId={workspaceId}
              count={detail.tasksWithoutPeriodCount}
              tasks={detail.tasksWithoutPeriod}
              canWrite={canWrite}
              onAssigned={afterChange}
            />
          )}
          {detail ? <PeriodSummary detail={detail} /> : <SummarySkeleton />}
          {detail && detail.period.status !== "OPEN" && (
            <DiscrepanciesPanel
              workspaceId={workspaceId}
              periodId={detail.period.id}
              count={detail.discrepancyCount}
              reloadKey={detailState.generation}
              canWrite={canWrite}
              onAdjust={adjustDiscrepancy}
              onPayLiveEditor={payLiveEditor}
            />
          )}
          {/* The payroll table needs ~1290px for every column (Status, Payment); the tiers card only sits beside it on
              screens wide enough for both, otherwise it drops below so "Record payment" never hides behind a scroll. */}
          <div className="grid grid-cols-1 items-start gap-5 min-[1760px]:grid-cols-[minmax(0,1fr)_320px]">
            <PeriodTable
              // A fresh table per period: a selection, filter or opened row of one period never carries to another.
              key={periodId ?? "none"}
              workspaceId={workspaceId}
              periodName={detail?.period.name ?? listed?.name ?? ""}
              periodStatus={detail?.period.status ?? listed?.status ?? "OPEN"}
              rows={detail?.editors ?? []}
              loading={!detail}
              canWrite={canWrite}
              nameOf={nameOf}
              onRecord={setRecordRow}
              onRevert={setRevertRow}
              onRecordMany={recordMany}
              onAddAdjustment={addAdjustmentFor}
              onRemoveAdjustment={removeAdjustment}
              onChanged={afterChange}
            />
            <BonusTiersCard key={profile.id} profileId={profile.id} canEdit={isTeamAdmin} />
          </div>
        </>
      )}

      {detail && (
        <>
          <RecordPaymentDialog
            workspaceId={workspaceId}
            periodId={detail.period.id}
            periodName={detail.period.name}
            row={recordRow}
            onOpenChange={(open) => !open && setRecordRow(null)}
            onRecorded={afterPayment}
          />
          <RevertPaymentDialog
            workspaceId={workspaceId}
            periodId={detail.period.id}
            row={revertRow}
            onOpenChange={(open) => !open && setRevertRow(null)}
            onReverted={afterPayment}
          />
        </>
      )}
      <AdjustmentDialog
        workspaceId={workspaceId}
        target={adjustTarget}
        defaultPeriodId={adjustDefault}
        onOpenChange={(open) => !open && setAdjustTarget(null)}
        onAdded={afterChange}
      />
      <RemoveAdjustmentDialog
        workspaceId={workspaceId}
        target={removeTarget}
        onOpenChange={(open) => !open && setRemoveTarget(null)}
        onRemoved={afterChange}
      />
    </div>
  )
}
