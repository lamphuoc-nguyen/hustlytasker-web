import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { createClient } from "@/lib/api"
import type { ApiResponse, BrandFolderResponse, ClientResponse } from "@/lib/api"
import type { ClientNode } from "@/lib/hooks/use-client-tree"
import ProjectTreePanel from "@/components/dashboard/project-tree-panel"

// Video review R1 (V07) — "New brand" from a brand folder's menu makes the brand IN that folder (folder A into A, B into
// B), in the create request itself; the tree's global "+ › Brand" makes it at the root. The folder is the one whose menu
// was used, never "the folder on screen".

const push = vi.fn()
const selectFolder = vi.fn()
let selectedFolderId: string | null = "ws-1"
vi.mock("next/navigation", () => ({
  usePathname: () => selectedFolderId ? `/dashboard/folders/${selectedFolderId}` : "/dashboard/tasks",
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({ workspaceId: "ws-1", selectedFolderId,
    profile: { id: "p1", name: "Team A", role: "OWNER" }, selectFolder, addWorkspace: vi.fn(),
    profileFolders: [
      { id: "ws-1", name: "October/2026", profileId: "p1", myRole: "OWNER" },
      { id: "ws-2", name: "September/2026", profileId: "p1", myRole: "MEMBER" },
    ],
  }),
}))

const FOLDERS: BrandFolderResponse[] = [
  { id: "folder-a", name: "Folder A", position: 0 },
  { id: "folder-b", name: "Folder B", position: 1 },
]
const reload = vi.fn()
// The brands in the tree — none unless a test puts some in.
const tree = vi.hoisted(() => ({ roots: [] as unknown[] }))

vi.mock("@/lib/hooks/use-client-tree", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/use-client-tree")>()
  return {
    ...actual,
    useClientTree: () => ({
      roots: tree.roots,
      clients: [],
      byId: new Map((tree.roots as ClientNode[]).map((node) => [node.id, node])),
      loading: false,
      error: null,
      enabled: true,
      canManage: true,
      reload,
      applyUpdate: vi.fn(),
      brandFolders: FOLDERS,
      reloadBrandFolders: vi.fn(),
      brandFoldersLoaded: true,
      foldersByClient: new Map(),
      reloadFolders: vi.fn(),
      foldersLoaded: true,
      activeFolderId: null,
      setActiveFolderId: vi.fn(),
    }),
  }
})

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, createClient: vi.fn() }
})

function created(id: number, name: string, brandFolderId: string | null): ApiResponse<ClientResponse> {
  return { code: 200, message: "OK", data: { id, name, parentId: null, brandFolderId } as ClientResponse }
}

/** Fills the brand form and creates it (a client brand: skip the approver step). */
async function createBrandNamed(name: string) {
  fireEvent.change(await screen.findByLabelText("Brand Name *"), { target: { value: name } })
  fireEvent.click(screen.getByRole("button", { name: "Next" }))
  fireEvent.click(await screen.findByRole("button", { name: "Skip for now" }))
}

async function newBrandFromFolderMenu(folderName: string) {
  fireEvent.click(screen.getByRole("button", { name: `${folderName} actions` }))
  fireEvent.click(await screen.findByRole("menuitem", { name: "New brand" }))
}

