import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import ResourceSlotEditor from "./resource-slot-editor"
import { uploadResourceFile } from "@/lib/resource-upload"
vi.mock("@/lib/resource-upload", () => ({ uploadResourceFile: vi.fn() }))
vi.mock("@/components/dashboard/project/raw-files-picker", () => ({ default: () => null, readRawLink: vi.fn() }))
beforeEach(() => vi.mocked(uploadResourceFile).mockReset())
describe("resource field", () => {
  it.each(["Cảnh quay mở đầu — lấy từ thư mục khách gửi", "drive.google.com/folder/example", "https://example.com/broll", "javascript:alert(1)"])("accepts typed content without URL validation: %s", async content => {
    const add = vi.fn().mockResolvedValue(undefined)
    render(<ResourceSlotEditor slot="BROLLS" label="B-rolls" items={[]} workspaceId="ws" canEdit onAdd={add} onRemove={vi.fn()} />)
    fireEvent.change(screen.getByRole("textbox", { name: "B-rolls text or link" }), { target: { value: `  ${content}  ` } })
    fireEvent.click(screen.getByRole("button", { name: "Add" }))
    await waitFor(() => expect(add).toHaveBeenCalledWith({ slot: "BROLLS", kind: "URL", url: content }))
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })
  it("renders free text literally and only makes web URLs or authorized Storage paths clickable", () => {
    const values = ["Nội dung tự do", "drive.google.com/folder/example", "javascript:alert(1)", "<img src=x onerror=alert(1)>", "https://example.com/broll"]
    render(<ResourceSlotEditor slot="BROLLS" label="B-rolls" items={[
      ...values.map(url => ({ slot: "BROLLS" as const, kind: "URL" as const, url })),
      { slot: "BROLLS", kind: "LIBRARY_FOLDER", url: "/dashboard/files?folder=example", label: "Storage folder" },
    ]} workspaceId="ws" canEdit={false} onAdd={vi.fn()} onRemove={vi.fn()} />)
    values.forEach(value => expect(screen.getByText(value)).toBeInTheDocument())
    expect(screen.getAllByRole("link")).toHaveLength(2)
    expect(screen.getByRole("link", { name: "https://example.com/broll" })).toHaveAttribute("href", "https://example.com/broll")
    expect(screen.getByRole("link", { name: "Storage folder" })).toHaveAttribute("href", expect.stringContaining("/dashboard/files?folder=example"))
    expect(document.querySelector("img")).toBeNull()
  })
  it("does not add a blank item through Enter", () => {
    const add = vi.fn()
    render(<ResourceSlotEditor slot="BROLLS" label="B-rolls" items={[]} workspaceId="ws" canEdit onAdd={add} onRemove={vi.fn()} />)
    const input = screen.getByRole("textbox", { name: "B-rolls text or link" })
    fireEvent.change(input, { target: { value: "   " } })
    fireEvent.keyDown(input, { key: "Enter" })
    expect(add).not.toHaveBeenCalled()
  })
  it("retries the same file with the same idempotency key and attaches only a completed upload", async () => {
    vi.mocked(uploadResourceFile).mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce({ id: "blob", fileName: "brief.pdf", contentType: "application/pdf", sizeBytes: 4 })
    const add = vi.fn().mockResolvedValue(undefined)
    render(<ResourceSlotEditor slot="SUBMISSION_FOLDER" label="Submission folder" items={[]} workspaceId="ws" canEdit onAdd={add} onRemove={vi.fn()} />)
    fireEvent.change(screen.getByLabelText("Upload Submission folder"), { target: { files: [new File(["test"], "brief.pdf")] } })
    await screen.findByRole("button", { name: "Retry" })
    expect(add).not.toHaveBeenCalled()
    const key = vi.mocked(uploadResourceFile).mock.calls[0][0].idempotencyKey
    fireEvent.click(screen.getByRole("button", { name: "Retry" }))
    await waitFor(() => expect(add).toHaveBeenCalledWith({ slot: "SUBMISSION_FOLDER", kind: "FILE", resourceFileId: "blob", label: "brief.pdf" }))
    expect(vi.mocked(uploadResourceFile).mock.calls[1][0].idempotencyKey).toBe(key)
  })
  it("a read-only field exposes no upload, remove or editable link control", () => {
    render(<ResourceSlotEditor slot="RAW_FOOTAGE" label="Raw footage" items={[{ slot: "RAW_FOOTAGE", kind: "LIBRARY_ASSET", libraryAssetId: "hidden", available: false }]} workspaceId="ws" canEdit={false} onAdd={vi.fn()} onRemove={vi.fn()} />)
    expect(screen.getByText("Unavailable")).toBeInTheDocument()
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /upload|remove|add link/i })).not.toBeInTheDocument()
  })
  it("uploads a bulk attachment once at workspace scope so each selected task can reference it", async () => {
    vi.mocked(uploadResourceFile).mockResolvedValue({ id: "shared", fileName: "brief.pdf", contentType: "application/pdf", sizeBytes: 4 })
    const add = vi.fn().mockResolvedValue(undefined)
    render(<ResourceSlotEditor slot="REFERENCES" label="References" items={[]} workspaceId="ws" taskId="first" sharedUpload canEdit onAdd={add} onRemove={vi.fn()} />)
    fireEvent.change(screen.getByLabelText("Upload References"), { target: { files: [new File(["test"], "brief.pdf")] } })
    await waitFor(() => expect(add).toHaveBeenCalledWith({ slot: "REFERENCES", kind: "FILE", resourceFileId: "shared", label: "brief.pdf" }))
    expect(uploadResourceFile).toHaveBeenCalledTimes(1)
    expect(vi.mocked(uploadResourceFile).mock.calls[0][0]).toMatchObject({ workspaceId: "ws", taskId: undefined })
  })
})

describe("resource card — description behind the title's (?)", () => {
  it("an editor's empty card shows its state, and how to fill it waits behind the (?)", () => {
    render(<ResourceSlotEditor slot="BROLLS" label="B-rolls" items={[]} workspaceId="ws" canEdit onAdd={vi.fn()} onRemove={vi.fn()} />)
    expect(screen.getByRole("heading", { name: "B-rolls" })).toBeVisible()
    expect(screen.getByText("Nothing added yet.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About B-rolls" })).toHaveAccessibleDescription("Add text, paste a link or drop files here.")
    expect(screen.getByText("Add text, paste a link or drop files here.")).not.toBeVisible()
    // The (?) adds nothing and opens no picker.
    fireEvent.click(screen.getByRole("button", { name: "About B-rolls" }))
    expect(screen.getByText("Nothing added yet.")).toBeVisible()
  })

  it("a reader's card has no (?) — there is nothing for them to fill — and keeps its dash", () => {
    render(<ResourceSlotEditor slot="BROLLS" label="B-rolls" items={[]} workspaceId="ws" canEdit={false} onAdd={vi.fn()} onRemove={vi.fn()} />)
    expect(screen.getByText("—")).toBeVisible()
    expect(screen.queryByRole("button", { name: "About B-rolls" })).not.toBeInTheDocument()
  })
})
