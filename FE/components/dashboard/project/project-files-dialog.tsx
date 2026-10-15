"use client"
import FilesView from "@/components/dashboard/files-view"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
export function ProjectFilesDialog({ folderId, name, onClose }: { folderId: string | null; name: string; onClose: () => void }) {
  return <Dialog open={!!folderId} onOpenChange={open => { if (!open) onClose() }}>
    <DialogContent className="flex h-[94dvh] w-[96vw] max-w-none flex-col overflow-hidden p-4 sm:max-w-[96vw]">
      <DialogHeader><DialogTitle>{name} — Files</DialogTitle><DialogDescription>Source files and assets. Uploading here does not create tasks.</DialogDescription></DialogHeader>
      <div className="min-h-0 flex-1 overflow-auto">{folderId && <FilesView key={folderId} embeddedRootId={folderId} />}</div>
    </DialogContent>
  </Dialog>
}
