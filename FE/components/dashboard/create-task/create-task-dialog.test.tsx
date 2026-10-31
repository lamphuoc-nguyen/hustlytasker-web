import { useState } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import {
  CREATE_TASK_DRAFT_TTL_MS,
  createTaskDraftKey,
  readCreateTaskDraft,
  writeCreateTaskDraft,
} from "@/lib/create-task-draft"
import { getAssignableOutsiders, listPayrollPeriods } from "@/lib/api"
import type { ClientResponse } from "@/lib/api"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import {
  emptyPeriodList,
  okResponse,
  testPeriod,
  testPeriodList,
  OCT_2026,
  SEP_2026,
} from "@/lib/test-fixtures/payroll-periods"
import CreateTaskDialog from "@/components/dashboard/create-task/create-task-dialog"
import { parseWizardDraft, type WizardDraft } from "@/components/dashboard/create-task/draft-data"
import {
  emptyCreateTaskForm,
  type CreateTaskFormData,
  type OnClientCreated,
} from "@/components/dashboard/create-task/types"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getAssignableOutsiders: vi.fn(), listPayrollPeriods: vi.fn() }
})

/** Newest first: November and October open (November = the default of new tasks), September locked. */
const NOV_2026 = testPeriod("pp-nov", "OPEN", "November 2026")
const PERIODS = testPeriodList({ periods: [NOV_2026, OCT_2026, SEP_2026], defaultPeriodId: "pp-nov" })

// Who is signed in, and where — changed per test to prove a draft never crosses users or workspaces.
const session = vi.hoisted(() => ({ userId: "u-1", workspaceId: "ws-1" }))

vi.mock("@/lib/hooks/use-current-user", () => ({
  useCurrentUser: () => ({
    user: { id: session.userId, username: "qa-owner", displayName: "QA Owner", role: "USER" },
    loading: false,
    error: null,
    unauthorized: false,
  }),
}))

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({ workspaceId: session.workspaceId, workspaceRole: "OWNER" }),
}))

vi.mock("@/lib/hooks/use-client-tree", () => ({
  useClientTree: () => ({ clients: [], roots: [], byId: new Map(), loading: false, error: null, reload: () => {} }),
}))

vi.mock("@/lib/hooks/use-exchange-rates", () => ({
  useExchangeRates: () => null,
  vndPerUnit: () => null,
}))

const MEMBERS: WorkspaceMemberRow[] = [
  { userId: "u-1", role: "OWNER", username: "qa-owner", displayName: "QA Owner", avatarUrl: null },
  { userId: "u-mgr", role: "ADMIN", username: "qa-manager", displayName: "QA Manager", avatarUrl: null },
  { userId: "u-ed", role: "MEMBER", username: "qa-editor", displayName: "QA Editor", avatarUrl: null },
] as WorkspaceMemberRow[]

/** Every field the wizard has, filled with a distinct value. */
const FULL_FORM: CreateTaskFormData = {
  ...emptyCreateTaskForm,
  kind: "MEDIA",
  client: { kind: "existing", id: 12, label: "QA-Client / QA-Project" },
  managerId: "u-mgr",
  taskType: "Reel",
  deadline: "2099-01-31",
  assigneeId: "u-ed",
  videoNames: "QA-one\nQA-two",
  jobPriceUsd: "150",
  editorRewardVnd: "900000",
  rawFootage: "https://example.invalid/QA-raw",
  collectedFile: "https://example.invalid/QA-collect",
  bRolls: "https://example.invalid/QA-broll",
  references: "https://example.invalid/QA-ref",
  submission: "https://example.invalid/QA-submit",
  script: "https://example.invalid/QA-script",
  notes: "<p>QA notes</p>",
}

const T0 = new Date("2026-10-09T03:00:00Z")

function wizardKey(userId = "u-1", workspaceId = "ws-1", context = "global") {
  return createTaskDraftKey({ userId, workspaceId, form: "wizard", context })!
}

/** The preset of a launch: the caller's project and the kind picked from the menu (a controlled open = Media). */
function seed(draft: WizardDraft, { key = wizardKey(), preset = "none|kind:MEDIA", at = Date.now() } = {}) {
  writeCreateTaskDraft(key, draft, preset, at)
}

