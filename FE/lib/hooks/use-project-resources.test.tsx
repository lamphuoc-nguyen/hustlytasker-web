import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"
import { getClientBrief, getClientLinks, getClientPages, getFolderResources, type FolderResources } from "@/lib/api"
import { useProjectResources } from "./use-project-resources"
vi.mock("@/lib/api", () => ({ getClientBrief: vi.fn(), getClientLinks: vi.fn(), getClientPages: vi.fn(), getFolderResources: vi.fn() }))
const folder = (id: string, mode: "INDEPENDENT" | "PENDING" = "INDEPENDENT"): FolderResources => ({
  projectFolderId: id, clientId: 1, mode, brief: { clientId: 1, brief: null, revision: 0, updatedAt: null, updatedById: null },
  links: [], pages: [], contacts: [], contactsVisible: false, storageRootId: null, parentReadable: true,
  briefVisible: true, linksVisible: true, pagesVisible: true, filesVisible: true,
})
const response = (data: FolderResources) => ({ code: 200, message: "OK", data })
function deferred() {
  let resolve!: (v: ReturnType<typeof response>) => void
  const promise = new Promise<ReturnType<typeof response>>(r => { resolve = r })
  return { promise, resolve }
}
beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getClientBrief).mockResolvedValue({ code: 200, message: "OK", data: { clientId: 1, brief: "Parent", revision: 0, updatedAt: null, updatedById: null } })
  vi.mocked(getClientLinks).mockResolvedValue({ code: 200, message: "OK", data: [] })
  vi.mocked(getClientPages).mockResolvedValue({ code: 200, message: "OK", data: [] })
})
it("never falls back to a parent for an active empty folder", async () => {
  vi.mocked(getFolderResources).mockResolvedValue(response(folder("active")))
  const { result } = renderHook(() => useProjectResources("ws", 1, "active", "access"))
  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(result.current.brief?.brief).toBeNull()
  expect(getClientBrief).not.toHaveBeenCalled(); expect(getClientLinks).not.toHaveBeenCalled(); expect(getClientPages).not.toHaveBeenCalled()
})
it("only pending folders read the parent's explicitly readable sections", async () => {
  vi.mocked(getFolderResources).mockResolvedValue(response({ ...folder("pending", "PENDING"), linksVisible: false, pagesVisible: false }))
  const { result } = renderHook(() => useProjectResources("ws", 1, "pending", "access"))
  await waitFor(() => expect(result.current.brief?.brief).toBe("Parent"))
  expect(getClientLinks).not.toHaveBeenCalled(); expect(getClientPages).not.toHaveBeenCalled()
})
it("hides the previous folder immediately and ignores delayed replies", async () => {
  const old = deferred(), next = deferred()
  vi.mocked(getFolderResources).mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise)
  const { result, rerender } = renderHook(({ id }) => useProjectResources("ws", 1, id, "access"), { initialProps: { id: "old" } })
  rerender({ id: "next" }); expect(result.current.folder).toBeNull()
  await act(async () => next.resolve(response(folder("next"))))
  await act(async () => old.resolve(response(folder("old"))))
  expect(result.current.folder?.projectFolderId).toBe("next")
})
it("an autosave finishing in an old workspace cannot replace the current brief", async () => {
  vi.mocked(getFolderResources).mockImplementation(async (_ws, id) => response(folder(id)))
  const { result, rerender } = renderHook(({ ws, id }) => useProjectResources(ws, 1, id, "access"), { initialProps: { ws: "one", id: "a" } })
  await waitFor(() => expect(result.current.loading).toBe(false))
  const oldSave = result.current.setBrief
  rerender({ ws: "two", id: "b" }); await waitFor(() => expect(result.current.folder?.projectFolderId).toBe("b"))
  act(() => oldSave({ clientId: 1, brief: "Old private brief", revision: 1, updatedAt: null, updatedById: null }))
  expect(result.current.brief?.brief).toBeNull()
})
it("clears content on permission changes and reload before requesting again", async () => {
  const pending = deferred()
  vi.mocked(getFolderResources).mockResolvedValueOnce(response(folder("f"))).mockReturnValue(pending.promise)
  const { result, rerender } = renderHook(({ access }) => useProjectResources("ws", 1, "f", access), { initialProps: { access: "allowed" } })
  await waitFor(() => expect(result.current.folder).not.toBeNull())
  rerender({ access: "revoked" }); expect(result.current.folder).toBeNull(); expect(result.current.loading).toBe(true)
  await act(async () => pending.resolve(response({ ...folder("f"), briefVisible: false, brief: null })))
  act(() => result.current.reload()); expect(result.current.folder).toBeNull()
})
it("an unavailable folder shows an error and does not fetch parent content", async () => {
  vi.mocked(getFolderResources).mockRejectedValue(new Error("denied"))
  const { result } = renderHook(() => useProjectResources("ws", 1, "missing", "access"))
  await waitFor(() => expect(result.current.error).not.toBeNull())
  expect(getClientBrief).not.toHaveBeenCalled(); expect(result.current.folder).toBeNull()
})
