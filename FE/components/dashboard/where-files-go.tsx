/**
 * VX-E02 — the question new people get stuck on: where raw footage goes versus shared resources versus one task's own
 * link. It used to be a "What goes where?" popover at the foot of the project's Raw files card; since the help-tips
 * declutter (owner, 2026-10-20) the same copy is read from that card's (?) — see `project-resource-card.tsx` — and
 * from the Getting started card's "Upload a deliverable" (?).
 */
export const WHERE_FILES_GO_TITLE = "Where raw footage and assets go"

export const WHERE_FILES_GO_PLACES = [
  {
    title: "Raw files & assets",
    body: "The project's own storage — footage, logos, music. Shared by every task in the project. Uploading here never creates a task.",
  },
  {
    title: "Links & resources",
    body: "Drive folders, moodboards, reference accounts — outside material for the whole project.",
  },
  {
    title: "A task's raw footage",
    body: "The “Add source” link on one task: just that task's footage. The finished cut is uploaded on the task itself and goes to review.",
  },
] as const

/**
 * The popover's copy as HelpTip paragraphs — its title, then one "Place: what goes there" each. Every (?) that holds
 * it reads it the same way; pass it after the tip's own first sentence: `content={[intro, ...WHERE_FILES_GO_TIP]}`.
 */
export const WHERE_FILES_GO_TIP = [
  <strong key="where-files-go" className="font-semibold">
    {WHERE_FILES_GO_TITLE}
  </strong>,
  ...WHERE_FILES_GO_PLACES.map(({ title, body }) => (
    <span key={title}>
      <strong className="font-semibold">{title}:</strong> {body}
    </span>
  )),
]