function storedDraft(key = wizardKey()) {
  return readCreateTaskDraft(key, parseWizardDraft, Date.now())
}

/** Records every draft write, and whether the dialog was still in the page at that moment. */
function spyOnDraftWrites() {
  const writes: { dialogOnScreen: boolean }[] = []
  // jsdom's Storage keeps setItem on its prototype (an own property would become a stored item); the test setup's
  // stand-in keeps it on the object.
  const owner: Storage = Object.prototype.hasOwnProperty.call(localStorage, "setItem")
    ? localStorage
    : Object.getPrototypeOf(localStorage)
  const original = owner.setItem
  vi.spyOn(owner, "setItem").mockImplementation(function (this: Storage, key: string, value: string) {
    if (key.startsWith("velox-create-task-draft:")) writes.push({ dialogOnScreen: !!document.querySelector('[role="dialog"]') })
    original.call(this, key, value)
  })
  return writes
}

function Harness({
  onCreate,
  defaultClient,
  scopeLabel,
}: {
  onCreate: (form: CreateTaskFormData) => Promise<string | null>
  defaultClient?: { id: number; name: string }
  scopeLabel?: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open wizard
      </button>
      <CreateTaskDialog
        open={open}
        onOpenChange={setOpen}
        onCreate={(form) => onCreate(form)}
        members={MEMBERS}
        defaultClient={defaultClient}
        scopeLabel={scopeLabel}
      />
    </>
  )
}

async function openWizard() {
  fireEvent.click(screen.getByRole("button", { name: "Open wizard" }))
  return screen.findByRole("dialog")
}

async function closeWith(how: "x" | "escape", dialog: HTMLElement) {
  if (how === "x") fireEvent.click(within(dialog).getByRole("button", { name: "Close" }))
  else fireEvent.keyDown(dialog, { key: "Escape" })
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
}

