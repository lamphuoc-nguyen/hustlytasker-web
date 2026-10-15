/**
 * Video review R1 (V11) — where Storage is, written into its address. The folder on screen is `?folder=<id>` and
 * "Recently deleted" is `?section=trash`, so opening a video over Storage (the task view, `?task=`) and closing it, the
 * browser's Back, or a reload all come back to the same folder.
 */

/** A Storage place: the root, one folder, or "Recently deleted". The share-links list lives at the root's address. */
export type FilesPlace = { kind: "root" } | { kind: "folder"; folderId: string } | { kind: "trash" }

/** The address of `place`, from the current one: other parameters stay; the file picked out by a link (`asset`) goes. */
export function filesPlaceHref(currentHref: string, place: FilesPlace): string {
  const url = new URL(currentHref)
  url.searchParams.delete("asset")
  url.searchParams.delete("folder")
  url.searchParams.delete("section")
  if (place.kind === "folder") url.searchParams.set("folder", place.folderId)
  if (place.kind === "trash") url.searchParams.set("section", "trash")
  return `${url.pathname}${url.search}`
}

/** The place an address names — what Storage opens on for `?folder=` / `?section=trash`. */
export function filesPlaceOf(folderId: string | null | undefined, trash: boolean): FilesPlace {
  if (folderId) return { kind: "folder", folderId }
  return trash ? { kind: "trash" } : { kind: "root" }
}

/** Two places are the same place. */
export function samePlace(a: FilesPlace, b: FilesPlace): boolean {
  if (a.kind !== b.kind) return false
  return a.kind !== "folder" || a.folderId === (b as { folderId: string }).folderId
}
