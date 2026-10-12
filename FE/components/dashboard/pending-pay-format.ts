/**
 * Spec v2 §4 / Q4 — a task in Overdue is NOT in the editor's pending pay until a manager moves it back into the flow.
 * The owner's rule is that people must SEE that rather than notice a smaller number, so every pending figure carries
 * this note. Shared by the editor's own card and the admin salary rows.
 */
export const OVERDUE_PAY_NOTE = "Overdue tasks aren't counted in pending pay until a manager moves them back into the flow."

/** "2 overdue tasks (1.500.000 ₫) not counted" — null when there are none. */
export function overdueNotCountedText(count: number | null | undefined, amount: string): string | null {
  if (!count || count <= 0) return null
  return `${count} overdue ${count === 1 ? "task" : "tasks"} (${amount}) not counted`
}
