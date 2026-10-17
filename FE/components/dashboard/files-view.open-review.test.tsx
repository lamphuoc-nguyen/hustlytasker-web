import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import { filesPlaceHref, filesPlaceOf, samePlace } from "@/components/dashboard/files/files-url"
import TaskViewOverlay, {
  closeTaskHref,
  openTaskHref,
  useOpenTask,
} from "@/components/dashboard/task-view/task-view-overlay"
import { sectionFor } from "@/components/dashboard/dashboard-sidebar"
import { isReviewPageFromStorage, reviewPageHref, storageHref, storageOriginOf } from "@/lib/review-origin"

// Video review R1 (V11) — a video opened from Storage opens in the task view OVER Storage (`?task=`), on the file that
// was clicked; closing it (Esc, X, Back) lands in the same Storage folder, because the folder lives in the address. A
// review page opened "as a page" from there keeps Storage as its origin (breadcrumb, sidebar) instead of a project tree.

const push = vi.fn()
let search = new URLSearchParams()
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/files",
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => search,
}))

const reviewProps = vi.fn()
vi.mock("@/components/dashboard/task-review-view", () => ({
  default: (props: { taskId: string; assetId: string | null; onClose: () => void }) => {
    reviewProps(props)
    return (
      <button type="button" onClick={props.onClose}>
        Close review
      </button>
    )
  },
}))
vi.mock("@/components/dashboard/chat/chat-dock", () => ({ useTaskChat: () => vi.fn() }))

const STORAGE = "https://velox.test/dashboard/files"

describe("Storage keeps its folder in the address (V11)", () => {
  it("writes the folder, trash and root places", () => {
    expect(filesPlaceHref(STORAGE, { kind: "folder", folderId: "fa" })).toBe("/dashboard/files?folder=fa")
    expect(filesPlaceHref(`${STORAGE}?folder=fa`, { kind: "folder", folderId: "fb" })).toBe("/dashboard/files?folder=fb")
    expect(filesPlaceHref(`${STORAGE}?folder=fa`, { kind: "root" })).toBe("/dashboard/files")
    expect(filesPlaceHref(`${STORAGE}?folder=fa`, { kind: "trash" })).toBe("/dashboard/files?section=trash")
    expect(filesPlaceHref(`${STORAGE}?section=trash`, { kind: "folder", folderId: "fa" })).toBe("/dashboard/files?folder=fa")
  })

  it("drops the deep-linked file when moving on, keeps unrelated parameters", () => {
    expect(filesPlaceHref(`${STORAGE}?folder=fa&asset=a1&name=Brand`, { kind: "folder", folderId: "fb" })).toBe(
      "/dashboard/files?name=Brand&folder=fb"
    )
  })

  it("reads the place an address names", () => {
    expect(filesPlaceOf("fa", false)).toEqual({ kind: "folder", folderId: "fa" })
    expect(filesPlaceOf(undefined, true)).toEqual({ kind: "trash" })
    expect(filesPlaceOf(undefined, false)).toEqual({ kind: "root" })
    expect(samePlace({ kind: "folder", folderId: "fa" }, { kind: "folder", folderId: "fa" })).toBe(true)
    expect(samePlace({ kind: "folder", folderId: "fa" }, { kind: "folder", folderId: "fb" })).toBe(false)
    expect(samePlace({ kind: "root" }, { kind: "trash" })).toBe(false)
  })
})

