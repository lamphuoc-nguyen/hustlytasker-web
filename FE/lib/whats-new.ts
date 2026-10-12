/**
 * Velox's release notes, newest first — what the top bar's "What's New" lists. Add an entry when something people will
 * notice ships, at the top, with a new `id` — everything listed above the last one a browser saw counts as unseen.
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
    id: "2026-09-30-notification-log",
    date: "2026-09-30",
    tag: "New",
    title: "Notification log",
    body: "See what your team was told about each task — in-app, by email and by push — and every invitation that went out.",
  },
  {
    id: "2026-09-30-storage",
    date: "2026-09-30",
    tag: "Improved",
    title: "Storage Management, brand by brand",
    body: "Where your storage goes per brand, a by-category ring, what cleanup could free, and task folders named after their tasks.",
  },
  {
    id: "2026-09-30-project-file",
    date: "2026-09-30",
    tag: "New",
    title: "Project file on every task",
    body: "Back up the Premiere, After Effects or Resolve project behind a deliverable, link the footage, leave handoff notes and download it all as one zip.",
  },
  {
    id: "2026-09-30-review",
    date: "2026-09-30",
    tag: "Improved",
    title: "A new review screen",
    body: "Full-width player, each note's author on the timeline, a floating comment box, keyboard shortcuts, playback speed and full screen.",
  },
  {
    id: "2026-09-30-documents",
    date: "2026-09-30",
    tag: "Improved",
    title: "Documents read like a page",
    body: "Scripts and briefs open on a full-height page with the toolbar on top; comments, suggestions and versions sit beside them.",
  },
  {
    id: "2026-09-29-project-level",
    date: "2026-09-29",
    tag: "New",
    title: "Project Level View",
    body: "Switch Global View to projects and drag them between In Progress, In Revisions, Client Approval, Done and Archive.",
  },
  {
    id: "2026-09-29-pages",
    date: "2026-09-29",
    tag: "New",
    title: "+ New page on projects",
    body: "Add a document (a shot list, guidelines) or a list of links to a project, under Production or Management.",
  },
  {
    id: "2026-09-29-global-discussion",
    date: "2026-09-29",
    tag: "New",
    title: "A Global discussion channel",
    body: "One channel for the whole team, docked on Global View and listed in Discussion.",
  },
  {
    id: "2026-09-29-drop-to-create",
    date: "2026-09-29",
    tag: "New",
    title: "Drop files to create tasks",
    body: "Drop videos on a stage of the task list: each becomes a task with the file uploaded as V1.",
  },
]

export const WHATS_NEW_SEEN_KEY = "velox-whats-new-seen"
