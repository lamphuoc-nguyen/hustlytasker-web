"use client"

import { X } from "lucide-react"

import { HelpTip } from "@/components/ui/help-tip"
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { ClientContactsSection, clientContactsHelp } from "@/components/dashboard/client-contacts/client-contacts-section"
import type { ContactProjectOption } from "@/components/dashboard/client-contacts/client-contact-dialog"

/** The project page's "Client contacts" card opens this: the same directory as the brand sheet, scoped to the page. */
export function ClientContactsSheet({
  open,
  onOpenChange,
  workspaceId,
  clientId,
  folderId,
  pageName,
  brandName,
  projects,
  defaultProjectId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
  /** The brand, or the project the page shows. */
  clientId: number
  folderId?: string | null
  pageName: string
  brandName: string
  projects: ContactProjectOption[]
  /** The page's project (new contacts start scoped to it); null on the brand's page. */
  defaultProjectId: number | null
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent showCloseButton={false} className="flex h-full w-full flex-col gap-0 p-0 sm:max-w-md">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <SheetTitle className="font-heading text-lg font-semibold">Client contacts</SheetTitle>
              <HelpTip topic="Client contacts" content={clientContactsHelp(brandName)} />
            </div>
            <p className="truncate text-xs text-muted-foreground">{pageName}</p>
          </div>
          <SheetClose
            aria-label="Close"
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 outline-none"
          >
            <X className="size-4" />
          </SheetClose>
        </div>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-5">
          {open && (
            <ClientContactsSection
              workspaceId={workspaceId}
              clientId={clientId}
              folderId={folderId}
              brandName={brandName}
              projects={projects}
              defaultProjectId={defaultProjectId}
              framed={false}
            />
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
