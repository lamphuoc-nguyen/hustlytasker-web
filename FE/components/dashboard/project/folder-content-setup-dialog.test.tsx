import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { getFolderCopySource, previewFolderCopy, applyFolderCopy, activateFolder } from "@/lib/api"
import type { ProjectFolderResponse, CopyCatalog, CopyPreview, CopyResult } from "@/lib/api"
import { FolderContentSetupDialog, FolderPendingList, pendingFolders } from "./folder-content-setup-dialog"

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
    await screen.findByText("Prepared content stays hidden until you activate this sub project.")
    const calls = vi.mocked(applyFolderCopy).mock.calls
    expect(calls).toHaveLength(2)
    expect(calls[0]).toEqual(calls[1])
    expect(calls[0][2]).toMatchObject({ brief: true, assetIds: ["file-1"], versionMode: "ALL", linkIds: [], contactIds: [], pageIds: [] })
    expect(calls[0][3]).toBe("source-hash")
    expect(activateFolder).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Activate sub project" }))
    await waitFor(() => expect(activateFolder).toHaveBeenCalledWith("ws", "folder-a"))
    await screen.findByText("This sub project now uses its own content.")
  })
  it("does not offer activation or owner deactivation to a person with only a content edit grant", async () => {
    render(<FolderContentSetupDialog workspaceId="ws" folder={folder} canActivate={false} isOwner={false} onClose={vi.fn()} onChanged={vi.fn()} />)
    await screen.findByLabelText("Copy the project brief")
    expect(screen.queryByRole("button", { name: "Activate sub project" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Return to pending" })).not.toBeInTheDocument()
  })
})

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the instruction stays printed; how a copy behaves, what copying a contact
// brings, and what a pending folder is sit behind (?) tips.
describe("folder setup — help tips", () => {
  const COPY = "Copies are independent. Project content, task attachments and existing client links stay in place."
  const CONTACTS = "Contact details only. All notification channels start off; no invitations or access are copied."

  it("keeps the instruction printed and moves the copy rules into the title's (?)", async () => {
    render(<FolderContentSetupDialog workspaceId="ws" folder={folder} canActivate isOwner onClose={vi.fn()} onChanged={vi.fn()} />)
    await screen.findByLabelText("Copy the project brief")

    expect(screen.getByText("Choose what to copy from the project.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About sub project content" })).toHaveAccessibleDescription(COPY)
    // The dialog is still described by both sentences — the second only for screen readers.
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription(`Choose what to copy from the project. ${COPY}`)
    expect(screen.getByText(COPY, { selector: "span[hidden]" })).not.toBeVisible()
    expect(screen.getByText(COPY, { selector: ".sr-only" })).toBeInTheDocument()
  })

  it("puts what copying a contact brings in the Client contacts group's (?); the group keeps its own name", async () => {
    vi.mocked(getFolderCopySource).mockResolvedValue(envelope({
      ...catalog,
      contactsAllowed: true,
      source: { ...catalog.source, contacts: [{ id: "contact-1", name: "Mai Tran" }] },
    } as CopyCatalog))
    render(<FolderContentSetupDialog workspaceId="ws" folder={folder} canActivate isOwner onClose={vi.fn()} onChanged={vi.fn()} />)

    expect(await screen.findByRole("group", { name: "Client contacts" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "About Client contacts" })).toHaveAccessibleDescription(CONTACTS)
    expect(screen.getByText(CONTACTS)).not.toBeVisible()
    expect(screen.getByLabelText("Mai Tran")).toBeInTheDocument()
  })

  it("the list of folders waiting for setup explains itself behind its (?)", () => {
    const pending = [{ ...folder }, { id: "folder-b", name: "November videos", resourceMode: "INDEPENDENT" } as ProjectFolderResponse]
    render(<FolderPendingList workspaceId="ws" folders={pending} onSetUp={vi.fn()} onChanged={vi.fn()} />)
    const text = "These sub projects still show the project's shared content. Activate empty, or select content to copy first."

    expect(screen.getByRole("heading", { name: "Sub projects waiting for setup" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Sub projects waiting for setup" })).toHaveAccessibleDescription(text)
    expect(screen.getByText(text)).not.toBeVisible()
    expect(screen.getByLabelText("October videos")).toBeInTheDocument()
  })
})

// WP2.D — the list now sits inside the project page's "Setup (n)" panel: a 16 px section with no frame of its own, and
// no lime button (the page's one lime button is New Task). The setup dialog keeps one lime step at a time.
describe("folder setup — inside the project page's Setup panel (WP2.D)", () => {
  const limeButtons = () => [...document.querySelectorAll("button")].filter(button => button.className.split(/\s+/).includes("bg-primary"))
  const pending = [{ ...folder }, { id: "folder-b", name: "November videos", resourceMode: "INDEPENDENT" } as ProjectFolderResponse, { id: "folder-c", name: "Client revisions", resourceMode: "PENDING" } as ProjectFolderResponse]

  it("pendingFolders lists only the folders still showing the project's content", () => {
    expect(pendingFolders(pending).map(f => f.id)).toEqual(["folder-a", "folder-c"])
    expect(pendingFolders([])).toEqual([])
  })

  it("is a 16 px section without its own frame, and its bulk action is outline, not lime", () => {
    render(<FolderPendingList className="py-4" workspaceId="ws" folders={pending} onSetUp={vi.fn()} onChanged={vi.fn()} />)
    const section = screen.getByRole("region", { name: "Sub projects waiting for setup" })
    expect(section).toHaveClass("py-4")
    expect(section).not.toHaveClass("rounded-xl", "border")
    expect(screen.getByRole("heading", { name: "Sub projects waiting for setup" })).toHaveClass("type-section")
    expect(screen.getByRole("button", { name: "Activate selected empty (0)" })).toBeDisabled()
    expect(limeButtons()).toHaveLength(0)
  })

  it("names each Set up button by its folder", () => {
    const onSetUp = vi.fn()
    render(<FolderPendingList workspaceId="ws" folders={pending} onSetUp={onSetUp} onChanged={vi.fn()} />)
    fireEvent.click(screen.getByRole("button", { name: "Set up Client revisions" }))
    expect(onSetUp).toHaveBeenCalledWith(expect.objectContaining({ id: "folder-c" }))
    expect(screen.getByRole("button", { name: "Set up October videos" })).toBeInTheDocument()
  })

  it("the dialog shows one lime button at a time: Preview while content is picked, else Activate sub project", async () => {
    render(<FolderContentSetupDialog workspaceId="ws" folder={folder} canActivate isOwner onClose={vi.fn()} onChanged={vi.fn()} />)
    await screen.findByLabelText("Copy the project brief")
    // Nothing picked: Activate sub project is the step.
    expect(limeButtons().map(b => b.textContent)).toEqual(["Activate sub project"])
    fireEvent.click(screen.getByLabelText("Copy the project brief"))
    // Something picked: Preview is the step, Activate sub project steps back to outline.
    expect(limeButtons().map(b => b.textContent)).toEqual(["Preview 1 selected"])
    expect(screen.getByRole("button", { name: "Activate sub project" })).not.toHaveClass("bg-primary")
  })

  it("keeps one lime button when the project content can't be read: Retry loading is outline, Activate sub project is the step", async () => {
    vi.mocked(getFolderCopySource).mockRejectedValueOnce(new Error("offline"))
    render(<FolderContentSetupDialog workspaceId="ws" folder={folder} canActivate isOwner onClose={vi.fn()} onChanged={vi.fn()} />)
    const retry = await screen.findByRole("button", { name: "Retry loading" })
    expect(retry).not.toHaveClass("bg-primary")
    expect(limeButtons().map(b => b.textContent)).toEqual(["Activate sub project"])
    // Retry still reads the content again.
    fireEvent.click(retry)
    await screen.findByLabelText("Copy the project brief")
    expect(getFolderCopySource).toHaveBeenCalledTimes(2)
  })
})
