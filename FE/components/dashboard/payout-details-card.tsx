"use client"

import { useEffect, useRef, useState } from "react"
import { QrCode } from "lucide-react"

import { uploadPaymentQr } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { publishCurrentUser, useCurrentUser } from "@/lib/hooks/use-current-user"
import { IMAGE_MAX_BYTES, UPLOAD_IMAGE_TYPES, UPLOAD_IMAGE_TYPES_LABEL, checkImageUpload } from "@/lib/image-upload"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"

/** How saving works — the card's tip; the edit form keeps the one instruction that explains a disabled Save. */
export const PAYOUT_SAVE_NOTE =
  "The image and both fields are saved together, so choose the QR image again even if only the bank details changed. An empty field clears that value."

const inputClass =
  "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"

export default function PayoutDetailsCard() {
  const { user, loading } = useCurrentUser()
  const [editing, setEditing] = useState(false)
  const [bankName, setBankName] = useState("")
  const [accountNum, setAccountNum] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Frees the local preview when it's replaced or the card goes away.
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  function startEditing() {
    setBankName(user?.paymentBankName ?? "")
    setAccountNum(user?.paymentAccountNum ?? "")
    setFile(null)
    setPreviewUrl(null)
    setError(null)
    setEditing(true)
  }

  function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0]
    // Reset so picking the same file again still fires onChange.
    e.target.value = ""
    if (!picked) return
    const problem = checkImageUpload(picked, IMAGE_MAX_BYTES.paymentQr)
    if (problem) {
      setError(problem)
      return
    }
    setError(null)
    setFile(picked)
    setPreviewUrl(URL.createObjectURL(picked))
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!file) {
      setError("Choose your QR image — bank details are saved together with it.")
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const res = await uploadPaymentQr(file, { bankName: bankName.trim(), accountNum: accountNum.trim() })
      publishCurrentUser(res.data)
      setEditing(false)
      setFile(null)
      setPreviewUrl(null)
      toast.add({ type: "success", title: "Payout details saved" })
    } catch (err) {
      // QA S5 (BUG-S5-007 family): English only — `err.message` is the backend's Vietnamese.
      setError(apiErrorMessage(err, "Couldn't save your payout details."))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-1.5">
          <CardTitle>Payout details</CardTitle>
          <HelpTip
            topic="Payout details"
            content={["The QR code and bank account you get paid to.", PAYOUT_SAVE_NOTE]}
          />
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {error && <FormAlert variant="error">{error}</FormAlert>}

        {editing ? (
          <form onSubmit={save} className="flex flex-col gap-4">
            <div className="flex items-start gap-4">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={submitting}
                aria-label="Choose QR image"
                className="flex size-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-dashed border-border bg-muted/40 text-muted-foreground transition-colors hover:border-ring hover:text-foreground"
              >
                {previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={previewUrl} alt="New QR code" className="size-full bg-white object-contain" />
                ) : (
                  <QrCode className="size-8" strokeWidth={1.5} />
                )}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept={UPLOAD_IMAGE_TYPES.join(",")}
                onChange={pickFile}
                className="hidden"
              />
              <div className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
                <div className="flex min-w-0 items-center gap-1.5">
                  <p className="min-w-0 truncate text-sm font-medium text-foreground">{file ? file.name : "QR image"}</p>
                  <HelpTip
                    topic="QR image"
                    content={`${UPLOAD_IMAGE_TYPES_LABEL}, up to 4 MB. Kept sharp and uncropped so it still scans.`}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-1 w-fit"
                  disabled={submitting}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {file ? "Choose another" : "Choose image"}
                </Button>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="payout-bank" className="text-sm font-medium text-foreground">
                  Bank name
                </label>
                <input
                  id="payout-bank"
                  className={inputClass}
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  disabled={submitting}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="payout-account" className="text-sm font-medium text-foreground">
                  Account number
                </label>
                <input
                  id="payout-account"
                  className={inputClass}
                  inputMode="numeric"
                  autoComplete="off"
                  value={accountNum}
                  onChange={(e) => setAccountNum(e.target.value)}
                  disabled={submitting}
                />
              </div>
            </div>

            {/* Why Save waits for an image: the one thing to act on here, so it stays in view. */}
            <p className="text-xs text-muted-foreground">
              Choose the QR image again, even if only the bank details changed.
            </p>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" disabled={submitting} onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting || !file}>
                {submitting && <Spinner className="size-3.5" />}
                Save payout details
              </Button>
            </div>
          </form>
        ) : loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : user?.paymentQrUrl || user?.paymentBankName || user?.paymentAccountNum ? (
          <div className="flex flex-wrap items-start gap-4">
            {user.paymentQrUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={user.paymentQrUrl}
                alt="Your payout QR code"
                className="size-28 shrink-0 rounded-lg border border-border bg-white object-contain"
              />
            )}
            <dl className="flex min-w-0 flex-1 flex-col gap-2 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Bank name</dt>
                <dd className="truncate text-foreground">{user.paymentBankName || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Account number</dt>
                <dd className="truncate font-mono text-foreground">{user.paymentAccountNum || "—"}</dd>
              </div>
            </dl>
            <Button variant="outline" size="sm" className="shrink-0" onClick={startEditing}>
              Update
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">No payout details yet.</p>
            <Button variant="outline" size="sm" disabled={!user} onClick={startEditing}>
              Add payout details
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
