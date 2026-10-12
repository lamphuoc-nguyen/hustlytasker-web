import type { HqPerson } from "@/lib/api"
import { getInitials } from "@/lib/utils"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"

/** A small avatar for an HQ author/assignee — "?" for an account that's gone. */
export default function HqPersonAvatar({ person, title }: { person: HqPerson | null; title?: string }) {
  return (
    <Avatar size="sm" title={title}>
      {person?.avatarUrl && <AvatarImage src={person.avatarUrl} alt="" />}
      <AvatarFallback>{getInitials(person?.name ?? "?")}</AvatarFallback>
    </Avatar>
  )
}
