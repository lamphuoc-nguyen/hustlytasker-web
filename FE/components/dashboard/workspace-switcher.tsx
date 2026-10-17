"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Building2, Check, ChevronDown, Plus } from "lucide-react"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

/** The prominent workspace picker switches teams; month folders belong in the Projects tree. */
export default function WorkspaceSwitcher({ onCreateWorkspace }: { onCreateWorkspace?: () => void }) {
  const { profile, profiles, selectTeam, loading } = useActiveWorkspace()
  const router = useRouter()
  const [switching, setSwitching] = useState(false)
  async function choose(profileId: string) {
    if (switching || profile?.id === profileId) return
    setSwitching(true)
    try {
      await selectTeam(profileId)
      router.push("/dashboard/tasks")
    } catch (error) {
      toast.add({ type: "error", title: "Couldn't switch workspace",
        description: error instanceof Error ? error.message : undefined })
    } finally { setSwitching(false) }
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="sm" className="min-w-0 shrink-0 gap-2 px-2 font-semibold"
        aria-label={`Switch workspace${profile ? `: ${profile.name}` : ""}`} disabled={switching || loading} />}>
        <Building2 className="size-4 shrink-0 text-muted-foreground" />
        <span className="max-w-44 truncate">{switching ? "Switching…" : profile?.name ?? "Choose workspace"}</span>
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
          {profiles.map((team) => (
            <DropdownMenuItem key={team.id} onClick={() => void choose(team.id)} disabled={switching}>
              <Building2 aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{team.name}</span>
              {profile?.id === team.id && <Check className="size-4" aria-hidden="true" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        {onCreateWorkspace && <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onCreateWorkspace}><Plus aria-hidden="true" />Create workspace</DropdownMenuItem>
        </>}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
