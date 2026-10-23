"use client"

import { useState } from "react"
import { Plus } from "lucide-react"

import {
  ApiError,
  createBillingProfile,
  deleteBillingProfile,
  getBillingProfiles,
  updateBillingProfile,
} from "@/lib/api"
import type { BillingProfileRequest, BillingProfileResponse } from "@/lib/api"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { HelpTip } from "@/components/ui/help-tip"
import { Spinner } from "@/components/ui/spinner"

const inputClass =
  "h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"

interface Draft {
  profileName: string
  beneficiaryName: string
  bankName: string
  accountNumber: string
  swiftCode: string
  address: string
  currency: string
  isDefault: boolean
}

const EMPTY_DRAFT: Draft = {
  profileName: "",
  beneficiaryName: "",
  bankName: "",
  accountNumber: "",
  swiftCode: "",
  address: "",
  currency: "",
  isDefault: false,
}

function draftFrom(profile: BillingProfileResponse): Draft {
  return {
    profileName: profile.profileName,
    beneficiaryName: profile.beneficiaryName,
    bankName: profile.bankName,
    accountNumber: profile.accountNumber,
    swiftCode: profile.swiftCode ?? "",
    address: profile.address ?? "",
    currency: profile.currency ?? "",
    isDefault: profile.isDefault,
  }
}

function toRequest(draft: Draft): BillingProfileRequest {
  return {
    profileName: draft.profileName.trim(),
    beneficiaryName: draft.beneficiaryName.trim(),
    bankName: draft.bankName.trim(),
    accountNumber: draft.accountNumber.trim(),
    swiftCode: draft.swiftCode.trim() || undefined,
    address: draft.address.trim() || undefined,
    currency: draft.currency.trim() || undefined,
    isDefault: draft.isDefault,
  }
}

function describe(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback
  if (err.status === 429) return "Too many changes in a short time. Try again in a minute."
  if (err.code === 1209) return "Those bank details no longer exist."
  if (err.code === 1270) return "Your plan is in its grace period, so changes are paused until payment goes through."
  if (err.code === 1271) return "Your plan has lapsed. Renew it in Plans & Billing to make changes."
  return err.message || fallback
}

/** Every set of bank details invoices can print: add, edit, pick the default, delete. Team ADMIN for changes. */
export default function BillingProfilesManager({
  workspaceId,
  profiles,
  onChange,
  onDone,
}: {
  workspaceId: string
  profiles: BillingProfileResponse[]
  onChange: (profiles: BillingProfileResponse[]) => void
  onDone: () => void
}) {
  const [editingId, setEditingId] = useState<string | "new" | null>(null)
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const canSave = Boolean(
    draft.profileName.trim() && draft.beneficiaryName.trim() && draft.bankName.trim() && draft.accountNumber.trim()
  )

  // The server decides what "default" means across the set, so re-read the list after every change.
  async function run(id: string, action: () => Promise<unknown>, fallback: string) {
    setBusyId(id)
    setError(null)
    try {
      await action()
      const { data } = await getBillingProfiles(workspaceId)
      onChange(data)
      return true
    } catch (err) {
      setError(describe(err, fallback))
      return false
    } finally {
      setBusyId(null)
    }
  }

  async function save() {
    if (!canSave || !editingId) return
    const payload = toRequest(draft)
    const ok = await run(
      editingId,
      () =>
        editingId === "new"
          ? createBillingProfile(workspaceId, payload)
          : updateBillingProfile(workspaceId, editingId, payload),
      "Couldn't save the bank details."
    )
    if (ok) setEditingId(null)
  }

  function field(key: Exclude<keyof Draft, "isDefault">, label: string, placeholder?: string) {
    return (
      <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
        {label}
        <input
          value={draft[key]}
          placeholder={placeholder}
          onChange={(e) => setDraft((prev) => ({ ...prev, [key]: e.target.value }))}
          disabled={busyId !== null}
          className={inputClass}
        />
      </label>
    )
  }

  const form = (
    <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        {field("profileName", "Name", "e.g. Main USD account")}
        {field("beneficiaryName", "Beneficiary")}
        {field("bankName", "Bank")}
        {field("accountNumber", "Account number")}
        {field("swiftCode", "SWIFT (optional)")}
        {field("currency", "Currency (optional)", "$")}
        <div className="sm:col-span-2">{field("address", "Address (optional)")}</div>
      </div>
      <label className="flex items-center gap-2 text-sm text-foreground">
        <Checkbox
          checked={draft.isDefault}
          onCheckedChange={(checked) => setDraft((prev) => ({ ...prev, isDefault: checked }))}
          disabled={busyId !== null}
        />
        Use by default for new invoices
      </label>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" disabled={busyId !== null} onClick={() => setEditingId(null)}>
          Cancel
        </Button>
        <Button size="sm" disabled={!canSave || busyId !== null} onClick={() => void save()}>
          {busyId === editingId && <Spinner className="size-3.5" />}
          Save
        </Button>
      </div>
    </div>
  )

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <p className="text-sm font-medium text-foreground">Bank details</p>
          <HelpTip topic="Bank details" content="Invoices already issued keep the bank details they were created with." />
        </div>
        <Button variant="outline" size="sm" disabled={busyId !== null} onClick={onDone}>
          Done
        </Button>
      </div>

      <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
        {profiles.map((profile) =>
          editingId === profile.id ? (
            <div key={profile.id} className="p-2">
              {form}
            </div>
          ) : (
            <div key={profile.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                  <span className="truncate">{profile.profileName}</span>
                  {profile.isDefault && (
                    <Badge variant="secondary" size="sm">
                      Default
                    </Badge>
                  )}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {profile.bankName} · {profile.accountNumber} · {profile.beneficiaryName}
                </p>
              </div>
              {confirmDeleteId === profile.id ? (
                <div className="flex items-center gap-1.5">
                  <Button variant="ghost" size="sm" disabled={busyId !== null} onClick={() => setConfirmDeleteId(null)}>
                    Cancel
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={busyId !== null}
                    onClick={() =>
                      void run(profile.id, () => deleteBillingProfile(workspaceId, profile.id), "Couldn't delete these bank details.").then(
                        () => setConfirmDeleteId(null)
                      )
                    }
                  >
                    {busyId === profile.id && <Spinner className="size-3.5" />}
                    Delete
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-1">
                  {!profile.isDefault && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busyId !== null}
                      onClick={() =>
                        void run(
                          profile.id,
                          () => updateBillingProfile(workspaceId, profile.id, toRequest({ ...draftFrom(profile), isDefault: true })),
                          "Couldn't make these the default."
                        )
                      }
                    >
                      Make default
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busyId !== null}
                    onClick={() => {
                      setDraft(draftFrom(profile))
                      setEditingId(profile.id)
                      setConfirmDeleteId(null)
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="hover:text-destructive"
                    disabled={busyId !== null}
                    onClick={() => {
                      setConfirmDeleteId(profile.id)
                      setEditingId(null)
                    }}
                  >
                    Delete
                  </Button>
                </div>
              )}
            </div>
          )
        )}
      </div>

      {editingId === "new" ? (
        form
      ) : (
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5 self-start"
          disabled={busyId !== null}
          onClick={() => {
            setDraft(EMPTY_DRAFT)
            setEditingId("new")
            setConfirmDeleteId(null)
          }}
        >
          <Plus className="size-3.5" />
          Add bank details
        </Button>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  )
}