beforeEach(() => {
  localStorage.clear()
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods).mockReset().mockResolvedValue(okResponse(PERIODS))
  vi.mocked(getAssignableOutsiders).mockReset().mockResolvedValue(okResponse([]))
  session.userId = "u-1"
  session.workspaceId = "ws-1"
  // Only the clock is faked: the drafts' 3 minutes are read from Date.now().
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(T0)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("CreateTaskDialog drafts (VQ-20)", () => {
  it("restores every field and the step it was closed on, with a Draft restored notice", async () => {
    seed({ form: FULL_FORM, step: 4 })
    render(<Harness onCreate={async () => null} />)

    const dialog = await openWizard()
    expect(within(dialog).getByText("Step 4. Assets:")).toBeInTheDocument()
    expect(within(dialog).getByText("Draft restored")).toBeInTheDocument()
    expect(within(dialog).getByPlaceholderText("Paste raw footage link")).toHaveValue("https://example.invalid/QA-raw")
    expect(within(dialog).getByPlaceholderText("Paste collect file link")).toHaveValue("https://example.invalid/QA-collect")
    expect(within(dialog).getByPlaceholderText("Paste B-roll link")).toHaveValue("https://example.invalid/QA-broll")
    expect(within(dialog).getByPlaceholderText("Paste references link")).toHaveValue("https://example.invalid/QA-ref")
    expect(within(dialog).getByPlaceholderText("Paste submit location")).toHaveValue("https://example.invalid/QA-submit")
    expect(within(dialog).getByPlaceholderText("Paste script")).toHaveValue("https://example.invalid/QA-script")
  })

  it.each(["x", "escape"] as const)(
    "keeps the last keystroke when closed (%s) immediately after it ([ADD-05] b)",
    async (how) => {
      seed({ form: FULL_FORM, step: 4 })
      render(<Harness onCreate={async () => null} />)

      let dialog = await openWizard()
      fireEvent.change(within(dialog).getByPlaceholderText("Paste raw footage link"), {
        target: { value: "https://example.invalid/QA-raw-edited" },
      })
      // No time passes — the debounce never fires. The close itself saves it, while the form is still on screen (in a
      // browser the unmount only comes after the closing animation).
      const writes = spyOnDraftWrites()
      if (how === "x") fireEvent.click(within(dialog).getByRole("button", { name: "Close" }))
      else fireEvent.keyDown(dialog, { key: "Escape" })
      expect(writes).toEqual([{ dialogOnScreen: true }])
      expect(storedDraft()?.data.form.rawFootage).toBe("https://example.invalid/QA-raw-edited")
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())

      dialog = await openWizard()
      expect(within(dialog).getByPlaceholderText("Paste raw footage link")).toHaveValue(
        "https://example.invalid/QA-raw-edited",
      )
      // Every other field came back too, the Manager pick included.
      expect(storedDraft()?.data.form).toEqual({ ...FULL_FORM, rawFootage: "https://example.invalid/QA-raw-edited" })
    },
  )

  it("saves a first edit on an empty form too, then restores it on reopen", async () => {
    render(<Harness onCreate={async () => null} />)

    let dialog = await openWizard()
    expect(within(dialog).queryByText("Draft restored")).not.toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole("radio", { name: /Document/ }))
    await closeWith("x", dialog)

    dialog = await openWizard()
    expect(within(dialog).getByText("Draft restored")).toBeInTheDocument()
    expect(within(dialog).getByRole("radio", { name: /Document/ })).toHaveAttribute("aria-checked", "true")
  })

  it("ignores and removes a draft once 3 minutes have passed since the last edit", async () => {
    seed({ form: FULL_FORM, step: 4 }, { at: T0.getTime() - CREATE_TASK_DRAFT_TTL_MS })
    render(<Harness onCreate={async () => null} />)

    const dialog = await openWizard()
    expect(within(dialog).getByText("Step 1. Information:")).toBeInTheDocument()
    expect(within(dialog).queryByText("Draft restored")).not.toBeInTheDocument()
    expect(localStorage.getItem(wizardKey())).toBeNull()
  })

  it("still restores at 2:59 after the last edit", async () => {
    seed({ form: FULL_FORM, step: 4 }, { at: T0.getTime() - CREATE_TASK_DRAFT_TTL_MS + 1_000 })
    render(<Harness onCreate={async () => null} />)
    const dialog = await openWizard()
    expect(within(dialog).getByText("Draft restored")).toBeInTheDocument()
  })

  it("Discard clears the draft and empties the form", async () => {
    seed({ form: FULL_FORM, step: 4 })
    render(<Harness onCreate={async () => null} />)

    let dialog = await openWizard()
    fireEvent.click(within(dialog).getByRole("button", { name: "Discard" }))
    expect(within(dialog).getByText("Step 1. Information:")).toBeInTheDocument()
    expect(within(dialog).queryByText("Draft restored")).not.toBeInTheDocument()
    expect(localStorage.getItem(wizardKey())).toBeNull()

    await closeWith("x", dialog)
    expect(localStorage.getItem(wizardKey())).toBeNull()
    dialog = await openWizard()
    expect(within(dialog).queryByText("Draft restored")).not.toBeInTheDocument()
    expect(within(dialog).getByText("Step 1. Information:")).toBeInTheDocument()
  })

  it("[ADD-22] a successful create clears the draft for good: reopening shows an empty form and no notice", async () => {
    seed({ form: FULL_FORM, step: 5 })
    const onCreate = vi.fn(async () => null)
    render(<Harness onCreate={onCreate} />)

    const dialog = await openWizard()
    fireEvent.click(within(dialog).getByRole("button", { name: "Add task" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())

    // The restored draft reached the create with every field (the Manager pick included).
    expect(onCreate).toHaveBeenCalledWith(FULL_FORM)
    expect(localStorage.getItem(wizardKey())).toBeNull()

    // [ADD-06]: nothing of the previous create leaks into the next one.
    const reopened = await openWizard()
    expect(within(reopened).getByText("Step 1. Information:")).toBeInTheDocument()
    expect(within(reopened).queryByText("Draft restored")).not.toBeInTheDocument()
    await closeWith("x", reopened)
    expect(localStorage.getItem(wizardKey())).toBeNull()
  })

  it("[ADD-22] no resurrection even when an edit is pending and the dialog unmounts in the same tick as the success", async () => {
    seed({ form: { ...FULL_FORM, client: { kind: "new", name: "QA-New-Client" } }, step: 5 })
    // The create swaps the typed client for the one it just made — a form edit still in the debounce at success time.
    const onCreate = vi.fn(async (_form: CreateTaskFormData, onClientCreated: OnClientCreated) => {
      onClientCreated({ id: 99, name: "QA-New-Client" } as ClientResponse)
      return null
    })
    function UnmountOnClose() {
      const [mounted, setMounted] = useState(true)
      return mounted ? (
        <CreateTaskDialog open onOpenChange={(next) => !next && setMounted(false)} onCreate={onCreate} members={MEMBERS} />
      ) : (
        <p>Closed</p>
      )
    }
    render(<UnmountOnClose />)

    const dialog = await screen.findByRole("dialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Add task" }))
    expect(await screen.findByText("Closed")).toBeInTheDocument()
    window.dispatchEvent(new Event("pagehide"))
    expect(localStorage.getItem(wizardKey())).toBeNull()
  })

  it("a failed create keeps the draft, and the dialog can't be closed while the create is in flight", async () => {
    seed({ form: FULL_FORM, step: 5 })
    let settle: (message: string | null) => void = () => {}
    const onCreate = vi.fn(() => new Promise<string | null>((resolve) => (settle = resolve)))
    render(<Harness onCreate={onCreate} />)

    let dialog = await openWizard()
    fireEvent.click(within(dialog).getByRole("button", { name: "Add task" }))
    await within(dialog).findByRole("button", { name: "Creating..." })
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }))
    expect(screen.getByRole("dialog")).toBeInTheDocument()

    settle("Couldn't create the task.")
    expect(await within(dialog).findByText("Couldn't create the task.")).toBeInTheDocument()
    expect(storedDraft()?.data.form).toEqual(FULL_FORM)

    await closeWith("x", dialog)
    dialog = await openWizard()
    expect(within(dialog).getByText("Draft restored")).toBeInTheDocument()
    expect(within(dialog).getByText("Step 5. Preview:")).toBeInTheDocument()
  })

  it("never restores another user's or another workspace's draft", async () => {
    seed({ form: FULL_FORM, step: 4 }, { key: wizardKey("u-2") })
    seed({ form: FULL_FORM, step: 4 }, { key: wizardKey("u-1", "ws-2") })
    render(<Harness onCreate={async () => null} />)

    const dialog = await openWizard()
    expect(within(dialog).queryByText("Draft restored")).not.toBeInTheDocument()
    expect(within(dialog).getByText("Step 1. Information:")).toBeInTheDocument()
  })

  it("keeps a project's draft to that project, apart from the global one", async () => {
    seed({ form: FULL_FORM, step: 4 }, { key: wizardKey("u-1", "ws-1", "project:12"), preset: "client:12|kind:MEDIA" })
    const { unmount } = render(<Harness onCreate={async () => null} />)

    let dialog = await openWizard()
    expect(within(dialog).queryByText("Draft restored")).not.toBeInTheDocument()
    await closeWith("x", dialog)
    unmount()

    render(<Harness onCreate={async () => null} defaultClient={{ id: 12, name: "QA-Project" }} />)
    dialog = await openWizard()
    expect(within(dialog).getByText("Draft restored")).toBeInTheDocument()
  })

  it("does not restore a draft typed under another preset than the caller's", async () => {
    seed({ form: FULL_FORM, step: 4 }, { key: wizardKey("u-1", "ws-1", "project:12"), preset: "client:99|kind:MEDIA" })
    render(<Harness onCreate={async () => null} defaultClient={{ id: 12, name: "QA-Project" }} />)
    const dialog = await openWizard()
    expect(within(dialog).queryByText("Draft restored")).not.toBeInTheDocument()
    expect(within(dialog).getByText("Step 1. Information:")).toBeInTheDocument()
  })

  /** QA VQ-16 review: the last step lists the Manager the task will be created with — the creator when none is picked. */
  it("the Preview step shows the Manager, and \"You (default)\" when none is picked", async () => {
    seed({ form: FULL_FORM, step: 5 })
    const { unmount } = render(<Harness onCreate={async () => null} />)
    let dialog = await openWizard()
    expect(within(dialog).getByText("Manager").parentElement).toHaveTextContent("QA Manager")
    expect(within(dialog).getByText("Editor").parentElement).toHaveTextContent("QA Editor")
    await closeWith("x", dialog)
    unmount()

    seed({ form: { ...FULL_FORM, managerId: "" }, step: 5 })
    render(<Harness onCreate={async () => null} />)
    dialog = await openWizard()
    expect(within(dialog).getByText("Manager").parentElement).toHaveTextContent("You (default)")
  })

  /** Review finding: the kind picked from the "New task" menu is part of the launch — it can't be changed once created. */
  it("opens on the kind just picked from the menu, leaving a draft typed under another kind stored", async () => {
    seed({ form: FULL_FORM, step: 4 })
    render(<Harness onCreate={async () => null} />)

    async function launch(kind: "Media" | "Document") {
      fireEvent.click(screen.getByRole("button", { name: /Add task/ }))
      fireEvent.click(await screen.findByRole("menuitem", { name: new RegExp(kind) }))
      return screen.findByRole("dialog")
    }

    let dialog = await launch("Document")
    expect(within(dialog).getByRole("radio", { name: /Document/ })).toHaveAttribute("aria-checked", "true")
    expect(within(dialog).queryByText("Draft restored")).not.toBeInTheDocument()
    expect(within(dialog).getByText("Step 1. Information:")).toBeInTheDocument()
    await closeWith("x", dialog)
    // Opened and closed untouched: the Media draft is still there, as it was.
    expect(storedDraft()?.data.form).toEqual(FULL_FORM)

    dialog = await launch("Media")
    expect(within(dialog).getByText("Draft restored")).toBeInTheDocument()
    expect(within(dialog).getByText("Step 4. Assets:")).toBeInTheDocument()
  })

  it("[VQ-20] keeps the draft when the wizard sat open past 3 minutes and is then closed by mistake", async () => {
    render(<Harness onCreate={async () => null} />)

    let dialog = await openWizard()
    fireEvent.click(within(dialog).getByRole("radio", { name: /Document/ }))
    // The debounced save lands at T0.
    await waitFor(() => expect(storedDraft()).not.toBeNull())

    // 3 min 10 s reading the brief elsewhere, the wizard still open — then Esc.
    vi.setSystemTime(T0.getTime() + CREATE_TASK_DRAFT_TTL_MS + 10_000)
    await closeWith("escape", dialog)

    dialog = await openWizard()
    expect(within(dialog).getByText("Draft restored")).toBeInTheDocument()
    expect(within(dialog).getByRole("radio", { name: /Document/ })).toHaveAttribute("aria-checked", "true")
  })

  it("opens normally when the stored draft is corrupt, and removes it", async () => {
    localStorage.setItem(wizardKey(), "{QA-not-json")
    render(<Harness onCreate={async () => null} />)
    const dialog = await openWizard()
    expect(within(dialog).queryByText("Draft restored")).not.toBeInTheDocument()
    expect(localStorage.getItem(wizardKey())).toBeNull()
  })
})

