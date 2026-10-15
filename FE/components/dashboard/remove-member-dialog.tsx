"use client"

import { useEffect, useState } from "react"

import { removeMember } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { FormAlert } from "@/components/ui/form-alert"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import {
  UnpaidPayWarning,
  checkMemberUnpaidPay,
  type UnpaidPayCheck,
} from "@/components/dashboard/payroll/unpaid-pay-warning"

export interface MemberToRemove {
  userId: string
  name: string
}

/**
 * Remove member, confirmed (payroll period round C, contract §4.6): before the confirm, the member's Completed work not
 * paid yet is read (`GET …/members/{u}/unpaid-pay`) and, when there is some, the dialog says so — they will still be
 * paid from the period; removing is never refused because of it. A failed check doesn't block the removal either.
 */
export default function RemoveMemberDialog({
  workspaceId,
  workspaceName,
  member,
  onOpenChange,
  onRemoved,
}: {
  workspaceId: string
  workspaceName: string
  /** Who to remove; null = closed. */
  member: MemberToRemove | null
  onOpenChange: (open: boolean) => void
  onRemoved: (userId: string) => void
}) {
  // The check of which member — another member's answer is never shown for this one.
  const [check, setCheck] = useState<{ userId: string; result: UnpaidPayCheck } | null>(null)
  const [retryToken, setRetryToken] = useState(0)
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const userId = member?.userId ?? null

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    checkMemberUnpaidPay([{ id: workspaceId, name: workspaceName }], userId).then((result) => {
      if (!cancelled) setCheck({ userId, result })
    })
    return () => {
      cancelled = true
    }
  }, [workspaceId, workspaceName, userId, retryToken])

  const result = check && check.userId === userId ? check.result : null
  const checking = userId !== null && result === null

  function close(next: boolean) {
    if (next || removing) return
    setError(null)
    setCheck(null)
    onOpenChange(false)
  }

  async function confirm() {
    if (!member) return
    setRemoving(true)
    setError(null)
    try {
      const { data } = await removeMember(workspaceId, member.userId)
      const owed = data?.unpaidPay?.hasUnpaidPay ? data.unpaidPay.taskCount : 0
      toast.add({
        type: "success",
        title: `${member.name} removed`,
        description:
          owed > 0
            ? `Their ${owed} unpaid completed ${owed === 1 ? "task stays" : "tasks stay"} payable on the Salary page.`
            : undefined,
      })
      setCheck(null)
      onRemoved(member.userId)
      onOpenChange(false)
    } catch (err) {
      setError(apiErrorMessage(err, "Couldn't remove this member. Please try again."))
    } finally {
      setRemoving(false)
    }
  }

  return (
    <Dialog open={member !== null} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove {member?.name ?? "member"}?</DialogTitle>
          <DialogDescription>
            They lose access to {workspaceName}. The work they did stays where it is.
          </DialogDescription>
        </DialogHeader>

        {checking ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
            <Spinner className="size-4" />
            Checking unpaid pay...
          </p>
        ) : (
          result &&
          member && (
            <>
              <UnpaidPayWarning name={member.name} check={result} />
              {result.unchecked.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="self-start"
                  onClick={() => {
                    setCheck(null)
                    setRetryToken((t) => t + 1)
                  }}
                >
                  Check again
                </Button>
              )}
            </>
          )
        )}

        {error && <FormAlert variant="error">{error}</FormAlert>}

        <DialogFooter>
          <Button variant="ghost" disabled={removing} onClick={() => close(false)}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={checking || removing} onClick={() => void confirm()}>
            {removing && <Spinner className="size-3.5" />}
            {result && result.owed.length > 0 ? "Remove anyway" : "Remove member"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
