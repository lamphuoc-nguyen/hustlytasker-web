/**
 * What the top bar's What's New panel shows: release notes, newest first, and the how-to videos. Add a note when something
 * people will notice ships, at the top, with a new `id` — everything listed above the last one a browser saw counts as unseen.
 */
export interface WhatsNewEntry {
  id: string
  /** ISO date it shipped. */
  date: string
  tag: "New" | "Improved"
  title: string
  body: string
}

export const WHATS_NEW: WhatsNewEntry[] = [
  {
    id: "2026-11-01-new-home",
    date: "2026-11-01",
    tag: "New",
    title: "HustlyTasker has moved to hustlytasker.com",
    body: "This is the new version. Log in here from now on, and update your bookmarks.",
  },
]

export interface WhatsNewGuide {
  id: string
  title: string
  url: string
}

/** The how-to videos, in the order to watch them. */
export const WHATS_NEW_GUIDES: WhatsNewGuide[] = [
  { id: "workspace-tour", title: "Get to know your workspace", url: "https://f.io/X2XdGBF2" },
  { id: "invite-members", title: "Invite new members to your workspace", url: "https://f.io/shnVMTnS" },
  { id: "payroll-period", title: "Create a payroll period", url: "https://f.io/TNjMeIe4" },
  { id: "invoice", title: "Create an invoice", url: "https://f.io/zfohs6VJ" },
]

export const WHATS_NEW_SEEN_KEY = "velox-whats-new-seen"
