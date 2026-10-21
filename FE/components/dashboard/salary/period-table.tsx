"use client"

import { useMemo, useRef, useState } from "react"
import {
  useTable,
  type ColumnDef,
  type ExpandedState,
  type PaginationState,
  type Row as TableRow,
  type RowSelectionState,
  type SortingState,
} from "@tanstack/react-table"
import { Check, ChevronDown, DownloadIcon, Filter, User, UserX, Wallet } from "lucide-react"

import { setPayoutCurrency } from "@/lib/api"
import type { PayrollPeriodEditorRow, PayrollPeriodItem, PayrollPeriodStatus } from "@/lib/api"
import { formatMoney } from "@/lib/currency"
import { payrollErrorMessage } from "@/lib/payroll-errors"
import { cn, getInitials } from "@/lib/utils"
import { Badge } from "@/components/reui/badge"
import {
  DataGrid,
  dataGridFeatures,
  type DataGridFeatures,
} from "@/components/reui/data-grid/data-grid"
import { DataGridColumnHeader } from "@/components/reui/data-grid/data-grid-column-header"
import { DataGridPagination } from "@/components/reui/data-grid/data-grid-pagination"
import { DataGridScrollArea } from "@/components/reui/data-grid/data-grid-scroll-area"
import {
  DataGridTable,
  DataGridTableRowSelect,
  DataGridTableRowSelectAll,
} from "@/components/reui/data-grid/data-grid-table"
import { CurrencySelect } from "@/components/dashboard/currency-select"
import { OVERDUE_PAY_NOTE, overdueNotCountedText } from "@/components/dashboard/pending-pay-format"
import EditorBreakdown from "@/components/dashboard/salary/editor-breakdown"
import {
  downloadPayrollCsv,
  editorName,
  paidOutText,
  payoutEstimateText,
  unpaidReasonLabels,
} from "@/components/dashboard/salary/salary-format"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/toast"

type StatusFilter = "ALL" | "PAID" | "UNPAID"

/**
 * CO-10 (WP3.F): what the Pending column counts, behind its header's (?) (help-tips GUIDELINE "Tables"). The server sums
 * the editor's tasks of this period in TaskStatusCatalog.PENDING_PAY (Waiting to assign, Assigned, In progress, Revision
 * and every review step): not yet completed, cancelled tasks left out. Overdue tasks wait outside it (OVERDUE_PAY_NOTE).
 */
export const PENDING_COLUMN_HELP = [
  "Value of this editor's tasks in this period that aren't completed yet. Cancelled tasks aren't counted.",
  OVERDUE_PAY_NOTE,
]

/** A row the bulk "Record payments" may pay with the computed base (no override, so no reason needed). */
export function isBulkPayable(row: PayrollPeriodEditorRow): boolean {
  return (
    row.paymentStatus !== "PAID" &&
    row.total !== 0 &&
    !row.unpaidReasons.includes("NOTHING_TO_PAY") &&
    !row.unpaidReasons.includes("NEGATIVE_BASE")
  )
}

/**
 * Puts focus back on an editor's payment button (Record payment, or Paid once recorded) after the period was read
 * again — the button the dialog came from is replaced when the row's state changes, so focus would fall to the page.
 */
export function focusPaymentAction(userId: string) {
  window.setTimeout(() => {
    const buttons = document.querySelectorAll<HTMLElement>("[data-payment-action]")
    for (const button of buttons) {
      if (button.dataset.paymentAction === userId) {
        button.focus()
        return
      }
    }
  }, 50)
}

export interface PeriodTableProps {
  workspaceId: string
  periodName: string
  periodStatus: PayrollPeriodStatus
  rows: PayrollPeriodEditorRow[]
  loading: boolean
  /** Workspace OWNER/ADMIN and team admin. */
  canWrite: boolean
  nameOf: (userId: string | null) => string
  onRecord: (row: PayrollPeriodEditorRow) => void
  onRevert: (row: PayrollPeriodEditorRow) => void
  /** Records the computed base for each row (bulk). Resolves with how many succeeded. */
  onRecordMany: (rows: PayrollPeriodEditorRow[]) => Promise<number>
  onAddAdjustment: (row: PayrollPeriodEditorRow) => void
  onRemoveAdjustment: (row: PayrollPeriodEditorRow, item: PayrollPeriodItem) => void
  /** A payout currency changed: read the period again. */
  onChanged: () => Promise<void> | void
}

