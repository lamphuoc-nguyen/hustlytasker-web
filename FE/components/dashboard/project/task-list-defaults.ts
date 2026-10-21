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
 * CO-41 (owner, 2026-10-21): Global View — and only Global View — also starts with its source "Folder" column, because
 * its rows come from every folder the viewer is in. It sits right before Project, the level below it (Agency › Folder ›
 * Brand › Project). Folder and project pages keep the D10 set above.
 */
export const GLOBAL_VIEW_DEFAULT_COLUMNS: readonly ListColumn[] = DEFAULT_VISIBLE_COLUMNS.flatMap((column): ListColumn[] =>
  column === "project" ? ["sourceFolder", column] : [column]
)

/**
 * The `useColumnLayout` visibility version the list writes. Version 1 (every field visible) left header-hidden lists
 * behind in viewers' browsers; bumping it drops those lists once, so they don't hide part of the D10 set a second
 * time. A saved order and saved widths are kept (PLAN-REVIEW #8: accepted).
 */
export const LIST_LAYOUT_VISIBILITY_VERSION = 2

const RANKS = new Map<readonly ListColumn[], Map<ListColumn, number>>()

/** Each default set's order as a rank map, built once per set. */
function rankOf(defaults: readonly ListColumn[]): Map<ListColumn, number> {
  let rank = RANKS.get(defaults)
  if (!rank) {
    rank = new Map(defaults.map((column, index) => [column, index]))
    RANKS.set(defaults, rank)
  }
  return rank
}

/** `defaults`: the page's starting set — D10 everywhere, {@link GLOBAL_VIEW_DEFAULT_COLUMNS} on Global View. */
export function isDefaultVisibleColumn(
  column: ListColumn,
  defaults: readonly ListColumn[] = DEFAULT_VISIBLE_COLUMNS
): boolean {
  return rankOf(defaults).has(column)
}

/**
 * D10 order: the default columns first, in the owner's order, then every other column in the order it was given
 * (the page's catalogue). Stable, and it never adds or drops a column.
 */
export function inDefaultOrder(
  columns: readonly ListColumn[],
  defaults: readonly ListColumn[] = DEFAULT_VISIBLE_COLUMNS
): ListColumn[] {
  const rank = rankOf(defaults)
  return columns
    .map((column, index) => ({ column, index, rank: rank.get(column) ?? Number.POSITIVE_INFINITY }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ column }) => column)
}

/** What a page starts with hidden: everything it offers that isn't one of its defaults. */
export function defaultHiddenColumns(
  available: readonly ListColumn[],
  defaults: readonly ListColumn[] = DEFAULT_VISIBLE_COLUMNS
): ListColumn[] {
  return available.filter((column) => !isDefaultVisibleColumn(column, defaults))
}
