"use client"

import { useState } from "react"
import type { LucideIcon } from "lucide-react"
import { Check, Copy, LifeBuoy, Phone, ShieldCheck } from "lucide-react"

import { Button } from "@/components/ui/button"
import { PRIVACY_EMAIL, SUPPORT_EMAIL, SUPPORT_PHONE } from "@/lib/support"

interface Channel {
  icon: LucideIcon
  title: string
  desc: string
  value: string
  href: string
}

const CHANNELS: Channel[] = [
  {
    icon: LifeBuoy,
    title: "Support & billing",
    desc: "Account help, plans, payments and refunds.",
    value: SUPPORT_EMAIL,
    href: `mailto:${SUPPORT_EMAIL}`,
  },
  {
    icon: ShieldCheck,
    title: "Privacy",
    desc: "Requests about your personal data.",
    value: PRIVACY_EMAIL,
    href: `mailto:${PRIVACY_EMAIL}`,
  },
  ...(SUPPORT_PHONE
    ? [
        {
          icon: Phone,
          title: "Phone",
          desc: "Business hours, Vietnam time (GMT+7).",
          value: SUPPORT_PHONE,
          href: `tel:${SUPPORT_PHONE.replace(/[^+\d]/g, "")}`,
        },
      ]
    : []),
]

/** One card per way to reach us, each with the address in plain text, a copy button and an open-in-app link. */
export default function ContactCards() {
  const [copied, setCopied] = useState<string | null>(null)

  function copy(value: string) {
    navigator.clipboard.writeText(value).then(
      () => {
        setCopied(value)
        setTimeout(() => setCopied((current) => (current === value ? null : current)), 1800)
      },
      () => setCopied(null),
    )
  }

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      {CHANNELS.map(({ icon: Icon, title, desc, value, href }) => (
        <div key={value} className="flex flex-col rounded-2xl border border-border bg-card p-6">
          <span className="flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Icon className="size-5" aria-hidden />
          </span>
          <h2 className="mt-4 font-heading text-lg font-semibold text-foreground">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
          <p className="mt-4 break-all font-medium text-foreground select-all">{value}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => copy(value)}>
              {copied === value ? (
                <>
                  <Check className="size-3.5" aria-hidden />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="size-3.5" aria-hidden />
                  Copy
                </>
              )}
            </Button>
            <Button size="sm" nativeButton={false} render={<a href={href} />}>
              {href.startsWith("tel:") ? "Call" : "Open in mail app"}
            </Button>
          </div>
        </div>
      ))}
    </div>
  )
}
