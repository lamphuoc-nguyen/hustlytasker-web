"use client"

import { useEffect, useRef, useState } from "react"
import { Camera, Globe, MapPin } from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import { ApiError, getCurrentUser } from "@/lib/api"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import {
  TwitterXIcon,
  LinkedinIcon,
  GithubIcon,
} from "@/components/icons/brand-icons"

interface ProfileFormState {
  displayName: string
  username: string
  title: string
  bio: string
  location: string
  website: string
  twitter: string
  linkedin: string
  github: string
}

const emptyState: ProfileFormState = {
  displayName: "",
  username: "",
  title: "",
  bio: "",
  location: "",
  website: "",
  twitter: "",
  linkedin: "",
  github: "",
}

const inputClass =
  "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"

function Field({
  label,
  id,
  ...props
}: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
      </label>
      <input id={id} className={inputClass} {...props} />
    </div>
  )
}

export default function ProfileEditForm() {
  const [form, setForm] = useState(emptyState)
  const [avatarPreview, setAvatarPreview] = useState<string | undefined>()
  const [justSaved, setJustSaved] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let cancelled = false
    getCurrentUser()
      .then((res) => {
        if (cancelled) return
        setForm((prev) => ({
          ...prev,
          displayName: res.data.displayName,
          username: res.data.username,
        }))
        setAvatarPreview(res.data.avatarUrl || undefined)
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

  function update<K extends keyof ProfileFormState>(key: K, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  function handlePhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => setAvatarPreview(reader.result as string)
    reader.readAsDataURL(file)
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault()
    // There's no PATCH /api/v1/users/me yet — name/username are read-only
    // (sourced from GET /me), and bio/location/title/social links have no
    // backend field to persist to at all. This save is local-only until a
    // profile-update endpoint ships.
    setJustSaved(true)
    setTimeout(() => setJustSaved(false), 2000)
  }

  const isSafeWebsiteUrl = /^https?:\/\//i.test(form.website.trim())

  const socialLinks = [
    form.website && isSafeWebsiteUrl && { href: form.website, label: "Website", Icon: Globe },
    form.twitter && {
      href: `https://x.com/${form.twitter}`,
      label: "X (Twitter)",
      Icon: TwitterXIcon,
    },
    form.linkedin && {
      href: `https://linkedin.com/in/${form.linkedin}`,
      label: "LinkedIn",
      Icon: LinkedinIcon,
    },
    form.github && {
      href: `https://github.com/${form.github}`,
      label: "GitHub",
      Icon: GithubIcon,
    },
  ].filter(Boolean) as { href: string; label: string; Icon: typeof Globe }[]

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-heading text-2xl font-semibold text-foreground">
          Edit Profile
        </h1>
        <p className="text-sm text-muted-foreground">
          Update your profile information. Changes will be reflected in the
          preview.
        </p>
      </div>

      {error && <FormAlert variant="error">{error}</FormAlert>}
      {loading && <p className="text-sm text-muted-foreground">Loading your profile...</p>}

      <form onSubmit={handleSave} className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Basic Information</CardTitle>
              <CardDescription>Your public profile information</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <div className="flex items-center gap-4">
                <div className="relative">
                  <Avatar className="size-16">
                    <AvatarImage src={avatarPreview} alt={form.displayName} />
                    <AvatarFallback className="text-base">
                      {getInitials(form.displayName)}
                    </AvatarFallback>
                  </Avatar>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="Change photo"
                    className="absolute -right-0.5 -bottom-0.5 flex size-6 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-sm transition-colors hover:text-foreground"
                  >
                    <Camera className="size-3.5" />
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoChange}
                    className="hidden"
                  />
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">
                    Profile Photo
                  </p>
                  <p className="text-xs text-muted-foreground">
                    JPG, PNG or GIF. Max 2MB.
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Name"
                  id="profile-name"
                  value={form.displayName}
                  onChange={(e) => update("displayName", e.target.value)}
                  readOnly
                  title="Read-only — there's no endpoint to change this yet"
                />
                <Field
                  label="Username"
                  id="profile-username"
                  readOnly
                  title="Read-only — there's no endpoint to change this yet"
                  value={form.username}
                  onChange={(e) => update("username", e.target.value)}
                />
              </div>

              <Field
                label="Role / Title"
                id="profile-title"
                placeholder="e.g. Senior Software Engineer"
                value={form.title}
                onChange={(e) => update("title", e.target.value)}
              />

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="profile-bio"
                  className="text-sm font-medium text-foreground"
                >
                  Bio
                </label>
                <textarea
                  id="profile-bio"
                  rows={3}
                  value={form.bio}
                  onChange={(e) => update("bio", e.target.value)}
                  className={cn(inputClass, "h-auto resize-y py-2")}
                />
              </div>

              <Field
                label="Location"
                id="profile-location"
                placeholder="e.g. Seattle, WA"
                value={form.location}
                onChange={(e) => update("location", e.target.value)}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Links</CardTitle>
              <CardDescription>Your website and social links</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <Field
                label="Website"
                id="profile-website"
                placeholder="https://yoursite.dev"
                value={form.website}
                onChange={(e) => update("website", e.target.value)}
              />
              <div className="grid gap-4 sm:grid-cols-3">
                <Field
                  label="Twitter"
                  id="profile-twitter"
                  value={form.twitter}
                  onChange={(e) => update("twitter", e.target.value)}
                />
                <Field
                  label="LinkedIn"
                  id="profile-linkedin"
                  value={form.linkedin}
                  onChange={(e) => update("linkedin", e.target.value)}
                />
                <Field
                  label="GitHub"
                  id="profile-github"
                  value={form.github}
                  onChange={(e) => update("github", e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          <div className="flex items-center justify-end gap-3">
            {justSaved && (
              <span className="text-sm text-muted-foreground">Saved</span>
            )}
            <Button type="button" variant="outline">
              Cancel
            </Button>
            <Button type="submit">Save Changes</Button>
          </div>
        </div>

        <div className="flex flex-col gap-2 lg:sticky lg:top-[88px] lg:h-fit">
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Live Preview</CardTitle>
              <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                Public view
              </span>
            </CardHeader>
            <CardContent className="flex flex-col items-center gap-3 text-center">
              <Avatar className="size-20">
                <AvatarImage src={avatarPreview} alt={form.displayName} />
                <AvatarFallback className="text-lg">
                  {getInitials(form.displayName)}
                </AvatarFallback>
              </Avatar>
              <div>
                <p className="text-lg font-semibold text-foreground">
                  {form.displayName || "Your Name"}
                </p>
                <p className="text-sm text-muted-foreground">
                  @{form.username || "username"}
                </p>
              </div>
              {form.title && (
                <p className="text-sm text-foreground">{form.title}</p>
              )}
              {form.location && (
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  <MapPin className="size-3.5" />
                  {form.location}
                </p>
              )}

              {form.bio && (
                <>
                  <div className="h-px w-full bg-border" />
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {form.bio}
                  </p>
                </>
              )}

              {socialLinks.length > 0 && (
                <>
                  <div className="h-px w-full bg-border" />
                  <div className="flex items-center justify-center gap-4">
                    {socialLinks.map(({ href, label, Icon }) => (
                      <a
                        key={label}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={label}
                        className="text-muted-foreground transition-colors hover:text-foreground"
                      >
                        <Icon className="size-4.5" />
                      </a>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
          <p className="text-center text-xs text-muted-foreground">
            This is how your profile appears to others
          </p>
        </div>
      </form>
    </div>
  )
}
