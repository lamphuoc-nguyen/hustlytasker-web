"use client"

import { useState } from "react"

import { createBillingProfile } from "@/lib/api"
import type { BillingProfileResponse } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"

import { invoiceErrorMessage } from "./invoice-errors"

const invoiceInputClass =
  "h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"

const EMPTY_PROFILE_DRAFT = {
  profileName: "",
  beneficiaryName: "",
  bankName: "",
  accountNumber: "",
  swiftCode: "",
  address: "",
}

/** Adds the first set of bank details an invoice can be issued against (Profile ADMIN). Moved from the old dialog. */
export function BillingProfileForm({
  workspaceId,
  onCreated,
}: {
  workspaceId: string
  onCreated: (profile: BillingProfileResponse) => void
}) {
  const [draft, setDraft] = useState(EMPTY_PROFILE_DRAFT)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const canSave = Boolean(
    draft.profileName.trim() && draft.beneficiaryName.trim() && draft.bankName.trim() && draft.accountNumber.trim()
  )

  async function save() {
    if (!canSave) return
    setSaving(true)
    setError(null)
    try {
      const { data } = await createBillingProfile(workspaceId, {
        profileName: draft.profileName.trim(),
        beneficiaryName: draft.beneficiaryName.trim(),
        bankName: draft.bankName.trim(),
        accountNumber: draft.accountNumber.trim(),
        swiftCode: draft.swiftCode.trim() || undefined,
        address: draft.address.trim() || undefined,
        isDefault: true,
      })
      onCreated(data)
    } catch (err) {
      setError(invoiceErrorMessage(err, "Couldn't save the bank details."))
    } finally {
      setSaving(false)
    }
  }

  function field(key: keyof typeof EMPTY_PROFILE_DRAFT, label: string, placeholder?: string) {
    return (
      <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
        {label}
        <input
          value={draft[key]}
          placeholder={placeholder}
          onChange={(e) => setDraft((prev) => ({ ...prev, [key]: e.target.value }))}
          className={invoiceInputClass}
        />
      </label>
    )
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <p className="text-sm text-foreground">
        Add the bank details invoices will show. You only need to do this once.
      </p>
      <div className="grid gap-2">
        {field("profileName", "Name", "e.g. Main USD account")}
        {field("beneficiaryName", "Beneficiary")}
        {field("bankName", "Bank")}
        {field("accountNumber", "Account number")}
        {field("swiftCode", "SWIFT (optional)")}
        {field("address", "Address (optional)")}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button size="sm" className="self-end" disabled={!canSave || saving} onClick={save}>
        {saving && <Spinner className="size-3.5" />}
        Save bank details
      </Button>
    </div>
  )
}