describe("CreateTaskDialog — Period (payroll period round C)", () => {
  function periodSection(dialog: HTMLElement) {
    // The label sits in a row with its (?); the field is the box around that row.
    return within(dialog).getByText("Period", { selector: "label" }).parentElement?.parentElement as HTMLElement
  }

  /** Next through steps 2-4 (the seeded form passes every step's rules) to the Preview. */
  function goToPreview(dialog: HTMLElement) {
    for (let i = 0; i < 4; i++) fireEvent.click(within(dialog).getByRole("button", { name: /Next/ }))
    expect(within(dialog).getByText("Step 5. Preview:")).toBeInTheDocument()
  }

  async function pickPeriod(dialog: HTMLElement, name: RegExp) {
    const trigger = within(periodSection(dialog)).getByRole("combobox", { name: "Period" })
    await waitFor(() => expect(trigger).toBeEnabled())
    fireEvent.click(trigger)
    const option = within(await screen.findByRole("listbox")).getByRole("option", { name })
    fireEvent.pointerDown(option)
    fireEvent.click(option)
  }

  it("preselects the newest open period and lists the open ones only; nothing picked sends nothing", async () => {
    const onCreate = vi.fn(async () => null)
    seed({ form: FULL_FORM, step: 1 })
    render(<Harness onCreate={onCreate} />)
    const dialog = await openWizard()

    const trigger = within(periodSection(dialog)).getByRole("combobox", { name: "Period" })
    await waitFor(() => expect(trigger).toHaveTextContent("November 2026"))
    fireEvent.click(trigger)
    const list = await screen.findByRole("listbox")
    expect(within(list).getByRole("option", { name: /October 2026/ })).toBeInTheDocument()
    expect(within(list).queryByRole("option", { name: /September 2026/ })).not.toBeInTheDocument()
    fireEvent.keyDown(list, { key: "Escape" })

    // Straight to the preview, which names the period, then create: the form keeps "" = the server's default.
    goToPreview(dialog)
    expect(within(dialog).getByText("Period", { selector: "span" }).parentElement).toHaveTextContent("November 2026")
    fireEvent.click(within(dialog).getByRole("button", { name: "Add task" }))
    await waitFor(() => expect(onCreate).toHaveBeenCalledWith({ ...FULL_FORM, payrollPeriodId: "" }))
  })

  it("sends the period picked, and keeps it in the draft like the Manager", async () => {
    const onCreate = vi.fn(async () => null)
    seed({ form: FULL_FORM, step: 1 })
    render(<Harness onCreate={onCreate} />)
    let dialog = await openWizard()

    await pickPeriod(dialog, /October 2026/)
    await closeWith("x", dialog)
    expect(storedDraft()?.data.form.payrollPeriodId).toBe("pp-oct")

    dialog = await openWizard()
    await waitFor(() =>
      expect(within(periodSection(dialog)).getByRole("combobox", { name: "Period" })).toHaveTextContent("October 2026")
    )
    goToPreview(dialog)
    fireEvent.click(within(dialog).getByRole("button", { name: "Add task" }))
    await waitFor(() => expect(onCreate).toHaveBeenCalledWith({ ...FULL_FORM, payrollPeriodId: "pp-oct" }))
  })

  it("a restored draft whose period is no longer open goes with the default instead", async () => {
    const onCreate = vi.fn(async () => null)
    seed({ form: { ...FULL_FORM, payrollPeriodId: "pp-sep" }, step: 1 })
    render(<Harness onCreate={onCreate} />)
    const dialog = await openWizard()

    expect(
      await within(dialog).findByText("The period picked earlier isn't open any more, so the newest open period is used.")
    ).toBeInTheDocument()
    expect(within(periodSection(dialog)).getByRole("combobox", { name: "Period" })).toHaveTextContent("November 2026")
    goToPreview(dialog)
    fireEvent.click(within(dialog).getByRole("button", { name: "Add task" }))
    await waitFor(() =>
      expect(onCreate).toHaveBeenCalledWith({ ...FULL_FORM, payrollPeriodId: "" })
    )
  })

  it("never assumes a period exists: says so, and the task is still created (without one)", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(okResponse(emptyPeriodList()))
    const onCreate = vi.fn(async () => null)
    seed({ form: FULL_FORM, step: 1 })
    render(<Harness onCreate={onCreate} />)
    const dialog = await openWizard()

    expect(await within(dialog).findByText("No periods yet")).toBeInTheDocument()
    expect(within(dialog).getByRole("button", { name: "Create your first period" })).toBeInTheDocument()
    // What it means for the task stays in view; where it then shows waits behind the (?) on the Period label.
    expect(within(dialog).getByText("The task is created without a period.")).toBeVisible()
    expect(within(dialog).getByRole("button", { name: "About Period" })).toHaveAccessibleDescription(
      "It shows under Tasks without a period on the Salary page."
    )
    expect(within(dialog).getByText("It shows under Tasks without a period on the Salary page.")).not.toBeVisible()

    goToPreview(dialog)
    expect(within(dialog).getByText("Period", { selector: "span" }).parentElement).toHaveTextContent("No period")
    fireEvent.click(within(dialog).getByRole("button", { name: "Add task" }))
    await waitFor(() => expect(onCreate).toHaveBeenCalledWith({ ...FULL_FORM, payrollPeriodId: "" }))
  })
})