/**
 * VX-PAYROLL's table, per period: one row per editor with the server's base (tasks + adjustments), the bonus tier, the
 * total and the payment state. A row opens to the editor's pay by Brand › Project › Sub-folder, their adjustments and
 * their payments (reverted ones included). Payments are recorded only once the period is locked.
 */
export default function PeriodTable({
  workspaceId,
  periodName,
  periodStatus,
  rows,
  loading,
  canWrite,
  nameOf,
  onRecord,
  onRevert,
  onRecordMany,
  onAddAdjustment,
  onRemoveAdjustment,
  onChanged,
}: PeriodTableProps) {
  const [query, setQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL")
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 })
  const [sorting, setSorting] = useState<SortingState>([])
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({})
  const [expanded, setExpanded] = useState<ExpandedState>({})
  const [bulkPaying, setBulkPaying] = useState(false)
  const payable = periodStatus !== "OPEN"

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter((row) => {
      const paid = row.paymentStatus === "PAID"
      const matchesStatus = statusFilter === "ALL" || (statusFilter === "PAID" ? paid : !paid)
      return matchesStatus && (!q || editorName(row).toLowerCase().includes(q))
    })
  }, [rows, statusFilter, query])

  // Only selected rows the current filter shows count — a row selected before it was filtered out must not get paid.
  const selected = useMemo(() => filtered.filter((r) => rowSelection[r.userId]), [filtered, rowSelection])
  const selectedPayable = useMemo(() => selected.filter(isBulkPayable), [selected])
  // The server's totals of the editors a bulk run would pay, summed for the confirmation.
  const bulkTotal = useMemo(() => selectedPayable.reduce((sum, r) => sum + r.total, 0), [selectedPayable])
  const bulkForeign = selectedPayable.some((r) => (r.payoutCurrency || "VND") !== "VND")
  const [confirmOpen, setConfirmOpen] = useState(false)
  const bulkButtonRef = useRef<HTMLButtonElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const paymentsWord = (n: number) => `${n} ${n === 1 ? "payment" : "payments"}`

  function resetPage() {
    setPagination((prev) => ({ ...prev, pageIndex: 0 }))
  }

  /** Runs from the confirmation (VX-PAYROLL-CONFIRM): the amounts were shown before anything is recorded. */
  async function recordSelected() {
    if (!payable || selectedPayable.length === 0 || bulkPaying) return
    setBulkPaying(true)
    try {
      const succeeded = await onRecordMany(selectedPayable)
      // Keep the selection on a partial run: after the reload only the failed ones are still unpaid.
      if (succeeded === selectedPayable.length) setRowSelection({})
    } finally {
      setBulkPaying(false)
      setConfirmOpen(false)
    }
  }

  async function changeCurrency(row: PayrollPeriodEditorRow, currency: string) {
    if (currency === row.payoutCurrency) return
    try {
      await setPayoutCurrency(workspaceId, row.userId, currency)
      toast.add({ type: "success", title: `${editorName(row)} is paid in ${currency}` })
      await onChanged()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't change the payout currency",
        description: payrollErrorMessage(err, "payoutCurrency", "Please try again."),
      })
    }
  }

  const columns = useMemo<ColumnDef<DataGridFeatures, PayrollPeriodEditorRow>[]>(() => {
    const list: ColumnDef<DataGridFeatures, PayrollPeriodEditorRow>[] = []
    if (canWrite && payable) {
      list.push({
        id: "select",
        header: () => <DataGridTableRowSelectAll />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, PayrollPeriodEditorRow> }) => <DataGridTableRowSelect row={row} />,
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        size: 28,
        meta: { skeleton: <Skeleton className="size-4 rounded-sm" /> },
      })
    }
    list.push(
      {
        accessorFn: (row) => editorName(row),
        id: "name",
        header: ({ column }) => <DataGridColumnHeader title="Editor" visibility column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, PayrollPeriodEditorRow> }) => {
          const r = row.original
          const name = editorName(r)
          const open = row.getIsExpanded()
          return (
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-expanded={open}
                aria-label={open ? `Hide ${name}'s breakdown` : `Show ${name}'s breakdown`}
                onClick={(event) => {
                  event.stopPropagation()
                  row.toggleExpanded()
                }}
                className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <ChevronDown aria-hidden="true" className={cn("size-4 transition-transform", !open && "-rotate-90")} />
              </button>
              <Avatar size="sm">
                <AvatarFallback className="text-[10px]">{getInitials(name)}</AvatarFallback>
              </Avatar>
              <div className="flex min-w-0 flex-col">
                <span className="truncate font-medium text-foreground">{name}</span>
                <span className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                  {r.taskCount} {r.taskCount === 1 ? "task" : "tasks"}
                  {!r.member && (
                    <Badge variant="outline" size="sm" radius="full" className="gap-0.5 text-muted-foreground">
                      <UserX aria-hidden="true" className="size-2.5" />
                      Not a member
                    </Badge>
                  )}
                </span>
              </div>
            </div>
          )
        },
        minSize: 230,
        enableHiding: false,
        meta: {
          autoSize: true,
          expandedContent: (r: PayrollPeriodEditorRow) => (
            <EditorBreakdown
              row={r}
              periodStatus={periodStatus}
              canWrite={canWrite}
              nameOf={nameOf}
              onAddAdjustment={onAddAdjustment}
              onRemoveAdjustment={onRemoveAdjustment}
            />
          ),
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
        // The currency this editor is paid in. A recorded payment keeps the currency and rate it was paid at.
        accessorKey: "payoutCurrency",
        id: "currency",
        header: ({ column }) => <DataGridColumnHeader title="Paid in" visibility column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, PayrollPeriodEditorRow> }) =>
          canWrite && row.original.member ? (
            <CurrencySelect
              value={row.original.payoutCurrency || "VND"}
              onValueChange={(code) => changeCurrency(row.original, code)}
              ariaLabel={`${editorName(row.original)}'s payout currency`}
            />
          ) : (
            <span className="text-sm text-muted-foreground">{row.original.payoutCurrency || "VND"}</span>
          ),
        size: 130,
        meta: { skeleton: <Skeleton className="h-8 w-24 rounded-md" /> },
      },
      {
        accessorFn: (row) => row.base,
        id: "base",
        header: ({ column }) => <DataGridColumnHeader title="Base salary" visibility column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, PayrollPeriodEditorRow> }) => {
          const r = row.original
          // Paid with another base than the computed one (an override, with a reason): show what was recorded — so
          // Base + Bonus adds up to the Total — and the computed one under it.
          const paid = r.paymentStatus === "PAID" ? r.payment : null
          const computed = paid?.computedBase ?? null
          const overridden = paid !== null && computed !== null && paid.baseSalary !== computed
          const shown = paid !== null && overridden ? paid.baseSalary : r.base
          return (
            <div
              className="flex flex-col items-end"
              title={overridden && paid?.baseOverrideReason ? `Recorded base: ${paid.baseOverrideReason}` : undefined}
            >
              <span className={cn("font-medium tabular-nums", shown < 0 ? "text-destructive" : "text-foreground")}>
                {formatMoney(shown, "VND")}
              </span>
              {overridden && computed !== null && (
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  recorded · computed {formatMoney(computed, "VND")}
                </span>
              )}
              {r.adjustmentTotal !== 0 && (
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  incl. {formatMoney(r.adjustmentTotal, "VND")} adjusted
                </span>
              )}
            </div>
          )
        },
        size: 150,
        meta: { skeleton: <Skeleton className="ml-auto h-4 w-20" /> },
      },
      {
        accessorFn: (row) => row.bonusAmount,
        id: "bonus",
        header: ({ column }) => <DataGridColumnHeader title="Bonus" visibility column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, PayrollPeriodEditorRow> }) => {
          const bonus = row.original.bonus
          if (!bonus) return <div className="text-right text-muted-foreground">—</div>
          return (
            <div className="flex flex-col items-end">
              <span className="font-medium tabular-nums text-foreground">{formatMoney(bonus.amount, "VND")}</span>
              <span className="text-[11px] text-muted-foreground">
                Rank {bonus.rank} · {bonus.percent}%
              </span>
            </div>
          )
        },
        size: 130,
        meta: { skeleton: <Skeleton className="ml-auto h-4 w-16" /> },
      },
      {
        accessorFn: (row) => row.total,
        id: "total",
        header: ({ column }) => <DataGridColumnHeader title="Total" visibility column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, PayrollPeriodEditorRow> }) => {
          const r = row.original
          const paid = r.paymentStatus === "PAID" && r.payment
          const estimate = payoutEstimateText(r)
          return (
            <div className="flex flex-col items-end">
              <span className="font-semibold tabular-nums text-foreground">
                {formatMoney(paid && r.payment ? r.payment.totalAmount : r.total, "VND")}
              </span>
              {paid && r.payment && r.payment.payoutCurrency && r.payment.payoutCurrency !== "VND" ? (
                <span className="text-[11px] text-muted-foreground tabular-nums">Paid {paidOutText(r.payment)}</span>
              ) : (
                !paid &&
                estimate && (
                  <span className="text-[11px] text-muted-foreground tabular-nums" title="At today's rate">
                    {estimate} today
                  </span>
                )
              )}
            </div>
          )
        },
        size: 160,
        meta: { skeleton: <Skeleton className="ml-auto h-4 w-20" /> },
      },
      {
        // Spec v2 §4/Q4 — this period's work still in flight. Overdue tasks are left out until a manager moves them
        // back into the flow; they're counted under it so the gap is seen, not found.
        accessorFn: (row) => row.pendingRevenue,
        id: "pending",
        // The tip sits beside the header's menu button, never inside it (its "About …" name would join the button's).
        header: ({ column }) => (
          <div className="flex h-full items-center gap-0.5">
            <DataGridColumnHeader title="Pending" visibility column={column} />
            <HelpTip topic="Pending" content={PENDING_COLUMN_HELP} />
          </div>
        ),
        cell: ({ row }: { row: TableRow<DataGridFeatures, PayrollPeriodEditorRow> }) => {
          const r = row.original
          const overdue = overdueNotCountedText(r.overdueExcludedCount, formatMoney(r.overdueExcludedRevenue, "VND"))
          return (
            <div className="flex flex-col items-end">
              <span className="tabular-nums text-foreground">{formatMoney(r.pendingRevenue, "VND")}</span>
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
        accessorFn: (row) => (row.paymentStatus === "PAID" ? 2 : row.paymentStatus === "REVERTED" ? 1 : 0),
        id: "status",
        header: ({ column }) => <DataGridColumnHeader title="Status" visibility column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, PayrollPeriodEditorRow> }) => {
          const r = row.original
          // "Lock the period first" is true of every row of an open period — the page says it once instead.
          const reasons = unpaidReasonLabels(r.unpaidReasons.filter((reason) => reason !== "PERIOD_OPEN"))
          return (
            <div className="flex flex-col items-start gap-0.5">
              {r.paymentStatus === "PAID" ? (
                <Badge variant="success-outline">Paid</Badge>
              ) : r.paymentStatus === "REVERTED" ? (
                <Badge variant="destructive-outline">Reverted</Badge>
              ) : (
                <Badge variant="warning-outline">Unpaid</Badge>
              )}
              {r.paymentStatus !== "PAID" && reasons.length > 0 && (
                <span className="text-[11px] text-muted-foreground">{reasons.join(" · ")}</span>
              )}
            </div>
          )
        },
        size: 150,
        meta: { skeleton: <Skeleton className="h-6 w-16 rounded-full" /> },
      }
    )
    if (canWrite) {
      list.push({
        // VX-PAYROLL — the action is the column: one button per editor, in the state that editor is in.
        id: "actions",
        header: "Payment",
        cell: ({ row }: { row: TableRow<DataGridFeatures, PayrollPeriodEditorRow> }) => {
          const r = row.original
          if (r.paymentStatus === "PAID") {
            return (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full gap-1.5"
                      aria-label={`Paid: options for ${editorName(r)}`}
                      data-payment-action={r.userId}
                    />
                  }
                >
                  <Check className="size-3.5" aria-hidden="true" />
                  Paid
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuItem variant="destructive" onClick={() => onRevert(r)}>
                    Revert payment
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )
          }
          const nothing = r.unpaidReasons.includes("NOTHING_TO_PAY") || (r.total === 0 && r.base === 0)
          // Outline, enabled or not (WP3.F, E8): one button per row would paint the table lime, and the page's one lime
          // fill is the period's next step (Calculate bonuses, then Close period).
          return (
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              disabled={!payable || nothing}
              title={!payable ? "Calculate bonuses to lock this period first" : nothing ? "Nothing to pay in this period" : undefined}
              aria-label={`Record payment for ${editorName(r)}`}
              data-payment-action={r.userId}
              onClick={() => onRecord(r)}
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
      })
    }
    return list
    // eslint-disable-next-line react-hooks/exhaustive-deps -- changeCurrency only reads workspaceId and onChanged
  }, [canWrite, payable, periodStatus, nameOf, onAddAdjustment, onRemoveAdjustment, onRecord, onRevert, workspaceId, onChanged])

  const table = useTable({
    features: dataGridFeatures,
    columns,
    data: filtered,
    pageCount: Math.max(1, Math.ceil(filtered.length / pagination.pageSize)),
    getRowId: (row: PayrollPeriodEditorRow) => row.userId,
    getRowCanExpand: () => true,
    state: { pagination, sorting, rowSelection, expanded },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    onRowSelectionChange: setRowSelection,
    onExpandedChange: setExpanded,
  })

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <User
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              resetPage()
            }}
            placeholder="Search editors..."
            aria-label="Search editors"
            className="h-9 w-full rounded-lg border border-border bg-background pr-3 pl-9 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="gap-1.5" />}>
            <Wallet className="size-3.5" aria-hidden="true" />
            {statusFilter === "ALL" ? "All statuses" : statusFilter === "PAID" ? "Paid" : "Unpaid"}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-40">
            {(
              [
                ["ALL", "All statuses"],
                ["PAID", "Paid"],
                ["UNPAID", "Unpaid"],
              ] as const
            ).map(([value, label]) => (
              <DropdownMenuCheckboxItem
                key={value}
                checked={statusFilter === value}
                onCheckedChange={() => {
                  setStatusFilter(value)
                  resetPage()
                }}
              >
                {label}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          variant="outline"
          size="sm"
          className="ml-auto gap-1.5"
          onClick={() => {
            setStatusFilter("ALL")
            setQuery("")
            setSorting([])
            resetPage()
          }}
        >
          <Filter className="size-3.5" aria-hidden="true" />
          Clear
        </Button>
      </div>

      {selected.length > 0 && (
        <div
          role="region"
          aria-label="Selected editors"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3"
        >
          <div>
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-semibold text-foreground">
                {selected.length} {selected.length === 1 ? "editor" : "editors"} selected
              </p>
              <HelpTip
                topic="paying the selected editors"
                content={
                  selectedPayable.length > 0
                    ? `Record the computed base and bonus for ${selectedPayable.length} unpaid ${
                        selectedPayable.length === 1 ? "editor" : "editors"
                      }: ${formatMoney(bulkTotal, "VND")} in all. To change a base, use Record payment on its row.`
                    : "Nobody selected can be paid in one go: they're paid already, or have nothing or a negative base."
                }
              />
            </div>
            {/* What one click records stays in view; how it works waits behind the (?). */}
            <p className="text-xs text-muted-foreground">
              {selectedPayable.length > 0
                ? `${selectedPayable.length} unpaid ${selectedPayable.length === 1 ? "editor" : "editors"}: ${formatMoney(bulkTotal, "VND")} in all`
                : "Nobody selected can be paid in one go."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Outline beside the period's lime step; the confirmation it opens holds its own one lime button. */}
            <Button
              ref={bulkButtonRef}
              variant="outline"
              size="sm"
              onClick={() => setConfirmOpen(true)}
              disabled={selectedPayable.length === 0 || bulkPaying}
            >
              {bulkPaying ? "Recording..." : `Record ${paymentsWord(selectedPayable.length)}`}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setRowSelection({})}>
              Clear selection
            </Button>
          </div>
        </div>
      )}

      <Dialog open={confirmOpen} onOpenChange={(open) => (open || !bulkPaying) && setConfirmOpen(open)}>
        <DialogContent
          className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-md"
          // Back to the bulk button; once everything was paid the selection bar is gone, so to the search box.
          finalFocus={() => bulkButtonRef.current ?? searchRef.current}
        >
          <DialogHeader>
            <DialogTitle>Record {paymentsWord(selectedPayable.length)}?</DialogTitle>
            <DialogDescription>
              {periodName}: each editor is paid the computed base and bonus below. Check the amounts first. A recorded
              payment can only be undone one by one, with a reason.
            </DialogDescription>
          </DialogHeader>
          <ul className="flex flex-col divide-y divide-border rounded-lg border border-border text-sm">
            {selectedPayable.map((r) => (
              <li key={r.userId} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-3 py-2">
                <span className="min-w-0 truncate font-medium text-foreground">{editorName(r)}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {formatMoney(r.base, "VND")} + {formatMoney(r.bonusAmount, "VND")} ={" "}
                  <span className="text-sm font-semibold text-foreground">{formatMoney(r.total, "VND")}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-center justify-between gap-3 px-1 text-sm">
            <span className="text-muted-foreground">Total</span>
            <span className="font-semibold text-foreground tabular-nums">{formatMoney(bulkTotal, "VND")}</span>
          </div>
          {bulkForeign && (
            <p className="mt-2 px-1 text-xs text-muted-foreground">
              Editors paid in another currency get the dong total converted at the rate of the payment date.
            </p>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmOpen(false)} disabled={bulkPaying}>
              Cancel
            </Button>
            <Button onClick={recordSelected} disabled={bulkPaying || selectedPayable.length === 0}>
              {bulkPaying ? "Recording..." : `Record ${paymentsWord(selectedPayable.length)}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DataGrid
        table={table}
        recordCount={filtered.length}
        isLoading={loading}
        emptyMessage={rows.length === 0 ? "No editors in this period yet." : "No editors match your search."}
        tableLayout={{ columnsPinnable: true, columnsResizable: true, columnsVisibility: true, rowBorder: true }}
      >
        <Card className="w-full gap-0 p-0">
          <CardHeader className="flex items-center justify-between gap-3 px-4 py-2">
            <div className="min-w-0">
              <CardTitle className="text-sm font-medium">Payroll</CardTitle>
              <CardDescription className="truncate text-xs">{periodName}</CardDescription>
            </div>
            <CardAction>
              <Button
                variant="outline"
                size="sm"
                onClick={() => downloadPayrollCsv(filtered, periodName)}
                disabled={loading || filtered.length === 0}
              >
                <DownloadIcon aria-hidden="true" />
                Export CSV
              </Button>
            </CardAction>
          </CardHeader>
          {/* A container, so an opened row's breakdown sizes to the visible width, not the whole table's. */}
          <CardContent className="@container/payroll border-y px-0">
            <DataGridScrollArea>
              <DataGridTable />
            </DataGridScrollArea>
          </CardContent>
          <CardFooter className="border-none bg-transparent! px-3.5 py-2">
            <DataGridPagination sizes={[10, 25, 50]} />
          </CardFooter>
        </Card>
      </DataGrid>
    </div>
  )
}
