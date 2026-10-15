/**
 * Video-review R6 — hiding the review panel (Comments / Brief / History…) is a desktop choice: its only toggle is shown
 * from the `lg` breakpoint up, and the choice is remembered in this browser. So the panel is hidden only from `lg` up;
 * below it (a narrow window, a tablet in portrait, the task view on a phone) it always shows under the player, or a
 * panel hidden once on desktop could never be brought back there.
 */
export function reviewPanelCollapseClass(collapsed: boolean): string | undefined {
  return collapsed ? "lg:hidden" : undefined
}
