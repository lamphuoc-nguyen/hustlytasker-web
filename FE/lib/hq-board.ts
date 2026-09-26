/**
 * Pure helpers for the HQ board (VX-D22 / VX-E20): filtering, grouping into columns, resolving a drop and applying it
 * locally. The move rule mirrors the server's (HqServiceImpl.moveItem): take the card out, insert it at `position` in
 * the target stage, renumber the target and — on a move out — the stage it left.
 */
import type { HqItem, HqStage } from "@/lib/api"

export const ANY_ASSIGNEE = "all"
export const UNASSIGNED = "none"

export type HqOrder = "manual" | "updated" | "title"

export const HQ_ORDERS: { value: HqOrder; label: string }[] = [
  { value: "manual", label: "Manual order" },
  { value: "updated", label: "Recently updated" },
  { value: "title", label: "A – Z" },
]

export function filterItems(items: HqItem[], query: string, assignee: string): HqItem[] {
  const q = query.trim().toLowerCase()
  return items.filter((item) => {
    if (q && !item.title.toLowerCase().includes(q) && !(item.notes ?? "").toLowerCase().includes(q)) return false
    if (assignee === ANY_ASSIGNEE) return true
    if (assignee === UNASSIGNED) return item.assignee === null
    return item.assignee?.id === assignee
  })
}

/** Kanban wants {stageId: items}; `manual` keeps the stored order, the other two sort by their own key. */
export function groupByStage(stages: HqStage[], items: HqItem[], order: HqOrder): Record<string, HqItem[]> {
  const byStage: Record<string, HqItem[]> = {}
  for (const stage of stages) byStage[stage.id] = []
  for (const item of items) (byStage[item.stageId] ??= []).push(item)
  for (const list of Object.values(byStage)) {
    if (order === "updated") list.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    else if (order === "title") list.sort((a, b) => a.title.localeCompare(b.title))
    else list.sort((a, b) => a.sortOrder - b.sortOrder)
  }
  return byStage
}

/**
 * Where a drop lands: `overId` is a stage (empty space in a column) or a card in one. Null when it's off the board or
 * the card would end up exactly where it is.
 */
export function resolveDrop(
  stages: HqStage[],
  columns: Record<string, HqItem[]>,
  item: HqItem | undefined,
  overId: string
): { stageId: string; position: number } | null {
  const target =
    stages.find((s) => s.id === overId) ?? stages.find((s) => columns[s.id]?.some((i) => i.id === overId))
  if (!target) return null
  const list = columns[target.id] ?? []
  const overIndex = list.findIndex((i) => i.id === overId)
  const position = overIndex >= 0 ? overIndex : list.length
  if (item && item.stageId === target.id && item.sortOrder === position) return null
  return { stageId: target.id, position }
}

/** The drop, applied locally before the server answers, so the card and both column counts change together. */
export function applyMove(items: HqItem[], itemId: string, stageId: string, position: number): HqItem[] {
  const moving = items.find((i) => i.id === itemId)
  if (!moving) return items
  const byOrder = (a: HqItem, b: HqItem) => a.sortOrder - b.sortOrder
  const rest = items.filter((i) => i.id !== itemId)
  const target = rest.filter((i) => i.stageId === stageId).sort(byOrder)
  target.splice(Math.min(position, target.length), 0, { ...moving, stageId, updatedAt: new Date().toISOString() })
  const source = moving.stageId === stageId ? [] : rest.filter((i) => i.stageId === moving.stageId).sort(byOrder)
  const renumbered = new Map<string, HqItem>()
  for (const list of [target, source]) list.forEach((i, index) => renumbered.set(i.id, { ...i, sortOrder: index }))
  return [...rest.filter((i) => !renumbered.has(i.id)), ...renumbered.values()]
}