describe("ProjectTreePanel — New brand keeps the folder it was made from (V07)", () => {
  beforeEach(() => {
    selectedFolderId = "ws-1"
    selectFolder.mockReset()
    vi.mocked(createClient).mockReset()
    push.mockReset()
    reload.mockReset()
  })

  it("files a brand made from folder A's menu in folder A", async () => {
    vi.mocked(createClient).mockResolvedValue(created(41, "Brand in A", "folder-a"))
    render(<ProjectTreePanel brand="velox." onMinimize={() => {}} />)

    await newBrandFromFolderMenu("Folder A")
    expect(await screen.findByTestId("create-brand-folder")).toHaveTextContent("In folder Folder A")
    await createBrandNamed("Brand in A")

    await waitFor(() => expect(createClient).toHaveBeenCalledTimes(1))
    expect(createClient).toHaveBeenCalledWith("ws-1", expect.objectContaining({ name: "Brand in A", brandFolderId: "folder-a" }))
    // The tree re-reads, so the brand shows under its folder, and the new brand opens.
    await waitFor(() => expect(reload).toHaveBeenCalled())
    expect(push).toHaveBeenCalledWith("/dashboard/projects/41?folderScope=ws-1")
  })

  it("files a brand made from folder B's menu in folder B — not in A", async () => {
    vi.mocked(createClient).mockResolvedValue(created(42, "Brand in B", "folder-b"))
    render(<ProjectTreePanel brand="velox." onMinimize={() => {}} />)

    await newBrandFromFolderMenu("Folder B")
    expect(await screen.findByTestId("create-brand-folder")).toHaveTextContent("In folder Folder B")
    await createBrandNamed("Brand in B")

    await waitFor(() => expect(createClient).toHaveBeenCalledTimes(1))
    expect(vi.mocked(createClient).mock.calls[0][1]).toMatchObject({ brandFolderId: "folder-b" })
  })

  it("makes a brand at the root from the global + — even after a folder's menu was used and cancelled", async () => {
    vi.mocked(createClient).mockResolvedValue(created(43, "Root brand", null))
    render(<ProjectTreePanel brand="velox." onMinimize={() => {}} />)

    // Folder A's "New brand", then Cancel: the folder must not stick to the next create.
    await newBrandFromFolderMenu("Folder A")
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }))
    await waitFor(() => expect(screen.queryByTestId("create-brand-folder")).not.toBeInTheDocument())

    fireEvent.click(screen.getByTitle("New brand or project"))
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Brand\s*A client/ }))
    expect(screen.queryByTestId("create-brand-folder")).not.toBeInTheDocument()
    await createBrandNamed("Root brand")

    await waitFor(() => expect(createClient).toHaveBeenCalledTimes(1))
    expect(vi.mocked(createClient).mock.calls[0][1]).not.toHaveProperty("brandFolderId")
  })

  it("shows monthly folders at Global View and opens the selected source folder", async () => {
    selectedFolderId = null
    render(<ProjectTreePanel brand="hustlytasker." onMinimize={() => {}} />)
    expect(screen.getByRole("treeitem", { name: "October/2026" })).toBeInTheDocument()
    expect(screen.getByRole("treeitem", { name: "September/2026" })).toBeInTheDocument()
    expect(screen.queryByRole("treeitem", { name: "Folder A" })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("treeitem", { name: "September/2026" }))
    await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard/folders/ws-2"))
    expect(selectFolder).toHaveBeenCalledWith("ws-2")
  })

  it("root folder actions never offer the ordinary brand-group delete", async () => {
    render(<ProjectTreePanel brand="hustlytasker." onMinimize={() => {}} />)
    fireEvent.click(screen.getByRole("button", { name: "October/2026 folder actions" }))
    expect(await screen.findByRole("menuitem", { name: "Add existing brand or project" })).toBeInTheDocument()
    expect(screen.queryByRole("menuitem", { name: "Delete folder" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "September/2026 folder actions" })).not.toBeInTheDocument()
  })

  it("the root + creates a folder and does not silently add a brand to the previously selected month", async () => {
    selectedFolderId = null
    render(<ProjectTreePanel brand="hustlytasker." onMinimize={() => {}} />)
    fireEvent.click(screen.getByTitle("New brand or project"))
    expect(await screen.findByRole("menuitem", { name: /^Brand\s*A client/ })).toHaveAttribute("aria-disabled", "true")
    fireEvent.click(screen.getByRole("menuitem", { name: /^Folder\s*Organize/ }))
    expect(await screen.findByRole("dialog", { name: "Create folder" })).toBeInTheDocument()
  })
})

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the name dialogs print their title and field; what renaming or grouping
// does sits behind a (?) after the title, and stays the dialog's description for screen readers.
describe("ProjectTreePanel — name dialogs keep their explanation in a (?)", () => {
  beforeEach(() => {
    selectedFolderId = "ws-1"
    tree.roots = []
  })

  function expectInTipOnly(dialog: HTMLElement, title: string, help: string) {
    expect(within(dialog).getByRole("button", { name: `About ${title}` })).toHaveAccessibleDescription(help)
    expect(dialog).toHaveAccessibleDescription(help)
    for (const node of within(dialog).getAllByText(help)) expect(node.hidden || node.classList.contains("sr-only")).toBe(true)
  }

  it("Rename brand group", async () => {
    render(<ProjectTreePanel brand="hustlytasker." onMinimize={() => {}} />)
    fireEvent.click(screen.getByRole("button", { name: "Folder A actions" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: "Rename folder" }))

    const dialog = await screen.findByRole("dialog", { name: "Rename brand group" })
    expectInTipOnly(dialog, "Rename brand group", "The brands inside keep their place — only the heading changes.")
  })

  it("Create brand group", async () => {
    render(<ProjectTreePanel brand="hustlytasker." onMinimize={() => {}} />)
    fireEvent.click(screen.getByTitle("New brand or project"))
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Brand group/ }))

    const dialog = await screen.findByRole("dialog", { name: "Create brand group" })
    expectInTipOnly(dialog, "Create brand group", "Group brands inside this folder.")
  })

  it("Rename brand", async () => {
    const brand = { id: 7, name: "Northstar", parentId: null, brandFolderId: null, children: [], raw: { id: 7, name: "Northstar" } }
    tree.roots = [brand]
    render(<ProjectTreePanel brand="hustlytasker." onMinimize={() => {}} />)
    fireEvent.click(await screen.findByRole("button", { name: "Northstar actions" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: "Rename brand" }))

    const dialog = await screen.findByRole("dialog", { name: "Rename brand" })
    expectInTipOnly(dialog, "Rename brand", "Everything filed under it keeps its place — only the name changes.")
  })
})
