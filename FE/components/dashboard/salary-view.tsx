"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  useTable,
  type ColumnDef,
  type PaginationState,
  type Row as TableRow,
  type RowSelectionState,
  type SortingState,
} from "@tanstack/react-table"
import {
  CalendarRange,
  Check,
  DownloadIcon,
  Filter,
  Lock,
  Sparkles,
  Unlock,
  User,
  Wallet,
} from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import { formatVnd } from "@/lib/format-money"
import { billingCurrency, formatMoney, groupAmount, parseAmount } from "@/lib/currency"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import {
  PAYROLL_ALREADY_PAID,
  calculateMonthlyBonus,
  confirmPayrollPayment,
  getBonusConfig,
  getPayrollData,
  revertMonthlyBonus,
  revertPayrollPayment,
  rolloverWorkspace,
  setPayoutCurrency,
  updateBonusConfig,
} from "@/lib/api"
import type { BonusConfigResponse, PayrollDataResponse, PayrollEditorRow } from "@/lib/api"
import { apiErrorCode, apiErrorMessage } from "@/lib/api-error-messages"
import { toast } from "@/components/ui/toast"
import {
  DataGrid,
  dataGridFeatures,
  useDataGrid,
  type DataGridFeatures,
} from "@/components/reui/data-grid/data-grid"
import { DataGridColumnHeader } from "@/components/reui/data-grid/data-grid-column-header"
import { DataGridPagination } from "@/components/reui/data-grid/data-grid-pagination"
import { DataGridScrollArea } from "@/components/reui/data-grid/data-grid-scroll-area"
import {
  DataGridTable,
  DataGridTableFootRow,
  DataGridTableFootRowCell,
  DataGridTableRowSelect,
  DataGridTableRowSelectAll,
} from "@/components/reui/data-grid/data-grid-table"
import { Badge } from "@/components/reui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { Skeleton } from "@/components/ui/skeleton"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { CurrencySelect } from "@/components/dashboard/currency-select"
import { OVERDUE_PAY_NOTE, overdueNotCountedText } from "@/components/dashboard/pending-pay-format"
import { NoProfile, NoWorkspace, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import { PageError } from "@/components/errors/page-error"
import { toCsv } from "@/lib/csv"

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

type StatusFilter = "ALL" | "PAID" | "UNPAID"

function editorName(row: PayrollEditorRow): string {
  return row.nickname || row.username || "Unknown editor"
}

/** `rank` is null until bonuses are calculated — show it the same as UNRANKED. */
function rankLabel(rank: string | null): string {
  return !rank || rank === "UNRANKED" ? "Unranked" : rank
}

const cents = (n: number) => Math.round(n * 100) / 100
const RATE = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 })

interface Payout {
  currency: string
  base: number
  bonus: number
  total: number
  /** VND per unit the figures were converted at — 1 in dong. */
  rate: number
}

/**
 * A row's base, bonus and total in the member's payout currency. Paid: what the payment recorded (its currency can
 * differ from today's choice), with the bonus at the rate it was paid at. Unpaid: what would be paid now, from the
 * server's payout figures (tasks agreed in that currency count as agreed).
 */
function payoutOf(r: PayrollEditorRow): Payout {
  if (r.paidTotalAmount != null) {
    const currency = r.paidPayoutCurrency ?? "VND"
    const rate = r.paidPayoutRate ?? 1
    const total = r.paidPayoutAmount ?? r.paidTotalAmount
    const bonus = currency === "VND" ? (r.paidBonus ?? 0) : cents((r.paidBonus ?? 0) / rate)
    return { currency, base: cents(total - bonus), bonus, total, rate }
  }
  const bonus = r.bonusPayout ?? 0
  return {
    currency: r.payoutCurrency,
    base: r.completedPayout,
    bonus,
    total: cents(r.completedPayout + bonus),
    rate: r.payoutRate,
  }
}

/** Amounts added up per currency, then written "$1,200 · 12.500.000 ₫". */
function byCurrency(items: { currency: string; amount: number }[]): string {
  const sums = new Map<string, number>()
  for (const { currency, amount } of items) sums.set(currency, (sums.get(currency) ?? 0) + amount)
  return [...sums].map(([currency, amount]) => formatMoney(cents(amount), currency)).join(" · ")
}

