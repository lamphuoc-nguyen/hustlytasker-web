import type { ListColumn } from "./project-task-list"

/**
 * Owner decision D10 (2026-10-21): one default column set for every role — Owner, Supervisor and Editor alike — in
 * this order after Task (which is always first): Status, Deadline, Project, Open feedback, Chat, Assignee, Manager,
 * Pricing, Period. Each column still shows only what the server sent that viewer (money is masked per viewer by the
 * API; the row reads it, never widens it). Every other field lives in the row's Details panel (WP0.6) until the
 * viewer switches its column on.
 *
 * Ids are the list's column ids: "due" is Deadline, "revisions" is Open feedback.
 */
export const DEFAULT_VISIBLE_COLUMNS = [
  "status",
  "due",
  "project",
  "revisions",
  "chat",
  "assignee",
  "manager",
  "pricing",
  "period",
] as const satisfies readonly ListColumn[]

/**
 * The `useColumnLayout` visibility version the list writes. Version 1 (every field visible) left header-hidden lists
 * behind in viewers' browsers; bumping it drops those lists once, so they don't hide part of the D10 set a second
 * time. A saved order and saved widths are kept (PLAN-REVIEW #8: accepted).
 */
export const LIST_LAYOUT_VISIBILITY_VERSION = 2

const RANK = new Map<ListColumn, number>(DEFAULT_VISIBLE_COLUMNS.map((column, index) => [column, index]))

export function isDefaultVisibleColumn(column: ListColumn): boolean {
  return RANK.has(column)
}

/**
 * D10 order: the default columns first, in the owner's order, then every other column in the order it was given
 * (the page's catalogue). Stable, and it never adds or drops a column.
 */
export function inDefaultOrder(columns: readonly ListColumn[]): ListColumn[] {
  return columns
    .map((column, index) => ({ column, index, rank: RANK.get(column) ?? Number.POSITIVE_INFINITY }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ column }) => column)
}

/** What a page starts with hidden: everything it offers that isn't a D10 default. */
export function defaultHiddenColumns(available: readonly ListColumn[]): ListColumn[] {
  return available.filter((column) => !isDefaultVisibleColumn(column))
}
