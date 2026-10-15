"use client"

import { useEffect, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"

import { filesPlaceHref, filesPlaceOf, samePlace, type FilesPlace } from "@/components/dashboard/files/files-url"

/**
 * Video review R1 (V11) — the Storage place the address names right now. Read from `useSearchParams`, never from the
 * page's server props: Storage writes its folder with `history.replaceState`, which Next keeps in step with
 * `useSearchParams` but not with the props, and a browser Back restores an entry whose props are those of the first
 * render. Reading the props sent Back from the task view, and the sidebar's "Storage" link, to the wrong folder.
 */
export function useAddressPlace(): FilesPlace {
  const searchParams = useSearchParams()
  return filesPlaceOf(searchParams?.get("folder"), searchParams?.get("section") === "trash")
}

/**
 * Follows the address: when the place it names changes (a link from elsewhere, Back/Forward, the sidebar's Storage
 * link) and differs from the place on screen, `adopt` is called with it, during render. The address Storage writes
 * itself always names the place on screen, so following it changes nothing.
 */
export function useAdoptAddressPlace(
  onScreen: FilesPlace,
  adopt: (place: FilesPlace) => void,
  workspaceId?: string | null,
  enabled = true
): FilesPlace {
  const addressPlace = useAddressPlace()
  const [seen, setSeen] = useState({ place: addressPlace, workspaceId })
  const scopeChanged = workspaceId != null && workspaceId !== seen.workspaceId
  if (enabled && (scopeChanged || !samePlace(addressPlace, seen.place))) {
    setSeen({ place: addressPlace, workspaceId: workspaceId ?? seen.workspaceId })
    // Initial hydration must attach the deep link to the newly loaded workspace. A later workspace switch starts
    // at the root, so it cannot fetch the previous workspace's folder or restore it on reload.
    const next: FilesPlace = scopeChanged && seen.workspaceId != null ? { kind: "root" } : addressPlace
    if (scopeChanged || !samePlace(next, onScreen)) adopt(next)
  }
  const lastWorkspace = useRef(workspaceId)
  useEffect(() => {
    if (!enabled || !workspaceId) return
    if (lastWorkspace.current && lastWorkspace.current !== workspaceId) {
      const address = new URL(window.location.href)
      address.searchParams.delete("task")
      address.searchParams.delete("taskAsset")
      window.history.replaceState(null, "", filesPlaceHref(address.href, { kind: "root" }))
    }
    lastWorkspace.current = workspaceId
  }, [workspaceId, enabled])
  return addressPlace
}
