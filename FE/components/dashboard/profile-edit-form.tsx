"use client"

import { useEffect, useRef, useState } from "react"
import { Camera } from "lucide-react"

import { getInitials } from "@/lib/utils"
import { IMAGE_MAX_BYTES, UPLOAD_IMAGE_TYPES, UPLOAD_IMAGE_TYPES_LABEL, checkImageUpload } from "@/lib/image-upload"
import { ApiError, getCurrentUser, updateMyProfile, uploadAvatar } from "@/lib/api"
import type { UserResponse } from "@/lib/api"
import { publishCurrentUser } from "@/lib/hooks/use-current-user"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Spinner } from "@/components/ui/spinner"

const NICKNAME_MAX = 100
const PHONE_MAX = 30

interface ProfileFormState {
  nickname: string
  phoneNumber: string
}

function formFromUser(user: UserResponse): ProfileFormState {
  return { nickname: user.nickname ?? "", phoneNumber: user.phoneNumber ?? "" }
}

const inputClass =
  "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 read-only:bg-muted/50 read-only:text-muted-foreground"

function Field({
  label,
  id,
  hint,
  ...props
}: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
      </label>
      <input id={id} className={inputClass} {...props} />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

export default function ProfileEditForm() {
  const [user, setUser] = useState<UserResponse | null>(null)
  const [form, setForm] = useState<ProfileFormState>({ nickname: "", phoneNumber: "" })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let cancelled = false
    getCurrentUser()
      .then((res) => {
        if (cancelled) return
        setUser(res.data)
        setForm(formFromUser(res.data))
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Failed to load your profile.")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  function applyUser(next: UserResponse) {
    setUser(next)
    publishCurrentUser(next)
  }

  async function handlePhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    // Reset so picking the same file again still fires onChange.
    e.target.value = ""
    if (!file) return
    const problem = checkImageUpload(file, IMAGE_MAX_BYTES.avatar)
    if (problem) {
      setError(problem)
      return
    }
    setError(null)
    setUploading(true)
    try {
      const res = await uploadAvatar(file)
      applyUser(res.data)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't upload your photo.")
    } finally {
      setUploading(false)
    }
  }

  const saved = user ? formFromUser(user) : { nickname: "", phoneNumber: "" }
  const dirty = form.nickname !== saved.nickname || form.phoneNumber !== saved.phoneNumber

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!user || !dirty) return
    setError(null)
    setSaving(true)
    try {
      // The endpoint overwrites both fields, so always send both.
      const res = await updateMyProfile({
        nickname: form.nickname.trim(),
        phoneNumber: form.phoneNumber.trim(),
      })
      applyUser(res.data)
      setForm(formFromUser(res.data))
      setJustSaved(true)
      setTimeout(() => setJustSaved(false), 2000)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save your profile.")
    } finally {
      setSaving(false)
    }
  }

  const name = user?.displayName || user?.username || ""

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-1.5">
        <h1 className="font-heading text-2xl font-semibold text-foreground">Edit Profile</h1>
        <HelpTip topic="Edit Profile" content="Update your photo, nickname and phone number." />
      </div>

      {error && <FormAlert variant="error">{error}</FormAlert>}
      {loading && <p className="text-sm text-muted-foreground">Loading your profile...</p>}

      <form onSubmit={handleSave} className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-1.5">
                <CardTitle>Basic Information</CardTitle>
                <HelpTip topic="Basic Information" content="How you appear to your team." />
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <div className="flex items-center gap-4">
                <div className="relative">
                  <Avatar className="size-16">
                    <AvatarImage src={user?.avatarUrl || undefined} alt={name} />
                    <AvatarFallback className="text-base">{getInitials(name)}</AvatarFallback>
                  </Avatar>
                  {uploading && (
                    <div className="absolute inset-0 flex items-center justify-center rounded-full bg-background/70">
                      <Spinner className="size-5" />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={!user || uploading}
                    title="Change photo"
                    aria-label="Change photo"
                    className="absolute -right-0.5 -bottom-0.5 flex size-6 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-sm transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
                  >
                    <Camera className="size-3.5" />
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={UPLOAD_IMAGE_TYPES.join(",")}
                    onChange={handlePhotoChange}
                    className="hidden"
                  />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-medium text-foreground">Profile Photo</p>
                    <HelpTip
                      topic="Profile Photo"
                      content={`${UPLOAD_IMAGE_TYPES_LABEL}, up to 10 MB. Cropped to a square.`}
                    />
                  </div>
                  {uploading && <p className="text-xs text-muted-foreground">Uploading...</p>}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Name"
                  id="profile-name"
                  value={user?.displayName ?? ""}
                  readOnly
                  title="Your name can't be changed here"
                />
                <Field
                  label="Username"
                  id="profile-username"
                  value={user?.username ?? ""}
                  readOnly
                  title="Your username can't be changed"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Nickname"
                  id="profile-nickname"
                  placeholder="What your team calls you"
                  maxLength={NICKNAME_MAX}
                  disabled={!user}
                  value={form.nickname}
                  onChange={(e) => setForm((prev) => ({ ...prev, nickname: e.target.value }))}
                />
                <Field
                  label="Phone number"
                  id="profile-phone"
                  type="tel"
                  autoComplete="tel"
                  maxLength={PHONE_MAX}
                  disabled={!user}
                  value={form.phoneNumber}
                  onChange={(e) => setForm((prev) => ({ ...prev, phoneNumber: e.target.value }))}
                />
              </div>
            </CardContent>
          </Card>

          <div className="flex items-center justify-end gap-3">
            {justSaved && <span className="text-sm text-muted-foreground">Saved</span>}
            <Button
              type="button"
              variant="outline"
              disabled={!dirty || saving}
              onClick={() => setForm(saved)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!dirty || saving}>
              {saving && <Spinner className="size-4" />}
              Save Changes
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-2 lg:sticky lg:top-[88px] lg:h-fit">
          <Card>
            <CardHeader>
              <CardTitle>Preview</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col items-center gap-3 text-center">
              <Avatar className="size-20">
                <AvatarImage src={user?.avatarUrl || undefined} alt={name} />
                <AvatarFallback className="text-lg">{getInitials(name)}</AvatarFallback>
              </Avatar>
              <div>
                <p className="text-lg font-semibold text-foreground">{name || "Your Name"}</p>
                <p className="text-sm text-muted-foreground">@{user?.username || "username"}</p>
                {form.nickname.trim() && (
                  <p className="mt-1 text-sm text-foreground">&ldquo;{form.nickname.trim()}&rdquo;</p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </form>
    </div>
  )
}
