import { Hash, Mail, MessageCircle, type LucideIcon } from "lucide-react"

import type { ClientContactChannel } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { CHANNEL_LABELS } from "@/components/dashboard/client-contacts/contact-form"

export const CHANNEL_ICONS: Record<ClientContactChannel, LucideIcon> = {
  EMAIL: Mail,
  WHATSAPP: MessageCircle,
  SLACK: Hash,
}

/** The channels a contact hears on, as small labelled badges; "No channels on" when there are none. */
export function ChannelBadges({
  channels,
  className,
}: {
  channels: ClientContactChannel[]
  className?: string
}) {
  if (channels.length === 0) {
    return <span className={cn("text-xs text-muted-foreground", className)}>No channels on</span>
  }
  return (
    <span className={cn("flex flex-wrap items-center gap-1", className)}>
      {channels.map((channel) => {
        const Icon = CHANNEL_ICONS[channel]
        return (
          <Badge key={channel} variant="outline" size="sm" className="gap-1">
            <Icon aria-hidden="true" />
            {CHANNEL_LABELS[channel]}
          </Badge>
        )
      })}
    </span>
  )
}
