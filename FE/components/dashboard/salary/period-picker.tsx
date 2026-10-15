"use client"

import { useRef, useState } from "react"
import { MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react"

import { deletePayrollPeriod } from "@/lib/api"
import { payrollErrorMessage } from "@/lib/payroll-errors"
import { refreshPayrollPeriods, usePayrollPeriods } from "@/lib/hooks/use-payroll-periods"
import CreatePeriodDialog from "@/components/dashboard/payroll/create-period-dialog"
import PeriodSelect from "@/components/dashboard/payroll/period-select"
import RenamePeriodDialog from "@/components/dashboard/salary/rename-period-dialog"
import { Button } from "@/components/ui/button"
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
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { FormAlert } from "@/components/ui/form-alert"
import { toast } from "@/components/ui/toast"

type MenuDialog = "create" | "rename" | "delete" | null

/**
 * The Salary page's period picker (VX-PAYROLL "Payroll periods"): every period of the workspace, newest first, with its
 * status. Admins who may write payroll also get "Create period" in the list and a menu to start a new period, rename
 * the shown one or delete it (only an open, empty period can go — the server says so with 1609 otherwise).
 */
export default function PeriodPicker({
  workspaceId,
  value,
  onValueChange,
  canWrite,
  onDeleted,
  onRenamed,
  id,
}: {
  workspaceId: string
  value: string | null
  onValueChange: (periodId: string) => void
  /** Workspace OWNER/ADMIN and team admin: may create, rename and delete periods. */
  canWrite: boolean
  /** The shown period was deleted — the page picks another one. */
  onDeleted?: (periodId: string) => void
  /** The shown period was renamed — the page reads it again, so every place naming it follows. */
  onRenamed?: (periodId: string) => void
  /** The picker's id — the page puts focus on it when the layout around it changed. */
  id?: string
}) {
  const list = usePayrollPeriods(workspaceId)
  const period = list.findPeriod(value)
  const [dialog, setDialog] = useState<MenuDialog>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const menuTriggerRef = useRef<HTMLButtonElement>(null)

  function openDialog(next: MenuDialog) {
    setDeleteError(null)
    // After the menu has closed and handed focus back to its trigger — the dialog then takes it.
    window.setTimeout(() => setDialog(next), 0)
  }

  async function confirmDelete() {
    if (!period) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await deletePayrollPeriod(workspaceId, period.id)
      await refreshPayrollPeriods(workspaceId)
      toast.add({ type: "success", title: "Period deleted", description: period.name })
      setDialog(null)
      onDeleted?.(period.id)
    } catch (err) {
      setDeleteError(payrollErrorMessage(err, "deletePeriod", "Couldn't delete the period. Please try again."))
    } finally {
      setDeleting(false)
    }
  }

  const deletable = period?.status === "OPEN"

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <PeriodSelect
        id={id}
        workspaceId={workspaceId}
        value={value}
        onValueChange={onValueChange}
        canCreate={canWrite}
        ariaLabel="Payroll period"
        triggerClassName="min-w-48"
      />
      {canWrite && list.periods.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger
            ref={menuTriggerRef}
            render={<Button variant="outline" size="icon" aria-label="Period options" />}
          >
            <MoreHorizontal aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem onClick={() => openDialog("create")}>
              <Plus aria-hidden="true" />
              New period
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!period} onClick={() => openDialog("rename")}>
              <Pencil aria-hidden="true" />
              Rename period
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" disabled={!deletable} onClick={() => openDialog("delete")}>
              <Trash2 aria-hidden="true" />
              Delete period
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      <CreatePeriodDialog
        workspaceId={workspaceId}
        open={dialog === "create"}
        onOpenChange={(open) => setDialog(open ? "create" : null)}
        suggestedName={list.suggestedName}
        finalFocus={menuTriggerRef}
        onCreated={(created) => onValueChange(created.id)}
      />
      <RenamePeriodDialog
        workspaceId={workspaceId}
        period={period ?? null}
        open={dialog === "rename"}
        onOpenChange={(open) => setDialog(open ? "rename" : null)}
        onRenamed={(renamed) => onRenamed?.(renamed.id)}
        finalFocus={menuTriggerRef}
      />
      <Dialog open={dialog === "delete"} onOpenChange={(open) => !deleting && setDialog(open ? "delete" : null)}>
        <DialogContent className="w-[calc(100%-2rem)] sm:max-w-md" finalFocus={menuTriggerRef}>
          <DialogHeader>
            <DialogTitle>Delete {period?.name ?? "this period"}?</DialogTitle>
            <DialogDescription>
              Only an open period with no tasks, payments, adjustments or invoices can be deleted. This can&apos;t be
              undone.
            </DialogDescription>
          </DialogHeader>
          {deleteError && <FormAlert variant="error">{deleteError}</FormAlert>}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDialog(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={deleting}>
              {deleting ? "Deleting..." : "Delete period"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
