import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { getFolderCopySource, previewFolderCopy, applyFolderCopy, activateFolder } from "@/lib/api"
import type { ProjectFolderResponse, CopyCatalog, CopyPreview, CopyResult } from "@/lib/api"
import { FolderContentSetupDialog } from "./folder-content-setup-dialog"

vi.mock("@/lib/api", () => ({ getFolderCopySource: vi.fn(), previewFolderCopy: vi.fn(), applyFolderCopy: vi.fn(), activateFolder: vi.fn(), activateEmptyFolders: vi.fn(), revertFolderCopy: vi.fn(), deactivateFolder: vi.fn() }))
const folder = { id: "folder-a", name: "October videos", resourceMode: "PENDING" } as ProjectFolderResponse
const catalog: CopyCatalog = { briefAllowed: true, filesAllowed: true, linksAllowed: false, pagesAllowed: false, contactsAllowed: false,
  source: { brief: null, links: [], pages: [], contacts: [], files: [{ id: "file-1", name: "Cut.mp4", mediaKind: "VIDEO", versions: 3, sizeBytes: 100, hash: "file-hash", ready: true }] } }
const preview: CopyPreview = { operationId: "preview", sourceHash: "source-hash", items: [{ section: "BRIEF", sourceId: "12", targetId: null, outcome: "COPY" }, { section: "FILES", sourceId: "file-1", targetId: null, outcome: "COPY" }] }
const copied: CopyResult = { ...preview, operationId: "copied", status: "APPLIED", items: preview.items.map(item => ({ ...item, targetId: "new-" + item.sourceId, outcome: "COPIED" })) }
const envelope = <T,>(data: T) => ({ code: 200, message: "OK", data })
beforeEach(() => { vi.resetAllMocks(); vi.mocked(getFolderCopySource).mockResolvedValue(envelope(catalog)); vi.mocked(previewFolderCopy).mockResolvedValue(envelope(preview)); vi.mocked(activateFolder).mockResolvedValue(envelope(null)) })
describe("folder setup", () => {
  it("previews selected content/version mode and reuses the same copy key after a lost response", async () => {
    const changed = vi.fn()
    vi.mocked(applyFolderCopy).mockRejectedValueOnce(new Error("Network interrupted")).mockResolvedValueOnce(envelope(copied))
    render(<FolderContentSetupDialog workspaceId="ws" folder={folder} canActivate isOwner onClose={vi.fn()} onChanged={changed} />)
    fireEvent.click(await screen.findByLabelText("Copy the project brief"))
    fireEvent.click(screen.getByLabelText("Cut.mp4 · 3 versions"))
    fireEvent.change(screen.getByLabelText("Versions"), { target: { value: "ALL" } })
    fireEvent.click(screen.getByRole("button", { name: "Preview 2 selected" }))
    fireEvent.click(await screen.findByRole("button", { name: "Copy selected content" }))
    await screen.findByRole("alert")
    fireEvent.click(screen.getByRole("button", { name: "Copy selected content" }))
    await screen.findByText("Prepared content stays hidden until you activate this folder.")
    const calls = vi.mocked(applyFolderCopy).mock.calls
    expect(calls).toHaveLength(2)
    expect(calls[0]).toEqual(calls[1])
    expect(calls[0][2]).toMatchObject({ brief: true, assetIds: ["file-1"], versionMode: "ALL", linkIds: [], contactIds: [], pageIds: [] })
    expect(calls[0][3]).toBe("source-hash")
    expect(activateFolder).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Activate folder" }))
    await waitFor(() => expect(activateFolder).toHaveBeenCalledWith("ws", "folder-a"))
    await screen.findByText("This folder now uses its own content.")
  })
  it("does not offer activation or owner deactivation to a person with only a content edit grant", async () => {
    render(<FolderContentSetupDialog workspaceId="ws" folder={folder} canActivate={false} isOwner={false} onClose={vi.fn()} onChanged={vi.fn()} />)
    await screen.findByLabelText("Copy the project brief")
    expect(screen.queryByRole("button", { name: "Activate folder" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Return to pending" })).not.toBeInTheDocument()
  })
})
