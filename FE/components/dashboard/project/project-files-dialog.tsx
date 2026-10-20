"use client"
import FilesView from "@/components/dashboard/files-view"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
const FILES_HELP = "Source files and assets. Uploading here does not create tasks."
export function ProjectFilesDialog({ folderId, name, onClose }: { folderId: string | null; name: string; onClose: () => void }) {
  return <Dialog open={!!folderId} onOpenChange={open => { if (!open) onClose() }}>
    <DialogContent className="flex h-[94dvh] w-[96vw] max-w-none flex-col overflow-hidden p-4 sm:max-w-[96vw]">
      <DialogHeader><div className="flex items-center gap-1.5"><DialogTitle>{name} — Files</DialogTitle><HelpTip topic="Files" content={FILES_HELP} /></div>
        {/* Kept for aria-describedby — the dialog is still announced with it. */}
        <DialogDescription className="sr-only">{FILES_HELP}</DialogDescription></DialogHeader>
      <div className="min-h-0 flex-1 overflow-auto">{folderId && <FilesView key={folderId} embeddedRootId={folderId} />}</div>
    </DialogContent>
  </Dialog>
}
