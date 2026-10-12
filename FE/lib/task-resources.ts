/**
 * Reads the two packed columns a task keeps its links in — `Task.resources` and `Task.references` — exactly as
 * `TaskResourceFormat` on the server defines them:
 *
 * - `resources` = `"RAW: <link> | BROLL: <link> | SUBMISSION: <link>"`; a string that doesn't start with `RAW:` is
 *   older data and is the RAW link whole.
 * - `references` = `"REF:<link> | SCRIPT:<link>"` when there is a script, otherwise the REF link on its own.
 *
 * This file only ever **reads**. Writing goes through the bulk links API (`linkRaw`/`linkBroll`/`scriptLink`), where
 * the server merges one subfield and leaves the task's others alone — so the packing rule has exactly one owner, and
 * a change to it can't leave the app reading rows it can no longer write.
 */

export interface TaskResourceLinks {
  /** The footage this video is cut from. */
  raw: string
  /** Secondary footage. */
  broll: string
  /** Where the finished file is handed over. */
  submission: string
}

export interface TaskReferenceLinks {
  reference: string
  script: string
}

function segments(packed: string): string[] {
  return packed.split("|").map((part) => part.trim())
}

function after(segment: string, prefix: string): string {
  return segment.slice(prefix.length).trim()
}

export function parseTaskResources(packed: string | null | undefined): TaskResourceLinks {
  const empty = { raw: "", broll: "", submission: "" }
  if (!packed) return empty
  if (!packed.startsWith("RAW:")) return { ...empty, raw: packed }
  const links = { ...empty }
  for (const segment of segments(packed)) {
    if (segment.startsWith("RAW:")) links.raw = after(segment, "RAW:")
    else if (segment.startsWith("BROLL:")) links.broll = after(segment, "BROLL:")
    else if (segment.startsWith("SUBMISSION:")) links.submission = after(segment, "SUBMISSION:")
  }
  return links
}

export function parseTaskReferences(packed: string | null | undefined): TaskReferenceLinks {
  const empty = { reference: "", script: "" }
  if (!packed) return empty
  if (!packed.startsWith("REF:")) return { ...empty, reference: packed }
  const links = { ...empty }
  for (const segment of segments(packed)) {
    if (segment.startsWith("REF:")) links.reference = after(segment, "REF:")
    else if (segment.startsWith("SCRIPT:")) links.script = after(segment, "SCRIPT:")
  }
  return links
}