describe("CreateTaskDialog — what each step is for waits behind a (?) (help tips)", () => {
  it("step 1: the step's hint and the Project field's help are in tips, not printed", async () => {
    render(<Harness onCreate={async () => null} />)
    const dialog = await openWizard()

    expect(within(dialog).getByText("Step 1. Information:")).toBeVisible()
    const hint = "Select the project, task type, and deadline."
    expect(within(dialog).getByRole("button", { name: "About Step 1. Information" })).toHaveAccessibleDescription(hint)
    expect(within(dialog).getByText(hint)).not.toBeVisible()

    const help = "Choose the project this task belongs to — nothing is picked for you here."
    expect(within(dialog).getByRole("button", { name: "About Project" })).toHaveAccessibleDescription(help)
    expect(within(dialog).getByText(help)).not.toBeVisible()
    expect(within(dialog).getByText("Project (optional)")).toBeVisible()
  })

  it("inside a project, where the task lands stays in view and the Project field has no (?)", async () => {
    render(
      <Harness
        onCreate={async () => null}
        defaultClient={{ id: 12, name: "QA-Project" }}
        scopeLabel="Brands / QA-Client / QA-Project"
      />
    )
    const dialog = await openWizard()

    expect(within(dialog).getByText("Creating in Brands / QA-Client / QA-Project.")).toBeVisible()
    expect(within(dialog).queryByRole("button", { name: "About Project" })).not.toBeInTheDocument()
  })

  it.each([
    ["Media", "Step 2. Media", "Name each piece for the editor — one task per line."],
    ["Document", "Step 2. Documents", "Name each document — one task per line, written in the app."],
    [
      "Parent",
      "Step 2. Deliverable",
      "Name the main deliverable. Each variant is uploaded as its own output with its own versions.",
    ],
  ] as const)("step 2 of a %s task: how to name it is the (?) after the step title", async (kind, title, hint) => {
    seed({ form: FULL_FORM, step: 1 })
    render(<Harness onCreate={async () => null} />)
    const dialog = await openWizard()
    fireEvent.click(within(dialog).getByRole("radio", { name: new RegExp(kind) }))
    fireEvent.click(within(dialog).getByRole("button", { name: /Next/ }))

    expect(within(dialog).getByText(`${title}:`)).toBeVisible()
    expect(within(dialog).getByRole("button", { name: `About ${title}` })).toHaveAccessibleDescription(hint)
    expect(within(dialog).getByText(hint)).not.toBeVisible()
  })
})

describe("CreateTaskDialog — who the task can go to", () => {
  const picker = (dialog: HTMLElement, text: string) =>
    within(dialog).getAllByRole("combobox").find((el) => el.textContent?.includes(text))!

  it("offers the agency's other people as Editor, for this folder", async () => {
    vi.mocked(getAssignableOutsiders).mockResolvedValue(
      okResponse([{ userId: "u-nam", username: "nam", displayName: "Nam Pham", avatarUrl: null }])
    )
    render(<Harness onCreate={async () => null} />)
    const dialog = await openWizard()

    fireEvent.click(picker(dialog, "Leave blank to the task queue"))

    expect(await screen.findByRole("option", { name: /Nam Pham/ })).toBeInTheDocument()
    expect(getAssignableOutsiders).toHaveBeenCalledWith("ws-1")
  })

  it("keeps the Manager to the folder's own Owners and Supervisors", async () => {
    render(<Harness onCreate={async () => null} />)
    const dialog = await openWizard()

    fireEvent.click(picker(dialog, "You (default)"))

    expect(await screen.findByRole("option", { name: /QA Manager/ })).toBeInTheDocument()
    expect(getAssignableOutsiders).not.toHaveBeenCalled()
  })
})