describe("the task view over Storage (V11)", () => {
  beforeEach(() => {
    push.mockReset()
    reviewProps.mockReset()
    search = new URLSearchParams()
  })

  it("opening a video adds the task and the clicked file to Storage's own address", () => {
    expect(openTaskHref(`${STORAGE}?folder=fa`, "t-1", "asset-9")).toBe("/dashboard/files?folder=fa&task=t-1&taskAsset=asset-9")
    // Storage's own `asset` (the file picked out by a link) is never read as the task's output.
    expect(openTaskHref(`${STORAGE}?folder=fa&asset=x`, "t-1")).toBe("/dashboard/files?folder=fa&asset=x&task=t-1")
  })

  it("closing returns to exactly the Storage folder underneath", () => {
    expect(closeTaskHref("/dashboard/files", "folder=fa&task=t-1&taskAsset=asset-9")).toBe("/dashboard/files?folder=fa")
    expect(closeTaskHref("/dashboard/projects/427", "folder=f-x&view=kanban&task=t-1")).toBe(
      "/dashboard/projects/427?folder=f-x&view=kanban"
    )
    expect(closeTaskHref("/dashboard/files", "task=t-1")).toBe("/dashboard/files")
  })

  it("useOpenTask pushes the overlay address from the page the person is on", () => {
    window.history.replaceState(null, "", "/dashboard/files?folder=fa")
    function Opener() {
      const openTask = useOpenTask()
      return (
        <button type="button" onClick={() => openTask("t-1", { assetId: "asset-9" })}>
          Open video
        </button>
      )
    }
    render(<Opener />)
    fireEvent.click(screen.getByRole("button", { name: "Open video" }))
    expect(push).toHaveBeenCalledWith("/dashboard/files?folder=fa&task=t-1&taskAsset=asset-9", { scroll: false })
  })

  it("opens the clicked file, and its close button goes back to the folder", () => {
    search = new URLSearchParams("folder=fa&task=t-1&taskAsset=asset-9")
    render(<TaskViewOverlay />)
    expect(reviewProps).toHaveBeenCalledWith(expect.objectContaining({ taskId: "t-1", assetId: "asset-9" }))
    fireEvent.click(screen.getByRole("button", { name: "Close review" }))
    expect(push).toHaveBeenCalledWith("/dashboard/files?folder=fa", { scroll: false })
  })

  it("Esc closes it back to the folder too", () => {
    search = new URLSearchParams("folder=fa&task=t-1")
    render(<TaskViewOverlay />)
    fireEvent.keyDown(window, { key: "Escape" })
    expect(push).toHaveBeenCalledWith("/dashboard/files?folder=fa", { scroll: false })
  })
})

describe("the review page opened from Storage keeps Storage as its origin (V11)", () => {
  it("'Open as a page' from Storage carries from=files and the folder", () => {
    expect(reviewPageHref("t-1", `${STORAGE}?folder=fa&task=t-1&taskAsset=asset-9`)).toBe(
      "/dashboard/tasks/t-1/review?asset=asset-9&from=files&folder=fa"
    )
    // From a project it is the plain page, as before.
    expect(reviewPageHref("t-1", "https://velox.test/dashboard/projects/427?folder=f-x&task=t-1")).toBe(
      "/dashboard/tasks/t-1/review"
    )
  })

  it("the breadcrumb leads back to the same folder", () => {
    const origin = storageOriginOf("from=files&folder=fa")
    expect(origin).toEqual({ folderId: "fa" })
    expect(storageHref(origin!)).toBe("/dashboard/files?folder=fa")
    expect(storageOriginOf("from=files")).toEqual({ folderId: null })
    expect(storageOriginOf("asset=a1")).toBeNull()
  })

  it("the sidebar stays on Storage — not on an unrelated project tree", () => {
    expect(isReviewPageFromStorage("/dashboard/tasks/t-1/review", "?from=files&folder=fa")).toBe(true)
    expect(sectionFor("/dashboard/tasks/t-1/review", "?from=files&folder=fa")).toBe("storage")
    expect(sectionFor("/dashboard/tasks/t-1/review", "")).toBe("projects")
    expect(sectionFor("/dashboard/files", "?folder=fa&task=t-1")).toBe("storage")
    expect(sectionFor("/dashboard/projects/427", "?folder=f-x")).toBe("projects")
    expect(sectionFor("/dashboard/folders/october", "")).toBe("projects")
    expect(sectionFor("/dashboard/folders/september", "?view=kanban")).toBe("projects")
  })
})
