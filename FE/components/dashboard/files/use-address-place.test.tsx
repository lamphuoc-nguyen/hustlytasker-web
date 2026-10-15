import { beforeEach, describe, expect, it, vi } from "vitest"
import { renderHook } from "@testing-library/react"

import type { FilesPlace } from "@/components/dashboard/files/files-url"
import { useAdoptAddressPlace } from "@/components/dashboard/files/use-address-place"

// Video review R1 (V11) — Storage follows the ADDRESS (useSearchParams), which Next keeps in step with Storage's own
// replaceState and with Back/Forward; the page's server props are not (a restored history entry keeps the props of its
// first render), so they are not read at all.

let search = new URLSearchParams()
vi.mock("next/navigation", () => ({ useSearchParams: () => search }))

const ROOT: FilesPlace = { kind: "root" }
const folder = (folderId: string): FilesPlace => ({ kind: "folder", folderId })

function setup(initialSearch: string, initialScreen: FilesPlace) {
  search = new URLSearchParams(initialSearch)
  const adopt = vi.fn()
  const hook = renderHook(({ onScreen }) => useAdoptAddressPlace(onScreen, adopt), {
    initialProps: { onScreen: initialScreen },
  })
  const go = (nextSearch: string, onScreen: FilesPlace) => {
    search = new URLSearchParams(nextSearch)
    hook.rerender({ onScreen })
  }
  return { adopt, go, hook }
}

describe("useAdoptAddressPlace (V11)", () => {
  beforeEach(() => {
    search = new URLSearchParams()
  })

  it("root → folder B → a video over Storage → browser Back stays in folder B", () => {
    const { adopt, go } = setup("", ROOT)
    go("folder=B", folder("B")) // Storage's own replaceState after the click into B
    go("folder=B&task=T&taskAsset=A1", folder("B")) // the task view opens over Storage
    go("folder=B", folder("B")) // browser Back (or Esc / Close)
    expect(adopt).not.toHaveBeenCalled()
  })

  it("in folder B, the sidebar's Storage link (no folder) takes Storage back to the root", () => {
    const { adopt, go } = setup("", ROOT)
    go("folder=B", folder("B"))
    go("", folder("B"))
    expect(adopt).toHaveBeenCalledTimes(1)
    expect(adopt).toHaveBeenCalledWith(ROOT)
  })

  it("a link from elsewhere naming another folder, or the trash, is adopted", () => {
    const { adopt, go } = setup("folder=A", folder("A"))
    go("folder=C", folder("A"))
    expect(adopt).toHaveBeenLastCalledWith(folder("C"))
    go("section=trash", folder("C"))
    expect(adopt).toHaveBeenLastCalledWith({ kind: "trash" })
  })

  it("returns the place the address names", () => {
    const { hook } = setup("folder=A&task=T", folder("A"))
    expect(hook.result.current).toEqual(folder("A"))
  })

  it("restores a deep-linked folder after the workspace loads on a full reload", () => {
    search = new URLSearchParams("folder=B")
    const adopt = vi.fn()
    const hook = renderHook(({ workspaceId }) => useAdoptAddressPlace(ROOT, adopt, workspaceId), {
      initialProps: { workspaceId: null as string | null },
    })
    hook.rerender({ workspaceId: "workspace-a" })
    expect(adopt).toHaveBeenCalledExactlyOnceWith(folder("B"))
  })

  it("clears the old folder from the screen and address when switching workspaces", () => {
    search = new URLSearchParams("folder=B")
    window.history.replaceState(null, "", "/dashboard/files?folder=B&task=old-task&taskAsset=old-asset")
    const adopt = vi.fn()
    const hook = renderHook(({ workspaceId }) => useAdoptAddressPlace(folder("B"), adopt, workspaceId), {
      initialProps: { workspaceId: "workspace-a" as string | null },
    })
    hook.rerender({ workspaceId: null })
    hook.rerender({ workspaceId: "workspace-b" })
    expect(adopt).toHaveBeenCalledExactlyOnceWith(ROOT)
    expect(window.location.pathname + window.location.search).toBe("/dashboard/files")
  })
})