function downloadCsv(rows: PayrollEditorRow[], month: number | undefined, year: number | undefined) {
  const header = [
    "Editor", "Rank", "Currency", "Base salary", "Bonus", "Total",
    "Base salary (VND)", "Bonus (VND)", "Penalty", "Status",
    "Pending", "Overdue tasks (not in pending)", "Overdue pay (not in pending)",
  ]
  const lines = rows.map((r) => {
    const payout = payoutOf(r)
    return [
      editorName(r),
      rankLabel(r.rank),
      payout.currency,
      String(payout.base),
      String(payout.bonus),
      String(payout.total),
      String(r.paidBaseSalary ?? r.completedRevenue),
      String(r.bonus?.bonusAmount ?? 0),
      String(r.totalPenalty),
      r.paidTotalAmount != null ? "Paid" : "Unpaid",
      String(r.pendingPayout),
      String(r.overdueExcludedCount ?? 0),
      String(r.overdueExcludedPayout ?? 0),
    ]
  })
  // toCsv neutralises formula-looking cells — editorName is a nickname any editor sets on their own profile.
  const csv = toCsv([header, ...lines])
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = `payroll-${year ?? "cycle"}-${month ?? ""}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

type FooterAggregates = {
  count: number
  avgRevenue: number
  minRevenue: number
  maxRevenue: number
  avgPenalty: number
  minPenalty: number
  maxPenalty: number
  avgBonus: number
  minBonus: number
  maxBonus: number
}

function FooterStat({ avg, range }: { avg: string; range: string }) {
  return (
    <div className="flex flex-col items-end gap-0.5">
      <span className="text-muted-foreground">Avg</span>
      <span className="tabular-nums">{avg}</span>
      <span className="text-muted-foreground tabular-nums">{range}</span>
    </div>
  )
}

/**
 * One footer cell per visible column, in the start/center/end order the body
 * rows use, so hiding, reordering or pinning a column keeps each summary under
 * its own header. Reads the table from grid context, which re-renders on
 * column layout changes.
 */
function PayrollFooterRow({ aggregates: a }: { aggregates: FooterAggregates }) {
  const { table } = useDataGrid()
  const columns = [
    ...table.getStartVisibleLeafColumns(),
    ...table.getCenterVisibleLeafColumns(),
    ...table.getEndVisibleLeafColumns(),
  ]

  function content(columnId: string) {
    switch (columnId) {
      case "name":
        return (
          <div className="flex flex-col gap-0.5">
            <span className="text-muted-foreground">Summary</span>
            <span className="font-medium text-foreground">This cycle</span>
            <span className="text-muted-foreground tabular-nums">{a.count} editors</span>
          </div>
        )
      case "revenue":
        return (
          <FooterStat
            avg={formatVnd(a.avgRevenue)}
            range={`${formatVnd(a.minRevenue)} - ${formatVnd(a.maxRevenue)}`}
          />
        )
      case "penalty":
        return <FooterStat avg={a.avgPenalty.toFixed(1)} range={`${a.minPenalty} - ${a.maxPenalty}`} />
      case "bonus":
        return (
          <FooterStat
            avg={formatVnd(a.avgBonus)}
            range={`${formatVnd(a.minBonus)} - ${formatVnd(a.maxBonus)}`}
          />
        )
      default:
        return null
    }
  }

  return (
    <DataGridTableFootRow>
      {columns.map((column) => (
        <DataGridTableFootRowCell key={column.id}>{content(column.id)}</DataGridTableFootRowCell>
      ))}
    </DataGridTableFootRow>
  )
}

export default function SalaryView() {
  const {
    profile,
    workspaceId,
    workspaceRole,
    workspaces,
    selectWorkspace,
    switchToWorkspace,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()

  const [payroll, setPayroll] = useState<PayrollDataResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [calculating, setCalculating] = useState(false)
  const [revertBonusOpen, setRevertBonusOpen] = useState(false)
  const [revertingBonus, setRevertingBonus] = useState(false)

  const [paymentTarget, setPaymentTarget] = useState<PayrollEditorRow | null>(null)
  const [paymentBase, setPaymentBase] = useState("")
  const [submittingPayment, setSubmittingPayment] = useState(false)

  const [revertPaymentTarget, setRevertPaymentTarget] = useState<PayrollEditorRow | null>(null)
  const [revertingPayment, setRevertingPayment] = useState(false)

  // VX-PAYROLL — "Payroll periods"; VX-CYCLE — its confirmation.
  const [periodsOpen, setPeriodsOpen] = useState(false)
  const [nextPeriodOpen, setNextPeriodOpen] = useState(false)
  const [reviewed, setReviewed] = useState(false)
  const [rollingOver, setRollingOver] = useState(false)

  const [query, setQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL")
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 })
  const [sorting, setSorting] = useState<SortingState>([])
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({})
  const [bulkPaying, setBulkPaying] = useState(false)

  const [bonusConfig, setBonusConfig] = useState<BonusConfigResponse | null>(null)
  const [configDraft, setConfigDraft] = useState<{
    top1Enabled: boolean; top1Percent: string
    top2Enabled: boolean; top2Percent: string
    top3Enabled: boolean; top3Percent: string
  } | null>(null)
  const [savingConfig, setSavingConfig] = useState(false)

  const loadPayroll = useCallback(async () => {
    if (!workspaceId) return
    setLoading(true)
    setError(null)
    try {
      const { data } = await getPayrollData(workspaceId)
      setPayroll(data)
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to load payroll."))
    } finally {
      setLoading(false)
    }
  }, [workspaceId])

  useEffect(() => {
    async function run() {
      await loadPayroll()
    }
    run()
  }, [loadPayroll])

  useEffect(() => {
    if (!profile) return
    let cancelled = false
    getBonusConfig(profile.id)
      .then((res) => {
        if (cancelled) return
        setBonusConfig(res.data)
        setConfigDraft({
          top1Enabled: res.data.top1Enabled,
          top1Percent: String(res.data.top1Percent),
          top2Enabled: res.data.top2Enabled,
          top2Percent: String(res.data.top2Percent),
          top3Enabled: res.data.top3Enabled,
          top3Percent: String(res.data.top3Percent),
        })
      })
      .catch(() => {
        // Non-fatal — the config card just won't render without it.
      })
    return () => {
      cancelled = true
    }
  }, [profile])

  /**
   * VX-PAYROLL's three figures. Base salary is not a stored number in this system: an editor's pay for a cycle is
   * the value of the tasks they completed in it, which is what the payment form prefills — so a row that has been
   * paid counts the amount actually recorded, and one that hasn't counts what it would be paid today.
   */
  // Members can be paid in different currencies, so each figure is written per currency ("$1,200 · 12.500.000 ₫");
  // the dong sums stay alongside as payroll's internal total.
  const totals = useMemo(() => {
    if (!payroll) return { paidOut: 0, bonuses: 0, base: 0, paidCount: 0, paidOutText: "", bonusesText: "", baseText: "", mixed: false }
    let paidOut = 0
    let bonuses = 0
    let base = 0
    let paidCount = 0
    const baseItems: { currency: string; amount: number }[] = []
    const bonusItems: { currency: string; amount: number }[] = []
    const paidItems: { currency: string; amount: number }[] = []
    for (const e of payroll.editors) {
      const payout = payoutOf(e)
      if (e.paidTotalAmount != null) {
        paidOut += e.paidTotalAmount
        paidCount += 1
        paidItems.push({ currency: payout.currency, amount: payout.total })
      }
      if (e.bonus) {
        bonuses += e.bonus.bonusAmount
        bonusItems.push({ currency: payout.currency, amount: payout.bonus })
      }
      base += e.paidBaseSalary ?? e.completedRevenue
      baseItems.push({ currency: payout.currency, amount: payout.base })
    }
    // An empty figure is written in the one currency everybody shares, or in dong when they differ.
    const shared = new Set(baseItems.map((i) => i.currency))
    const zero = formatMoney(0, shared.size === 1 ? [...shared][0] : "VND")
    return {
      paidOut,
      bonuses,
      base,
      paidCount,
      paidOutText: paidItems.length ? byCurrency(paidItems) : zero,
      bonusesText: bonusItems.length ? byCurrency(bonusItems) : zero,
      baseText: baseItems.length ? byCurrency(baseItems) : zero,
      mixed: payroll.editors.some((e) => payoutOf(e).currency !== "VND"),
    }
  }, [payroll])

  // Payments are recorded only after bonuses lock the cycle, and bonuses can't
  // be reverted while any payment stands — the backend enforces both
  // (PAYROLL_CYCLE_NOT_LOCKED / PAYROLL_HAS_PAYMENTS).
  const locked = payroll?.lockStatus.isLocked ?? false
  const hasPayments = payroll?.editors.some((e) => e.paidTotalAmount != null) ?? false

  // Column aggregates for the grid footer — always over the full cycle
  // (not the search/status filter), same scope as the summary strip above.
  const footerAggregates = useMemo(() => {
    const editors = payroll?.editors ?? []
    const n = editors.length
    if (n === 0) return null
    const revenues = editors.map((e) => e.completedRevenue)
    const penalties = editors.map((e) => e.totalPenalty)
    const bonuses = editors.map((e) => e.bonus?.bonusAmount ?? 0)
    return {
      count: n,
      avgRevenue: revenues.reduce((a, b) => a + b, 0) / n,
      minRevenue: Math.min(...revenues),
      maxRevenue: Math.max(...revenues),
      avgPenalty: penalties.reduce((a, b) => a + b, 0) / n,
      minPenalty: Math.min(...penalties),
      maxPenalty: Math.max(...penalties),
      avgBonus: bonuses.reduce((a, b) => a + b, 0) / n,
      minBonus: Math.min(...bonuses),
      maxBonus: Math.max(...bonuses),
    }
  }, [payroll])

  const filtered = useMemo(() => {
    const editors = payroll?.editors ?? []
    return editors.filter((row) => {
      const paid = row.paidTotalAmount != null
      const matchesStatus =
        statusFilter === "ALL" || (statusFilter === "PAID" ? paid : !paid)
      const q = query.trim().toLowerCase()
      const matchesQuery = !q || editorName(row).toLowerCase().includes(q)
      return matchesStatus && matchesQuery
    })
  }, [payroll, statusFilter, query])

  function updateQuery(next: string) {
    setQuery(next)
    setPagination((prev) => ({ ...prev, pageIndex: 0 }))
  }

  function updateStatusFilter(next: StatusFilter) {
    setStatusFilter(next)
    setPagination((prev) => ({ ...prev, pageIndex: 0 }))
  }

  function clearFilters() {
    setStatusFilter("ALL")
    setQuery("")
    setSorting([])
    setPagination((prev) => ({ ...prev, pageIndex: 0 }))
  }

  // Only selected rows the current search/status filter shows count — a row
  // selected before filtering it out of view must not get paid in bulk.
  const selectedRows = useMemo(
    () => filtered.filter((r) => rowSelection[r.userId]),
    [filtered, rowSelection]
  )

  function clearSelection() {
    setRowSelection({})
  }

  const selectedUnpaid = useMemo(
    () => selectedRows.filter((r) => r.paidTotalAmount == null),
    [selectedRows]
  )

  async function recordSelectedPayments() {
    if (!workspaceId || !locked || selectedUnpaid.length === 0) return
    setBulkPaying(true)
    const results = await Promise.allSettled(
      selectedUnpaid.map((r) => {
        const bonus = r.bonus?.bonusAmount ?? 0
        const payout = payoutOf(r)
        return confirmPayrollPayment(workspaceId, {
          userId: r.userId,
          baseSalary: r.completedRevenue,
          bonus,
          totalAmount: r.completedRevenue + bonus,
          payoutCurrency: payout.currency,
          // In dong the payout is the dong total itself, cents and all.
          payoutAmount: payout.currency === "VND" ? r.completedRevenue + bonus : payout.total,
        })
      })
    )
    const failures = results.filter((r): r is PromiseRejectedResult => r.status === "rejected")
    const succeeded = results.length - failures.length
    // Reload even on failure — a partial run still marked some editors paid.
    await loadPayroll()
    setBulkPaying(false)
    if (failures.length === 0) {
      toast.add({ type: "success", title: `Recorded payment for ${succeeded} editor(s)` })
      clearSelection()
      return
    }
    // Keep the selection: after the reload only the editors that failed are
    // still unpaid, so "Record payments" retries just those.
    const reason = failures[0].reason
    toast.add({
      type: "error",
      title: succeeded > 0
        ? `Recorded ${succeeded} of ${results.length} payments`
        : "Couldn't record payments",
      description: apiErrorMessage(reason, "Please try again."),
    })
  }

  async function handleCalculateBonus() {
    if (!workspaceId) return
    setCalculating(true)
    try {
      await calculateMonthlyBonus(workspaceId)
      await loadPayroll()
      toast.add({
        type: "success",
        title: "Bonuses calculated",
        description: "The cycle is locked — you can record payments now.",
      })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't calculate bonuses",
        description: apiErrorMessage(err, "Please try again."),
      })
    } finally {
      setCalculating(false)
    }
  }

  async function handleRevertBonus() {
    if (!workspaceId) return
    setRevertingBonus(true)
    try {
      await revertMonthlyBonus(workspaceId)
      setRevertBonusOpen(false)
      await loadPayroll()
      toast.add({ type: "success", title: "Bonuses reverted", description: "This cycle is unlocked." })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't revert bonuses",
        description: apiErrorMessage(err, "Please try again."),
      })
    } finally {
      setRevertingBonus(false)
    }
  }

  /**
   * A payroll period *is* a workspace: each one holds a month's books, and rollover opens the next month's rather
   * than moving a pointer. So the period list is this profile's cycle workspaces, and switching period is switching
   * workspace — there is no endpoint that reads another month's payroll from where you are.
   */
  const periods = useMemo(
    () =>
      workspaces
        .filter((w) => w.profileId === profile?.id && w.cycleMonth != null && w.cycleYear != null)
        .sort((a, b) => (b.cycleYear ?? 0) - (a.cycleYear ?? 0) || (b.cycleMonth ?? 0) - (a.cycleMonth ?? 0)),
    [workspaces, profile?.id]
  )
  const canRollOver = workspaceRole === "ADMIN" || workspaceRole === "OWNER"
  // Next month by the same rule the server uses: the cycle's month + 1, rolling into January.
  const nextPeriodLabel = payroll
    ? `${MONTH_NAMES[payroll.month % 12]} ${payroll.month === 12 ? payroll.year + 1 : payroll.year}`
    : "The next period"
  const unpaidCount = payroll?.editors.filter((e) => e.paidTotalAmount == null).length ?? 0

  async function startNextPeriod() {
    if (!workspaceId) return
    setRollingOver(true)
    try {
      const { data } = await rolloverWorkspace(workspaceId)
      // Rollover creates the workspace; switching to it is what puts you in the new period's books.
      await switchToWorkspace(data.newWorkspaceId)
      setNextPeriodOpen(false)
      setPeriodsOpen(false)
      setReviewed(false)
      toast.add({ type: "success", title: `${data.newWorkspaceName} is open`, description: "You're now in the new period." })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't start the next period",
        description: apiErrorMessage(err, "Please try again."),
      })
    } finally {
      setRollingOver(false)
    }
  }

  function openPaymentModal(row: PayrollEditorRow) {
    setPaymentTarget(row)
    setPaymentBase(groupAmount(String(row.completedPayout), row.payoutCurrency))
  }

  async function changePayoutCurrency(row: PayrollEditorRow, currency: string) {
    if (!workspaceId || currency === row.payoutCurrency) return
    try {
      await setPayoutCurrency(workspaceId, row.userId, currency)
      await loadPayroll()
      toast.add({ type: "success", title: `${editorName(row)} is paid in ${currency}` })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't change the payout currency",
        description: apiErrorMessage(err, "Please try again."),
      })
    }
  }

  // The form works in the member's payout currency; payroll still records dong. The bonus isn't editable — the server
  // rejects anything but this cycle's calculated bonus (PAYROLL_BONUS_MISMATCH).
  const paymentCurrency = paymentTarget?.payoutCurrency ?? "VND"
  const paymentRate = paymentTarget?.payoutRate ?? 1
  const paymentBaseAmount = parseAmount(paymentBase, paymentCurrency)
  const paymentBonusPayout = paymentTarget?.bonusPayout ?? 0
  const paymentTotalPayout = cents((paymentBaseAmount ?? 0) + paymentBonusPayout)
  const paymentBonus = paymentTarget?.bonus?.bonusAmount ?? 0
  // Untouched, the base is exactly the dong value of the completed tasks; edited, it is converted at today's rate.
  const paymentBaseVnd =
    paymentTarget && paymentBaseAmount === paymentTarget.completedPayout
      ? paymentTarget.completedRevenue
      : Math.round((paymentBaseAmount ?? 0) * paymentRate)
  const paymentTotal = paymentBaseVnd + paymentBonus

  async function submitPayment() {
    if (!workspaceId || !paymentTarget || paymentBaseAmount == null) return
    setSubmittingPayment(true)
    try {
      await confirmPayrollPayment(workspaceId, {
        userId: paymentTarget.userId,
        baseSalary: paymentBaseVnd,
        bonus: paymentBonus,
        totalAmount: paymentTotal,
        payoutCurrency: paymentCurrency,
        payoutAmount: paymentCurrency === "VND" ? paymentTotal : paymentTotalPayout,
      })
      setPaymentTarget(null)
      await loadPayroll()
      toast.add({ type: "success", title: `Payment recorded for ${editorName(paymentTarget)}` })
    } catch (err) {
      // QA VQ-04: this editor's payment was recorded meanwhile (another tab, a bulk run) with other figures, and a
      // recorded payment only changes through Revert. The form is stale: close it and show the stored payment.
      const alreadyPaid = apiErrorCode(err) === PAYROLL_ALREADY_PAID
      if (alreadyPaid) {
        setPaymentTarget(null)
        void loadPayroll()
      }
      toast.add({
        type: "error",
        title: alreadyPaid ? `${editorName(paymentTarget)} is already paid` : "Couldn't record payment",
        description: apiErrorMessage(err, "Please try again."),
      })
    } finally {
      setSubmittingPayment(false)
    }
  }

  async function submitRevertPayment() {
    if (!workspaceId || !revertPaymentTarget) return
    setRevertingPayment(true)
    try {
      await revertPayrollPayment(workspaceId, revertPaymentTarget.userId)
      setRevertPaymentTarget(null)
      await loadPayroll()
      toast.add({ type: "success", title: `Payment reverted for ${editorName(revertPaymentTarget)}` })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't revert payment",
        description: apiErrorMessage(err, "Please try again."),
      })
    } finally {
      setRevertingPayment(false)
    }
  }

  async function saveConfig() {
    if (!profile || !configDraft) return
    setSavingConfig(true)
    try {
      const { data } = await updateBonusConfig(profile.id, {
        top1Enabled: configDraft.top1Enabled,
        top1Percent: Number(configDraft.top1Percent) || 0,
        top2Enabled: configDraft.top2Enabled,
        top2Percent: Number(configDraft.top2Percent) || 0,
        top3Enabled: configDraft.top3Enabled,
        top3Percent: Number(configDraft.top3Percent) || 0,
      })
      setBonusConfig(data)
      toast.add({ type: "success", title: "Bonus tiers saved" })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't save bonus tiers",
        description: apiErrorMessage(err, "Please try again."),
      })
    } finally {
      setSavingConfig(false)
    }
  }

  const columns = useMemo<ColumnDef<DataGridFeatures, PayrollEditorRow>[]>(
    () => [
      {
        id: "select",
        header: () => <DataGridTableRowSelectAll />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, PayrollEditorRow> }) => (
          <DataGridTableRowSelect row={row} />
        ),
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        size: 28,
        meta: { skeleton: <Skeleton className="size-4 rounded-sm" /> },
      },
      {
        accessorFn: (row) => editorName(row),
        id: "name",
        header: ({ column }) => <DataGridColumnHeader title="Editor" visibility column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, PayrollEditorRow> }) => (
          <div className="flex items-center gap-2.5">
            <Avatar size="sm">
              <AvatarFallback className="text-[10px]">{getInitials(editorName(row.original))}</AvatarFallback>
            </Avatar>
            <div className="flex flex-col">
              <span className="font-medium text-foreground">{editorName(row.original)}</span>
              <span
                className="text-xs text-muted-foreground"
                title="Grading isn't live yet — always shows Unranked"
              >
                {rankLabel(row.original.rank)}
              </span>
            </div>
          </div>
        ),
        minSize: 220,
        enableHiding: false,
        meta: {
          autoSize: true,
          skeleton: (
            <div className="flex items-center gap-2.5">
              <Skeleton className="size-8 rounded-full" />
              <div className="flex flex-col gap-1">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-16" />
              </div>
            </div>
          ),
        },
      },
      {
        // The currency this member is paid in. Changing it re-reads their unpaid figures in it; a recorded payment
        // keeps the currency and rate it was paid at.
        accessorKey: "payoutCurrency",
        id: "currency",
        header: ({ column }) => <DataGridColumnHeader title="Paid in" visibility column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, PayrollEditorRow> }) => (
          <CurrencySelect
            value={row.original.payoutCurrency}
            onValueChange={(code) => changePayoutCurrency(row.original, code)}
            ariaLabel={`${editorName(row.original)}'s payout currency`}
          />
        ),
        size: 130,
        meta: { skeleton: <Skeleton className="h-8 w-24 rounded-md" /> },
      },
      {
        // Sorted by the dong value, the one scale every member shares; shown in the member's payout currency.
        accessorFn: (row) => row.paidBaseSalary ?? row.completedRevenue,
        id: "revenue",
        header: ({ column }) => <DataGridColumnHeader title="Base salary" visibility column={column} />,
        // Paid: the amount recorded. Unpaid: this cycle's completed task value, which is what the form starts from.
        cell: ({ row }: { row: TableRow<DataGridFeatures, PayrollEditorRow> }) => {
          const payout = payoutOf(row.original)
          const vnd = row.original.paidBaseSalary ?? row.original.completedRevenue
          return (
            <div
              className="text-right font-medium tabular-nums text-foreground"
              title={
                (row.original.paidBaseSalary != null
                  ? "The base salary recorded with this payment"
                  : "Value of this editor's completed tasks in this cycle") +
                (payout.currency !== "VND" ? ` · ${formatVnd(vnd)}` : "")
              }
            >
              {formatMoney(payout.base, payout.currency)}
            </div>
          )
        },
        size: 140,
        meta: { skeleton: <Skeleton className="ml-auto h-4 w-20" /> },
      },
      {
        accessorKey: "totalPenalty",
        id: "penalty",
        header: ({ column }) => <DataGridColumnHeader title="Penalty" visibility column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, PayrollEditorRow> }) => {
          const penalty = row.original.totalPenalty
          return (
            <div
              className={cn(
                "text-right tabular-nums",
                penalty > 0 ? "font-medium text-destructive" : "text-muted-foreground"
              )}
            >
              {penalty > 0 ? `-${penalty}` : "—"}
            </div>
          )
        },
        size: 110,
        meta: { skeleton: <Skeleton className="ml-auto h-4 w-12" /> },
      },
      {
        accessorFn: (row) => row.bonus?.bonusAmount ?? 0,
        id: "bonus",
        header: ({ column }) => <DataGridColumnHeader title="Bonus" visibility column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, PayrollEditorRow> }) => {
          const bonus = row.original.bonus
          if (!bonus) return <div className="text-right text-muted-foreground">—</div>
          const payout = payoutOf(row.original)
          return (
            <div className="flex flex-col items-end">
              <span
                className="font-medium tabular-nums text-foreground"
                title={payout.currency !== "VND" ? formatVnd(bonus.bonusAmount) : undefined}
              >
                {formatMoney(payout.bonus, payout.currency)}
              </span>
              <span className="text-[11px] text-muted-foreground">Rank #{bonus.rank}</span>
            </div>
          )
        },
        size: 140,
        meta: { skeleton: <Skeleton className="ml-auto h-4 w-16" /> },
      },
      {
        accessorFn: (row) =>
          row.paidTotalAmount ?? (row.paidBaseSalary ?? row.completedRevenue) + (row.bonus?.bonusAmount ?? 0),
        id: "total",
        header: ({ column }) => <DataGridColumnHeader title="Total" visibility column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, PayrollEditorRow> }) => {
          const r = row.original
          const total = r.paidTotalAmount ?? (r.paidBaseSalary ?? r.completedRevenue) + (r.bonus?.bonusAmount ?? 0)
          const payout = payoutOf(r)
          return (
            <div className="flex flex-col items-end">
              <span
                className="font-semibold tabular-nums text-foreground"
                title={payout.currency !== "VND" ? `${formatVnd(total)} at ${RATE.format(payout.rate)} ₫` : undefined}
              >
                {formatMoney(payout.total, payout.currency)}
              </span>
              {r.paidTotalAmount == null ? (
                <span className="text-[11px] text-muted-foreground">If paid now</span>
              ) : (
                payout.currency !== r.payoutCurrency && (
                  <span className="text-[11px] text-muted-foreground">Paid in {payout.currency}</span>
                )
              )}
            </div>
          )
        },
        size: 150,
        meta: { skeleton: <Skeleton className="ml-auto h-4 w-20" /> },
      },
      {
        // Spec v2 §4/Q4 — this cycle's work still in flight, in the member's payout currency. Tasks in Overdue are left
        // out until a manager moves them back into the flow; they're counted under it so the gap is seen, not found.
        accessorFn: (row) => row.pendingRevenue,
        id: "pending",
        header: ({ column }) => <DataGridColumnHeader title="Pending" visibility column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, PayrollEditorRow> }) => {
          const r = row.original
          const overdue = overdueNotCountedText(
            r.overdueExcludedCount,
            formatMoney(r.overdueExcludedPayout ?? 0, r.payoutCurrency)
          )
          return (
            <div className="flex flex-col items-end">
              <span className="tabular-nums text-foreground" title="Value of this editor's tasks still in progress or in review">
                {formatMoney(r.pendingPayout, r.payoutCurrency)}
              </span>
              {overdue && (
                <span className="text-right text-[11px] text-destructive tabular-nums" title={OVERDUE_PAY_NOTE}>
                  {overdue}
                </span>
              )}
            </div>
          )
        },
        size: 190,
        meta: { skeleton: <Skeleton className="ml-auto h-4 w-20" /> },
      },
      {
        accessorFn: (row) => (row.paidTotalAmount != null ? 1 : 0),
        id: "status",
        header: ({ column }) => <DataGridColumnHeader title="Status" visibility column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, PayrollEditorRow> }) =>
          row.original.paidTotalAmount != null ? (
            <Badge variant="success-outline">Paid</Badge>
          ) : (
            <Badge variant="warning-outline">Unpaid</Badge>
          ),
        size: 110,
        meta: { skeleton: <Skeleton className="h-6 w-16 rounded-full" /> },
      },
      {
        // VX-PAYROLL — the action is the column: one button per editor, in the state that editor is in.
        id: "actions",
        header: "Payment",
        cell: ({ row }: { row: TableRow<DataGridFeatures, PayrollEditorRow> }) => {
          const paid = row.original.paidTotalAmount != null
          if (paid) {
            return (
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="w-full gap-1.5" />}>
                  <Check className="size-3.5" />
                  Paid
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuItem variant="destructive" onClick={() => setRevertPaymentTarget(row.original)}>
                    Revert payment
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )
          }
          return (
            <Button
              size="sm"
              className="w-full"
              disabled={!locked}
              title={locked ? undefined : "Calculate bonuses to lock this period first"}
              onClick={() => openPaymentModal(row.original)}
            >
              Record payment
            </Button>
          )
        },
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        size: 150,
        meta: { skeleton: <Skeleton className="h-8 w-full rounded-md" /> },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- changePayoutCurrency only reads workspaceId and loadPayroll
    [locked, workspaceId, loadPayroll]
  )

  const table = useTable({
    features: dataGridFeatures,
    columns,
    data: filtered,
    pageCount: Math.max(1, Math.ceil(filtered.length / pagination.pageSize)),
    getRowId: (row: PayrollEditorRow) => row.userId,
    state: { pagination, sorting, rowSelection },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    onRowSelectionChange: setRowSelection,
  })

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />

  // First load failed (commonly: not a Profile admin, or no PAYROLL_FULL plan) —
  // show only the error, not a live "Calculate bonuses" button over an empty grid.
  if (!payroll && error) {
    return (
      <div className="flex w-full flex-col gap-5">
        <h1 className="font-heading text-2xl font-semibold text-foreground">Salary</h1>
        <PageError title="Couldn't load payroll" message={error} onRetry={loadPayroll} />
      </div>
    )
  }

  return (
    <div className="flex w-full flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-semibold text-foreground">Salary</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {payroll ? `${MONTH_NAMES[payroll.month - 1]} ${payroll.year} · Payroll period` : "Current payroll period"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" className="gap-1.5" onClick={() => setPeriodsOpen(true)}>
            <CalendarRange className="size-4" />
            Payroll periods
          </Button>
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium",
              locked
                ? "border-destructive/30 bg-destructive/5 text-destructive"
                : "border-border bg-muted/30 text-muted-foreground"
            )}
          >
            {locked ? <Lock className="size-3.5" /> : <Unlock className="size-3.5" />}
            {locked ? "Period locked" : "Period open"}
          </span>
          {locked ? (
            <Button
              variant="outline"
              className="gap-1.5"
              onClick={() => setRevertBonusOpen(true)}
              disabled={hasPayments}
            >
              Revert bonuses
            </Button>
          ) : (
            <Button className="gap-1.5" onClick={handleCalculateBonus} disabled={calculating || loading || !payroll}>
              <Sparkles className="size-4" />
              {calculating ? "Calculating..." : "Calculate bonuses"}
            </Button>
          )}
        </div>
      </div>

      {error && <FormAlert variant="error">{error}</FormAlert>}

      {payroll && (
        <p className="text-sm text-muted-foreground">
          {!locked
            ? "Calculate bonuses to lock this cycle before recording payments."
            : hasPayments
              ? "Bonuses are locked in. To revert them, revert every payment first."
              : "Bonuses are locked in — record each editor's payment."}
        </p>
      )}

      {payroll && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border p-4">
              <p className="text-xs text-muted-foreground">Base salaries</p>
              <p className="font-heading text-xl font-bold text-foreground tabular-nums">{totals.baseText}</p>
              {totals.mixed && <p className="text-xs text-muted-foreground tabular-nums">≈ {formatVnd(totals.base)}</p>}
              <p className="mt-1 text-xs text-muted-foreground">
                {payroll.editors.length} {payroll.editors.length === 1 ? "editor" : "editors"} in this period
              </p>
            </div>
            <div className="rounded-xl border border-border p-4">
              <p className="text-xs text-muted-foreground">Bonuses</p>
              <p className="font-heading text-xl font-bold text-foreground tabular-nums">{totals.bonusesText}</p>
              {totals.mixed && totals.bonuses > 0 && (
                <p className="text-xs text-muted-foreground tabular-nums">≈ {formatVnd(totals.bonuses)}</p>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                {locked ? "Calculated for this period" : "Not calculated yet"}
              </p>
            </div>
            <div className="rounded-xl border border-border p-4">
              <p className="text-xs text-muted-foreground">Payments recorded</p>
              <p className="font-heading text-xl font-bold text-foreground tabular-nums">{totals.paidOutText}</p>
              {totals.mixed && totals.paidOut > 0 && (
                <p className="text-xs text-muted-foreground tabular-nums">≈ {formatVnd(totals.paidOut)}</p>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                {totals.paidCount} of {payroll.editors.length} paid
              </p>
            </div>
          </div>
          {/* The drawing's footnote, as it applies here: nothing on this page is automatic. A base salary is the
              value of the tasks an editor completed in this period, and it becomes money owed only when recorded. */}
          <p className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
            Base salary is the value of this period&apos;s completed tasks — finishing a task never records a payment
            on its own. A payment exists only once you record it here, and can be reverted.
          </p>
        </>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <User className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => updateQuery(e.target.value)}
            placeholder="Search editors..."
            className="h-9 w-full rounded-lg border border-border bg-background pr-3 pl-9 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="gap-1.5" />}>
            <Wallet className="size-3.5" />
            {statusFilter === "ALL" ? "All statuses" : statusFilter === "PAID" ? "Paid" : "Unpaid"}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-40">
            <DropdownMenuCheckboxItem
              checked={statusFilter === "ALL"}
              onCheckedChange={() => updateStatusFilter("ALL")}
            >
              All statuses
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              checked={statusFilter === "PAID"}
              onCheckedChange={() => updateStatusFilter("PAID")}
            >
              Paid
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              checked={statusFilter === "UNPAID"}
              onCheckedChange={() => updateStatusFilter("UNPAID")}
            >
              Unpaid
            </DropdownMenuCheckboxItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={clearFilters}>
            <Filter className="size-3.5" />
            Clear
          </Button>
        </div>
      </div>

      {selectedRows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-foreground">
              {selectedRows.length} {selectedRows.length === 1 ? "editor" : "editors"} selected
            </p>
            <p className="text-xs text-muted-foreground">
              {!locked
                ? "Calculate bonuses to lock this cycle before recording payments."
                : selectedUnpaid.length > 0
                  ? `Record this cycle's payment for ${selectedUnpaid.length} unpaid ${selectedUnpaid.length === 1 ? "editor" : "editors"}.`
                  : "Everyone selected is already paid this cycle."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={recordSelectedPayments}
              disabled={!locked || selectedUnpaid.length === 0 || bulkPaying}
            >
              {bulkPaying ? "Recording..." : `Record payment${selectedUnpaid.length === 1 ? "" : "s"}`}
            </Button>
            <Button variant="ghost" size="sm" onClick={clearSelection}>
              Clear
            </Button>
          </div>
        </div>
      )}

      <div className={cn("grid grid-cols-1 items-start gap-5", configDraft && "lg:grid-cols-[1fr_320px]")}>
        <div>
          <DataGrid
            table={table}
            recordCount={filtered.length}
            isLoading={loading}
            emptyMessage={payroll?.editors.length === 0 ? "No editors in this cycle yet." : "No editors match your search."}
            tableLayout={{
              columnsPinnable: true,
              columnsResizable: true,
              columnsVisibility: true,
              rowBorder: true,
            }}
          >
            <Card className="w-full gap-0 p-0">
              <CardHeader className="flex items-center justify-between gap-3 px-4 py-2">
                <div>
                  <CardTitle className="text-sm font-medium">Payroll</CardTitle>
                  <CardDescription className="text-xs">
                    {payroll ? `${MONTH_NAMES[payroll.month - 1]} ${payroll.year}` : "Loading..."}
                  </CardDescription>
                </div>
                <CardAction>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => downloadCsv(filtered, payroll?.month, payroll?.year)}
                    disabled={!payroll || filtered.length === 0}
                  >
                    <DownloadIcon />
                    Export
                  </Button>
                </CardAction>
              </CardHeader>
              <CardContent className="border-y px-0">
                <DataGridScrollArea>
                  <DataGridTable
                    footerContent={
                      footerAggregates ? <PayrollFooterRow aggregates={footerAggregates} /> : undefined
                    }
                  />
                </DataGridScrollArea>
              </CardContent>
              <CardFooter className="border-none bg-transparent! px-3.5 py-2">
                <DataGridPagination sizes={[10, 25, 50]} />
              </CardFooter>
            </Card>
          </DataGrid>
        </div>

        {configDraft && (
        <Card className="overflow-hidden p-0">
          <div className="border-b border-border px-5 py-3">
            <h2 className="text-sm font-semibold text-foreground">Bonus tiers</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Percent of revenue awarded to whoever calculates into rank 1, 2, or 3 this cycle.
            </p>
          </div>
          {(
            [
              { key: "top1", label: "Rank 1" },
              { key: "top2", label: "Rank 2" },
              { key: "top3", label: "Rank 3" },
            ] as const
          ).map(({ key, label }) => {
            const enabledKey = `${key}Enabled` as const
            const percentKey = `${key}Percent` as const
            return (
              <div key={key} className="flex items-center gap-3 border-t border-border px-5 py-3 first:border-t-0">
                <label className="flex min-w-16 items-center gap-2.5 text-sm font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={configDraft[enabledKey]}
                    onChange={(e) =>
                      setConfigDraft((prev) => (prev ? { ...prev, [enabledKey]: e.target.checked } : prev))
                    }
                    className="size-4 rounded border-border"
                  />
                  {label}
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.1"
                    disabled={!configDraft[enabledKey]}
                    value={configDraft[percentKey]}
                    onChange={(e) =>
                      setConfigDraft((prev) => (prev ? { ...prev, [percentKey]: e.target.value } : prev))
                    }
                    className="h-8 w-16 rounded-lg border border-border bg-background px-2 text-right text-sm text-foreground outline-none disabled:opacity-50"
                  />
                  <span className="text-sm text-muted-foreground">%</span>
                </div>
              </div>
            )
          })}
          <div className="flex justify-end border-t border-border bg-muted/20 px-5 py-3">
            <Button size="sm" onClick={saveConfig} disabled={savingConfig || !bonusConfig}>
              {savingConfig ? "Saving..." : "Save tiers"}
            </Button>
          </div>
        </Card>
        )}
      </div>

      {/* Revert bonus confirmation */}
      <Dialog open={revertBonusOpen} onOpenChange={setRevertBonusOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revert this cycle&apos;s bonuses?</DialogTitle>
            <DialogDescription>
              Deletes every calculated bonus and reopens the cycle so bonuses can be recalculated.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRevertBonusOpen(false)} disabled={revertingBonus}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleRevertBonus} disabled={revertingBonus}>
              {revertingBonus ? "Reverting..." : "Revert bonuses"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Record payment */}
      <Dialog open={!!paymentTarget} onOpenChange={(open) => !open && setPaymentTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record payment</DialogTitle>
            <DialogDescription>
              {paymentTarget ? editorName(paymentTarget) : ""}
              {payroll ? ` · ${MONTH_NAMES[payroll.month - 1]} ${payroll.year}` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            {/* VX-PAYROLL-CONFIRM — the three amounts, in the order they add up. Base salary stays editable: it is
                the one figure the server takes from us, and a correction has nowhere else to go. */}
            <label className="flex items-center justify-between gap-3 px-1 text-sm">
              <span className="text-muted-foreground">Base salary</span>
              <span className="relative flex w-44 items-center">
                <span className="pointer-events-none absolute left-3 text-sm text-muted-foreground">
                  {billingCurrency(paymentCurrency).symbol}
                </span>
                <input
                  inputMode={paymentCurrency === "VND" ? "numeric" : "decimal"}
                  value={paymentBase}
                  onChange={(e) => setPaymentBase(groupAmount(e.target.value, paymentCurrency))}
                  aria-label={`Base salary in ${paymentCurrency}`}
                  aria-invalid={paymentBaseAmount == null}
                  className="h-9 w-full rounded-lg border border-border bg-background pr-3 pl-10 text-right text-sm font-medium tabular-nums text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
                />
              </span>
            </label>
            <div className="flex items-center justify-between px-1 text-sm">
              <span className="text-muted-foreground">
                Bonus{paymentTarget?.bonus ? ` (rank #${paymentTarget.bonus.rank})` : ""}
              </span>
              <span className="font-medium text-foreground tabular-nums">
                {formatMoney(paymentBonusPayout, paymentCurrency)}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-border px-1 pt-3 text-sm">
              <span className="text-muted-foreground">Total payment</span>
              <span className="flex flex-col items-end">
                <span className="font-semibold text-foreground tabular-nums">
                  {formatMoney(paymentCurrency === "VND" ? paymentTotal : paymentTotalPayout, paymentCurrency)}
                </span>
                {paymentCurrency !== "VND" && (
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    ≈ {formatVnd(paymentTotal)} · 1 {paymentCurrency} = {RATE.format(paymentRate)} ₫
                  </span>
                )}
              </span>
            </div>
            <p className="px-1 text-xs text-muted-foreground">
              Paid in {paymentCurrency} — change it in the Paid in column. Tasks agreed in {paymentCurrency} count as
              agreed; the rest and the bonus are converted at today&apos;s rate, which is recorded with the payment. The
              bonus is this period&apos;s calculated figure — the server refuses any other.
            </p>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPaymentTarget(null)} disabled={submittingPayment}>
              Cancel
            </Button>
            <Button onClick={submitPayment} disabled={submittingPayment || paymentBaseAmount == null}>
              {submittingPayment ? "Recording..." : "Record payment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* VX-PAYROLL — Payroll periods */}
      <Dialog open={periodsOpen} onOpenChange={(open) => !open && !rollingOver && setPeriodsOpen(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Payroll periods</DialogTitle>
            <DialogDescription>
              A period is a workspace of its own — payroll always shows the period you are in, so opening an older
              one means switching to it.
            </DialogDescription>
          </DialogHeader>
          <div className="flex max-h-72 flex-col overflow-y-auto rounded-lg border border-border">
            {periods.length === 0 ? (
              <p className="px-3 py-4 text-sm text-muted-foreground">
                This workspace has no month on it, so it isn&apos;t part of a period series.
              </p>
            ) : (
              periods.map((period) => {
                const current = period.id === workspaceId
                return (
                  <button
                    key={period.id}
                    type="button"
                    disabled={current}
                    onClick={() => {
                      selectWorkspace(period.id)
                      setPeriodsOpen(false)
                    }}
                    className={cn(
                      "flex items-center justify-between gap-3 border-b border-border px-3 py-2.5 text-left text-sm last:border-b-0",
                      current ? "bg-muted/40" : "hover:bg-muted/30"
                    )}
                  >
                    <span className="flex flex-col">
                      <span className="font-medium text-foreground">
                        {MONTH_NAMES[(period.cycleMonth ?? 1) - 1]} {period.cycleYear}
                      </span>
                      <span className="text-xs text-muted-foreground">{period.name}</span>
                    </span>
                    {current && <Badge variant="secondary">Current</Badge>}
                  </button>
                )
              })
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPeriodsOpen(false)} disabled={rollingOver}>
              Close
            </Button>
            {/* Rollover creates next month's workspace and carries its owners over; it does not close this one. */}
            <Button
              onClick={() => {
                setReviewed(false)
                setNextPeriodOpen(true)
              }}
              disabled={!canRollOver || rollingOver || !payroll}
              title={canRollOver ? undefined : "Workspace admins only"}
            >
              Start next period
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* VX-CYCLE — the one irreversible step on this page, so it states what changes and what doesn't. */}
      <Dialog open={nextPeriodOpen} onOpenChange={(open) => !open && !rollingOver && setNextPeriodOpen(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Start the next payroll period?</DialogTitle>
            <DialogDescription>
              {payroll
                ? `${MONTH_NAMES[payroll.month - 1]} ${payroll.year} → ${nextPeriodLabel}`
                : "The next period"}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 text-sm text-foreground">
            <p>Review and close {payroll ? MONTH_NAMES[payroll.month - 1] : "this period’s"} payroll.</p>
            <p className="text-muted-foreground">Projects and tasks stay in their existing folders.</p>
            <p className="text-muted-foreground">{nextPeriodLabel} payroll will open as a separate period.</p>
            {/* Said plainly because the page can't undo it: rollover has no inverse here, and the old period stays
                readable rather than being closed — it is a workspace of its own, still there in the list. */}
            <p className="text-muted-foreground">
              {payroll ? `${MONTH_NAMES[payroll.month - 1]} ${payroll.year}` : "This period"} stays open for
              corrections — you can switch back to it from Payroll periods. Starting the next one can&apos;t be
              undone from here.
            </p>
            {unpaidCount > 0 && (
              <p className="text-destructive">
                {unpaidCount} {unpaidCount === 1 ? "editor has" : "editors have"} no payment recorded yet.
              </p>
            )}
          </div>
          <label className="flex items-center gap-2.5 text-sm text-foreground">
            <Checkbox checked={reviewed} onCheckedChange={(next) => setReviewed(next === true)} />
            I have reviewed {payroll ? MONTH_NAMES[payroll.month - 1] : "this period’s"} payroll.
          </label>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setNextPeriodOpen(false)} disabled={rollingOver}>
              Cancel
            </Button>
            <Button onClick={startNextPeriod} disabled={!reviewed || rollingOver}>
              {rollingOver ? "Opening..." : "Open next period"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Revert payment confirmation */}
      <Dialog open={!!revertPaymentTarget} onOpenChange={(open) => !open && setRevertPaymentTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revert payment{revertPaymentTarget ? ` — ${editorName(revertPaymentTarget)}` : ""}?</DialogTitle>
            <DialogDescription>Deletes the payment record for this cycle. This can&apos;t be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRevertPaymentTarget(null)} disabled={revertingPayment}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={submitRevertPayment} disabled={revertingPayment}>
              {revertingPayment ? "Reverting..." : "Revert payment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
