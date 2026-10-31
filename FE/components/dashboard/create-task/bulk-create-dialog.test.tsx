import { useState } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { ApiResponse, PriceTemplateResponse } from "@/lib/api"
import { createPriceTemplate, getAssignableOutsiders, getMyTags, getPriceTemplates, listPayrollPeriods } from "@/lib/api"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import {
  emptyPeriodList,
  okResponse,
  testPeriod,
  testPeriodList,
  OCT_2026,
  SEP_2026,
} from "@/lib/test-fixtures/payroll-periods"
import {
  CREATE_TASK_DRAFT_TTL_MS,
  createTaskDraftKey,
  readCreateTaskDraft,
  writeCreateTaskDraft,
} from "@/lib/create-task-draft"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { BulkCreateDialog } from "@/components/dashboard/create-task/bulk-create-dialog"
import {
  EMPTY_SEVERAL_TASKS_DRAFT,
  parseSeveralTasksDraft,
  type SeveralTasksDraft,
} from "@/components/dashboard/create-task/draft-data"
import { createTasksInScope, type TaskScope } from "@/components/dashboard/create-task/new-task-menu"
import { INVALID_AMOUNT } from "@/components/dashboard/create-task/pricing-values"

const session = vi.hoisted(() => ({
  userId: "u-1",
  usdRate: null as number | null,
  /** VND per unit of the other billing currencies (the dong is 1). */
  rates: {} as Record<string, number>,
}))

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    getAssignableOutsiders: vi.fn(),
    getMyTags: vi.fn(),
    getPriceTemplates: vi.fn(),
    listPayrollPeriods: vi.fn(),
    createPriceTemplate: vi.fn(),
  }
})

vi.mock("@/components/dashboard/create-task/new-task-menu", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/dashboard/create-task/new-task-menu")>()
  return { ...actual, createTasksInScope: vi.fn() }
})

vi.mock("@/lib/hooks/use-current-user", () => ({
  useCurrentUser: () => ({
    user: { id: session.userId, username: "qa-owner", displayName: "QA Owner", role: "USER" },
    loading: false,
    error: null,
    unauthorized: false,
  }),
}))

vi.mock("@/lib/hooks/use-client-tree", () => ({
  useClientTree: () => ({ clients: [], roots: [], byId: new Map(), loading: false, error: null, reload: () => {} }),
}))

vi.mock("@/lib/hooks/use-exchange-rates", () => ({
  useExchangeRates: () => null,
  vndPerUnit: (_rates: unknown, code: string) =>
    code === "VND" ? 1 : code === "USD" ? session.usdRate : (session.rates[code] ?? null),
}))

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

const MEMBERS: WorkspaceMemberRow[] = [
  { userId: "u-1", role: "OWNER", username: "qa-owner", displayName: "QA Owner", avatarUrl: null },
  { userId: "u-mgr", role: "ADMIN", username: "qa-manager", displayName: "QA Manager", avatarUrl: null },
  { userId: "u-ed", role: "MEMBER", username: "qa-editor", displayName: "QA Editor", avatarUrl: null },
] as WorkspaceMemberRow[]

const PROJECT_12: TaskScope = { clientId: 12 }
const T0 = new Date("2026-10-09T03:00:00Z")

function severalKey(context = "project:12", userId = "u-1", workspaceId = "ws-1") {
  return createTaskDraftKey({ userId, workspaceId, form: "several", context })!
}

function storedDraft(key = severalKey()) {
  return readCreateTaskDraft(key, parseSeveralTasksDraft, Date.now())
}

const FULL_DRAFT: SeveralTasksDraft = {
  ...EMPTY_SEVERAL_TASKS_DRAFT,
  kind: "DOCUMENT",
  type: "Brief",
  deadlineDate: "2099-01-31",
  deadlineTime: "09:30",
  assigneeId: "u-1",
  usdText: "120.5",
  wage: 750000,
  linkRaw: "https://example.invalid/QA-raw",
  linkBroll: "https://example.invalid/QA-broll",
  collectFiles: "https://example.invalid/QA-collect",
  submissionFolder: "https://example.invalid/QA-submit",
  references: "https://example.invalid/QA-ref",
  notes: "<p>QA notes</p>",
  tagIds: ["tag-1"],
  names: "QA-one\nQA-two",
}

function Harness({ scope }: { scope?: TaskScope }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open several
      </button>
      <BulkCreateDialog
        open={open}
        onOpenChange={setOpen}
        workspaceId="ws-1"
        scope={scope}
        members={MEMBERS}
        onCreated={() => {}}
      />
    </>
  )
}

async function openSeveral() {
  fireEvent.click(screen.getByRole("button", { name: "Open several" }))
  return screen.findByRole("dialog")
}

/**
 * The input under a field label (the labels aren't tied to their inputs): the nearest box around the label that holds
 * one — a label may share a row with its (?) tip, so the input isn't always in the label's own parent.
 */
function field(dialog: HTMLElement, label: string): HTMLInputElement {
  let box = within(dialog).getByText(label).parentElement
  while (box && box !== dialog && !box.querySelector("input")) box = box.parentElement
  const input = box?.querySelector("input")
  if (!input) throw new Error(`no input under ${label}`)
  return input
}

/** The price and pay fields (the currency picker sits under the same label, so these go by their own names). */
function amount(dialog: HTMLElement, name: "Client price" | "Editor pay"): HTMLInputElement {
  return within(dialog).getByRole("textbox", { name }) as HTMLInputElement
}

function currencyPicker(dialog: HTMLElement, name: "Client price currency" | "Editor pay currency") {
  return within(dialog).getByRole("combobox", { name })
}

async function pickCurrency(dialog: HTMLElement, name: "Client price currency" | "Editor pay currency", currency: RegExp) {
  fireEvent.click(currencyPicker(dialog, name))
  const list = await screen.findByRole("listbox")
  const option = within(list).getByRole("option", { name: currency })
  fireEvent.pointerDown(option)
  fireEvent.click(option)
  await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument())
}

function namesBox(dialog: HTMLElement) {
  return within(dialog).getByPlaceholderText(/Intro video/) as HTMLTextAreaElement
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

async function waitClosed() {
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
}

beforeEach(() => {
  localStorage.clear()
  session.userId = "u-1"
  session.usdRate = null
  session.rates = {}
  vi.mocked(getMyTags).mockReset().mockResolvedValue(ok([]))
  vi.mocked(getPriceTemplates).mockReset().mockResolvedValue(ok([]))
  vi.mocked(createPriceTemplate).mockReset()
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods)
    .mockReset()
    .mockResolvedValue(
      okResponse(
        testPeriodList({
          periods: [testPeriod("pp-nov", "OPEN", "November 2026"), OCT_2026, SEP_2026],
          defaultPeriodId: "pp-nov",
        }),
      ),
    )
  vi.mocked(createTasksInScope).mockReset()
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(T0)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("Several tasks drafts (VQ-20)", () => {
  it.each([
    ["Cancel", (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))],
    ["X", (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole("button", { name: "Close" }))],
    ["Escape", (dialog: HTMLElement) => fireEvent.keyDown(dialog, { key: "Escape" })],
  ])("keeps what was typed when closed with %s right after the last keystroke", async (_how, close) => {
    render(<Harness scope={PROJECT_12} />)

    let dialog = await openSeveral()
    fireEvent.change(namesBox(dialog), { target: { value: "QA-one\nQA-two" } })
    fireEvent.change(field(dialog, "Raw footage"), { target: { value: "https://example.invalid/QA-raw" } })
    const writes = spyOnDraftWrites()
    close(dialog)
    // Saved by the close itself, while the form is still on screen — not left to a debounce or to the unmount, which
    // in a browser only comes after the closing animation.
    expect(writes).toEqual([{ dialogOnScreen: true }])
    expect(storedDraft()?.data).toMatchObject({ names: "QA-one\nQA-two", resourceLinkDrafts: { RAW_FOOTAGE: "https://example.invalid/QA-raw" } })
    await waitClosed()

    dialog = await openSeveral()
    expect(within(dialog).getByText("Draft restored")).toBeInTheDocument()
    expect(namesBox(dialog)).toHaveValue("QA-one\nQA-two")
    expect(field(dialog, "Raw footage")).toHaveValue("https://example.invalid/QA-raw")
  })

  it("creates with free text from both added items and unfinished resource inputs", async () => {
    vi.mocked(createTasksInScope).mockResolvedValue({ ids: ["t-1", "t-2"] })
    render(<Harness scope={PROJECT_12} />)
    const dialog = await openSeveral()
    fireEvent.change(namesBox(dialog), { target: { value: "QA-one\nQA-two" } })
    fireEvent.change(field(dialog, "Raw footage"), { target: { value: "Cảnh quay khách gửi" } })
    fireEvent.click(within(within(dialog).getByRole("region", { name: "Raw footage" })).getByRole("button", { name: "Add" }))
    await waitFor(() => expect(field(dialog, "Raw footage")).toHaveValue(""))
    const fields = [["B-rolls", "BROLLS", "Thêm cảnh phòng khám"], ["Collect files", "COLLECT_FILES", "drive.google.com/example"], ["Submission folder", "SUBMISSION_FOLDER", "Bàn giao tại đây"], ["References", "REFERENCES", "Giữ phong cách cũ | màu xanh"]]
    for (const [label, , value] of fields) fireEvent.change(field(dialog, label), { target: { value } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Create 2 tasks" }))
    await waitClosed()
    expect(createTasksInScope).toHaveBeenCalledWith("ws-1", PROJECT_12, expect.objectContaining({
      titles: ["QA-one", "QA-two"],
      extras: expect.objectContaining({ resourceItems: [
        { slot: "RAW_FOOTAGE", kind: "URL", url: "Cảnh quay khách gửi" },
        ...fields.map(([, slot, url]) => ({ slot, kind: "URL", url })),
      ] }),
    }))
  })

  it("restores every field of the form", async () => {
    writeCreateTaskDraft(severalKey(), FULL_DRAFT, "project:12", Date.now())
    render(<Harness scope={PROJECT_12} />)

    const dialog = await openSeveral()
    expect(within(dialog).getByText("Draft restored")).toBeInTheDocument()
    expect(namesBox(dialog)).toHaveValue("QA-one\nQA-two")
    expect(within(dialog).getByRole("link", { name: "https://example.invalid/QA-raw" })).toHaveAttribute("href", "https://example.invalid/QA-raw")
    expect(within(dialog).getByRole("link", { name: "https://example.invalid/QA-broll" })).toHaveAttribute("href", "https://example.invalid/QA-broll")
    expect(within(dialog).getByRole("link", { name: "https://example.invalid/QA-collect" })).toHaveAttribute("href", "https://example.invalid/QA-collect")
    expect(within(dialog).getByRole("link", { name: "https://example.invalid/QA-submit" })).toHaveAttribute("href", "https://example.invalid/QA-submit")
    expect(within(dialog).getByRole("link", { name: "https://example.invalid/QA-ref" })).toHaveAttribute("href", "https://example.invalid/QA-ref")
    expect(amount(dialog, "Client price")).toHaveValue("120.5")
    expect(amount(dialog, "Editor pay")).toHaveValue("750.000")
    expect(within(dialog).getByLabelText("Deadline time")).toHaveValue("09:30")
    expect(within(dialog).getByRole("button", { name: "Create 2 tasks" })).toBeEnabled()
  })

  it.each([
    ["warns when the editor reward is more than the job price brings in", "5", 150000, true],
    ["stays quiet when the job price covers the editor reward", "20", 150000, false],
    ["stays quiet while no job price is entered yet", "", 150000, false],
  ])("BUG-S3-002: %s", async (_name, usdText, wage, warns) => {
    session.usdRate = 25000
    writeCreateTaskDraft(severalKey(), { ...FULL_DRAFT, usdText, wage }, "project:12", Date.now())
    render(<Harness scope={PROJECT_12} />)
    const dialog = await openSeveral()
    const warning = within(dialog).queryByText("The editor is paid more than the client pays for this task.")
    if (warns) expect(warning).toBeInTheDocument()
    else expect(warning).not.toBeInTheDocument()
  })

  it("ignores and removes the draft once 3 minutes passed since the last edit", async () => {
    render(<Harness scope={PROJECT_12} />)
    let dialog = await openSeveral()
    fireEvent.change(namesBox(dialog), { target: { value: "QA-one" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
    await waitClosed()

    vi.setSystemTime(T0.getTime() + CREATE_TASK_DRAFT_TTL_MS)
    dialog = await openSeveral()
    expect(within(dialog).queryByText("Draft restored")).not.toBeInTheDocument()
    expect(namesBox(dialog)).toHaveValue("")
    expect(localStorage.getItem(severalKey())).toBeNull()
  })

  it("[ADD-22] a successful create clears the draft: reopening shows an empty form and no notice", async () => {
    writeCreateTaskDraft(severalKey(), FULL_DRAFT, "project:12", Date.now())
    vi.mocked(createTasksInScope).mockResolvedValue({ ids: ["t-1", "t-2"] })
    render(<Harness scope={PROJECT_12} />)

    let dialog = await openSeveral()
    fireEvent.click(within(dialog).getByRole("button", { name: "Create 2 tasks" }))
    await waitClosed()
    expect(createTasksInScope).toHaveBeenCalledWith(
      "ws-1",
      PROJECT_12,
      expect.objectContaining({ kind: "DOCUMENT", titles: ["QA-one", "QA-two"], type: "Brief" }),
    )
    expect(localStorage.getItem(severalKey())).toBeNull()

    // [ADD-06]: the next create starts clean.
    dialog = await openSeveral()
    expect(within(dialog).queryByText("Draft restored")).not.toBeInTheDocument()
    expect(namesBox(dialog)).toHaveValue("")
    expect(field(dialog, "Raw footage")).toHaveValue("")
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
    await waitClosed()
    expect(localStorage.getItem(severalKey())).toBeNull()
  })

  it("a failed create keeps the draft; Cancel is off while the create is in flight", async () => {
    let settle: (value: { error: string }) => void = () => {}
    vi.mocked(createTasksInScope).mockImplementation(() => new Promise((resolve) => (settle = resolve)))
    render(<Harness scope={PROJECT_12} />)

    let dialog = await openSeveral()
    fireEvent.change(namesBox(dialog), { target: { value: "QA-one" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Create 1 task" }))
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled()
    fireEvent.keyDown(dialog, { key: "Escape" })
    expect(screen.getByRole("dialog")).toBeInTheDocument()

    settle({ error: "Couldn't create the task." })
    expect(await within(dialog).findByText("Couldn't create the task.")).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
    await waitClosed()
    expect(storedDraft()?.data.names).toBe("QA-one")

    dialog = await openSeveral()
    expect(within(dialog).getByText("Draft restored")).toBeInTheDocument()
    expect(namesBox(dialog)).toHaveValue("QA-one")
  })

  it("Discard clears the draft and empties the form", async () => {
    writeCreateTaskDraft(severalKey(), FULL_DRAFT, "project:12", Date.now())
    render(<Harness scope={PROJECT_12} />)

    let dialog = await openSeveral()
    fireEvent.click(within(dialog).getByRole("button", { name: "Discard" }))
    expect(within(dialog).queryByText("Draft restored")).not.toBeInTheDocument()
    expect(namesBox(dialog)).toHaveValue("")
    expect(field(dialog, "Raw footage")).toHaveValue("")
    expect(localStorage.getItem(severalKey())).toBeNull()

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
    await waitClosed()
    expect(localStorage.getItem(severalKey())).toBeNull()
    dialog = await openSeveral()
    expect(within(dialog).queryByText("Draft restored")).not.toBeInTheDocument()
  })

  it("keeps each project's (and folder's) draft to itself, apart from the Tasks page", async () => {
    const { rerender } = render(<Harness scope={PROJECT_12} />)
    let dialog = await openSeveral()
    fireEvent.change(namesBox(dialog), { target: { value: "QA-project-12" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
    await waitClosed()

    for (const scope of [{ clientId: 13 }, { clientId: 12, folderId: "f-1" }, undefined]) {
      rerender(<Harness scope={scope} />)
      dialog = await openSeveral()
      expect(within(dialog).queryByText("Draft restored")).not.toBeInTheDocument()
      expect(namesBox(dialog)).toHaveValue("")
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
      await waitClosed()
    }

    rerender(<Harness scope={PROJECT_12} />)
    dialog = await openSeveral()
    expect(namesBox(dialog)).toHaveValue("QA-project-12")
  })

  it("never restores another user's draft", async () => {
    writeCreateTaskDraft(severalKey("project:12", "u-2"), FULL_DRAFT, "project:12", Date.now())
    writeCreateTaskDraft(severalKey("project:12", "u-1", "ws-2"), FULL_DRAFT, "project:12", Date.now())
    render(<Harness scope={PROJECT_12} />)
    const dialog = await openSeveral()
    expect(within(dialog).queryByText("Draft restored")).not.toBeInTheDocument()
    expect(namesBox(dialog)).toHaveValue("")
  })

  it("opens empty on a corrupt draft and removes it", async () => {
    localStorage.setItem(severalKey(), JSON.stringify({ v: 1, savedAt: Date.now(), preset: "project:12", data: { kind: 7 } }))
    render(<Harness scope={PROJECT_12} />)
    const dialog = await openSeveral()
    expect(within(dialog).queryByText("Draft restored")).not.toBeInTheDocument()
    expect(localStorage.getItem(severalKey())).toBeNull()
  })
})

describe("Several tasks Manager (QA VQ-16)", () => {
  /** The trigger under a field label (a combobox button, not an input). */
  function picker(dialog: HTMLElement, label: string): HTMLElement {
    const trigger = within(dialog).getByText(label).parentElement?.querySelector("button")
    if (!trigger) throw new Error(`no picker under ${label}`)
    return trigger
  }

  it("shows \"You (default)\" and creates with no managerId when nobody is picked — the creator manages the tasks", async () => {
    vi.mocked(createTasksInScope).mockResolvedValue({ ids: ["t-1"] })
    render(<Harness scope={PROJECT_12} />)

    const dialog = await openSeveral()
    expect(picker(dialog, "Manager")).toHaveTextContent("You (default)")
    fireEvent.change(namesBox(dialog), { target: { value: "QA-one" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Create 1 task" }))
    await waitClosed()
    const input = vi.mocked(createTasksInScope).mock.calls[0][2]
    expect(input.managerId).toBeUndefined()
  })

  it("sends the picked Manager with every task, and keeps it in the draft", async () => {
    writeCreateTaskDraft(severalKey(), { ...FULL_DRAFT, managerId: "u-mgr" }, "project:12", Date.now())
    vi.mocked(createTasksInScope).mockResolvedValue({ ids: ["t-1", "t-2"] })
    render(<Harness scope={PROJECT_12} />)

    const dialog = await openSeveral()
    expect(within(dialog).getByText("Draft restored")).toBeInTheDocument()
    expect(picker(dialog, "Manager")).toHaveTextContent("QA Manager")
    fireEvent.click(within(dialog).getByRole("button", { name: "Create 2 tasks" }))
    await waitClosed()
    expect(createTasksInScope).toHaveBeenCalledWith(
      "ws-1",
      PROJECT_12,
      expect.objectContaining({ titles: ["QA-one", "QA-two"], managerId: "u-mgr", assigneeId: "u-1" }),
    )
  })

  it("offers only owners and admins as Manager; the Editor list keeps everyone", async () => {
    render(<Harness scope={PROJECT_12} />)
    const dialog = await openSeveral()

    fireEvent.click(picker(dialog, "Manager"))
    const managerOptions = (await screen.findAllByRole("option")).map((o) => o.textContent ?? "")
    expect(managerOptions.some((t) => t.includes("QA Manager"))).toBe(true)
    expect(managerOptions.some((t) => t.includes("QA Owner"))).toBe(true)
    expect(managerOptions.some((t) => t.includes("QA Editor"))).toBe(false)
  })

  it("Discard empties the Manager too", async () => {
    writeCreateTaskDraft(severalKey(), { ...FULL_DRAFT, managerId: "u-mgr" }, "project:12", Date.now())
    render(<Harness scope={PROJECT_12} />)
    const dialog = await openSeveral()
    expect(picker(dialog, "Manager")).toHaveTextContent("QA Manager")
    fireEvent.click(within(dialog).getByRole("button", { name: "Discard" }))
    expect(picker(dialog, "Manager")).toHaveTextContent("You (default)")
  })
})

describe("Several tasks Period (payroll period round C)", () => {
  function periodTrigger(dialog: HTMLElement) {
    return within(dialog).getByRole("combobox", { name: "Period" })
  }

  it("preselects the newest open period and sends nothing when it is kept (the server's default)", async () => {
    vi.mocked(createTasksInScope).mockResolvedValue({ ids: ["t-1"] })
    render(<Harness scope={PROJECT_12} />)

    const dialog = await openSeveral()
    await waitFor(() => expect(periodTrigger(dialog)).toHaveTextContent("November 2026"))
    fireEvent.change(namesBox(dialog), { target: { value: "QA-one" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Create 1 task" }))
    await waitClosed()
    expect(vi.mocked(createTasksInScope).mock.calls[0][2].payrollPeriodId).toBeUndefined()
  })

  it("sends the picked open period with every task, and keeps it in the draft", async () => {
    vi.mocked(createTasksInScope).mockResolvedValue({ ids: ["t-1", "t-2"] })
    render(<Harness scope={PROJECT_12} />)

    const dialog = await openSeveral()
    await waitFor(() => expect(periodTrigger(dialog)).toBeEnabled())
    fireEvent.click(periodTrigger(dialog))
    const list = await screen.findByRole("listbox")
    expect(within(list).queryByRole("option", { name: /September 2026/ })).not.toBeInTheDocument()
    const october = within(list).getByRole("option", { name: /October 2026/ })
    fireEvent.pointerDown(october)
    fireEvent.click(october)
    await waitFor(() => expect(periodTrigger(dialog)).toHaveTextContent("October 2026"))
    fireEvent.change(namesBox(dialog), { target: { value: "QA-one\nQA-two" } })
    await waitFor(() => expect(storedDraft()?.data.payrollPeriodId).toBe("pp-oct"))

    fireEvent.click(within(dialog).getByRole("button", { name: "Create 2 tasks" }))
    await waitClosed()
    expect(createTasksInScope).toHaveBeenCalledWith(
      "ws-1",
      PROJECT_12,
      expect.objectContaining({ titles: ["QA-one", "QA-two"], payrollPeriodId: "pp-oct" }),
    )
  })

  it("a restored period that is no longer open goes as the default", async () => {
    writeCreateTaskDraft(severalKey(), { ...FULL_DRAFT, payrollPeriodId: "pp-sep" }, "project:12", Date.now())
    vi.mocked(createTasksInScope).mockResolvedValue({ ids: ["t-1", "t-2"] })
    render(<Harness scope={PROJECT_12} />)

    const dialog = await openSeveral()
    await waitFor(() => expect(periodTrigger(dialog)).toHaveTextContent("November 2026"))
    fireEvent.click(within(dialog).getByRole("button", { name: "Create 2 tasks" }))
    await waitClosed()
    expect(vi.mocked(createTasksInScope).mock.calls[0][2].payrollPeriodId).toBeUndefined()
  })

  it("a workspace without any period still creates, and says the tasks get none", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(okResponse(emptyPeriodList()))
    vi.mocked(createTasksInScope).mockResolvedValue({ ids: ["t-1"] })
    render(<Harness scope={PROJECT_12} />)

    const dialog = await openSeveral()
    expect(await within(dialog).findByText("No periods yet")).toBeInTheDocument()
    // What it means for the tasks stays in view; where they then show waits behind the (?) on the Period label.
    expect(within(dialog).getByText("The tasks are created without a period.")).toBeVisible()
    expect(within(dialog).getByRole("button", { name: "About Period" })).toHaveAccessibleDescription(
      "They show under Tasks without a period on the Salary page."
    )
    expect(within(dialog).getByText("They show under Tasks without a period on the Salary page.")).not.toBeVisible()
    fireEvent.change(namesBox(dialog), { target: { value: "QA-one" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Create 1 task" }))
    await waitClosed()
    expect(vi.mocked(createTasksInScope).mock.calls[0][2].payrollPeriodId).toBeUndefined()
  })

  it("Discard goes back to the default period", async () => {
    writeCreateTaskDraft(severalKey(), { ...FULL_DRAFT, payrollPeriodId: "pp-oct" }, "project:12", Date.now())
    render(<Harness scope={PROJECT_12} />)
    const dialog = await openSeveral()
    await waitFor(() => expect(periodTrigger(dialog)).toHaveTextContent("October 2026"))
    fireEvent.click(within(dialog).getByRole("button", { name: "Discard" }))
    await waitFor(() => expect(periodTrigger(dialog)).toHaveTextContent("November 2026"))
  })
})

describe("Several tasks — what the form does waits behind a (?) (help tips)", () => {
  it("the dialog's description is the title's tip, and the dialog is still described by it", async () => {
    render(<Harness scope={PROJECT_12} />)
    const dialog = await openSeveral()
    const help = "Everything below is shared by every task — one task per name in the list."

    expect(within(dialog).getByRole("button", { name: "About Create several tasks" })).toHaveAccessibleDescription(help)
    expect(dialog).toHaveAccessibleDescription(help)
    // Not printed: only the tip's hidden description and the dialog's screen-reader-only description hold it.
    const copies = within(dialog).getAllByText(help)
    expect(copies).toHaveLength(2)
    for (const node of copies) expect(node.hidden || node.classList.contains("sr-only")).toBe(true)
  })

  it("Resources & notes says it is copied onto every task in its tip; the task list keeps its instruction", async () => {
    render(<Harness scope={PROJECT_12} />)
    const dialog = await openSeveral()

    expect(within(dialog).getByRole("button", { name: "About Resources & notes" })).toHaveAccessibleDescription(
      "Copied onto every task."
    )
    expect(within(dialog).getByText("Copied onto every task.")).not.toBeVisible()
    expect(within(dialog).getByText("Paste the video names — one per line")).toBeVisible()
  })

  it("the footer's state line stays printed", async () => {
    render(<Harness scope={PROJECT_12} />)
    const dialog = await openSeveral()
    expect(within(dialog).getByText("Add at least one name to the task list.")).toBeVisible()
  })
})

describe("Several tasks pricing: the currency of the price and of the editor's pay", () => {
  const OVERPAID = "The editor is paid more than the client pays for this task."
  const NEW_KEYS = ["clientCurrency", "clientPrice", "editorCurrency", "editorAmount"]

  function createdExtras() {
    return vi.mocked(createTasksInScope).mock.calls[0][2].extras ?? {}
  }

  it("restores a draft from before currencies as dollars and dong, and creates with exactly the old fields", async () => {
    const older: Record<string, unknown> = { ...FULL_DRAFT }
    delete older.clientCurrency
    delete older.editorCurrency
    writeCreateTaskDraft(severalKey(), older, "project:12", Date.now())
    vi.mocked(createTasksInScope).mockResolvedValue({ ids: ["t-1", "t-2"] })
    render(<Harness scope={PROJECT_12} />)

    const dialog = await openSeveral()
    expect(within(dialog).getByText("Draft restored")).toBeInTheDocument()
    expect(currencyPicker(dialog, "Client price currency")).toHaveTextContent("$ USD")
    expect(amount(dialog, "Client price")).toHaveValue("120.5")
    expect(currencyPicker(dialog, "Editor pay currency")).toHaveTextContent("đ VND")
    expect(amount(dialog, "Editor pay")).toHaveValue("750.000")

    fireEvent.click(within(dialog).getByRole("button", { name: "Create 2 tasks" }))
    await waitClosed()
    const extras = createdExtras()
    expect(extras).toMatchObject({ jobPriceUSD: 120.5, wageVND: 750000 })
    for (const key of NEW_KEYS) expect(extras).not.toHaveProperty(key)
  })

  it("restores the currencies a newer draft was typed in", async () => {
    writeCreateTaskDraft(
      severalKey(),
      { ...FULL_DRAFT, clientCurrency: "EUR", usdText: "1,250.5", editorCurrency: "USD", wage: 40.5 },
      "project:12",
      Date.now(),
    )
    render(<Harness scope={PROJECT_12} />)

    const dialog = await openSeveral()
    expect(currencyPicker(dialog, "Client price currency")).toHaveTextContent("€ EUR")
    expect(amount(dialog, "Client price")).toHaveValue("1,250.5")
    expect(currencyPicker(dialog, "Editor pay currency")).toHaveTextContent("$ USD")
    expect(amount(dialog, "Editor pay")).toHaveValue("40.5")
  })

  it("keeps a picked currency in the draft when closed, and brings it back", async () => {
    render(<Harness scope={PROJECT_12} />)

    let dialog = await openSeveral()
    await pickCurrency(dialog, "Client price currency", /Euro/)
    fireEvent.change(amount(dialog, "Client price"), { target: { value: "1250.5" } })
    await pickCurrency(dialog, "Editor pay currency", /US Dollar/)
    fireEvent.change(amount(dialog, "Editor pay"), { target: { value: "40" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
    await waitClosed()
    expect(storedDraft()?.data).toMatchObject({ clientCurrency: "EUR", usdText: "1,250.5", editorCurrency: "USD", wage: 40 })

    dialog = await openSeveral()
    expect(within(dialog).getByText("Draft restored")).toBeInTheDocument()
    expect(currencyPicker(dialog, "Client price currency")).toHaveTextContent("€ EUR")
    expect(amount(dialog, "Client price")).toHaveValue("1,250.5")
    expect(currencyPicker(dialog, "Editor pay currency")).toHaveTextContent("$ USD")
    expect(amount(dialog, "Editor pay")).toHaveValue("40")
  })

  it("only a currency changed is still a draft", async () => {
    render(<Harness scope={PROJECT_12} />)
    const dialog = await openSeveral()
    await pickCurrency(dialog, "Editor pay currency", /US Dollar/)
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
    await waitClosed()
    expect(storedDraft()?.data).toMatchObject({ clientCurrency: "USD", editorCurrency: "USD", wage: 0, usdText: "" })
  })

  it("keeps a pay still being typed in the draft: a dangling separator is dropped, not the whole amount", async () => {
    render(<Harness scope={PROJECT_12} />)

    let dialog = await openSeveral()
    fireEvent.change(amount(dialog, "Editor pay"), { target: { value: "750000," } })
    expect(amount(dialog, "Editor pay")).toHaveValue("750.000,")
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
    await waitClosed()
    expect(storedDraft()?.data).toMatchObject({ editorCurrency: "VND", wage: 750000 })

    dialog = await openSeveral()
    expect(amount(dialog, "Editor pay")).toHaveValue("750.000")
    await pickCurrency(dialog, "Editor pay currency", /US Dollar/)
    fireEvent.change(amount(dialog, "Editor pay"), { target: { value: "40." } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
    await waitClosed()
    expect(storedDraft()?.data).toMatchObject({ editorCurrency: "USD", wage: 40 })
  })

  it("creates with the price and the pay in other currencies: the four fields the server converts, none of the old", async () => {
    writeCreateTaskDraft(
      severalKey(),
      { ...FULL_DRAFT, clientCurrency: "EUR", usdText: "100", editorCurrency: "USD", wage: 40 },
      "project:12",
      Date.now(),
    )
    vi.mocked(createTasksInScope).mockResolvedValue({ ids: ["t-1", "t-2"] })
    render(<Harness scope={PROJECT_12} />)

    const dialog = await openSeveral()
    fireEvent.click(within(dialog).getByRole("button", { name: "Create 2 tasks" }))
    await waitClosed()
    const extras = createdExtras()
    expect(extras).toMatchObject({ clientCurrency: "EUR", clientPrice: 100, editorCurrency: "USD", editorAmount: 40 })
    for (const key of ["jobPriceUSD", "wageVND", "value", "exchangeRate"]) expect(extras).not.toHaveProperty(key)
    expect(localStorage.getItem(severalKey())).toBeNull()
  })

  it("a dong price with cents goes as typed, in dong", async () => {
    vi.mocked(createTasksInScope).mockResolvedValue({ ids: ["t-1"] })
    render(<Harness scope={PROJECT_12} />)

    const dialog = await openSeveral()
    fireEvent.change(namesBox(dialog), { target: { value: "QA-one" } })
    await pickCurrency(dialog, "Client price currency", /Vietnamese Dong/)
    fireEvent.change(amount(dialog, "Client price"), { target: { value: "2600000,5" } })
    expect(amount(dialog, "Client price")).toHaveValue("2.600.000,5")
    fireEvent.change(amount(dialog, "Editor pay"), { target: { value: "500000" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Create 1 task" }))
    await waitClosed()
    expect(createdExtras()).toMatchObject({ clientCurrency: "VND", clientPrice: 2600000.5, editorCurrency: "VND", editorAmount: 500000 })
  })

  it("an amount it can't read stops the create with the Pricing cell's message, and nothing is sent", async () => {
    writeCreateTaskDraft(severalKey(), FULL_DRAFT, "project:12", Date.now())
    render(<Harness scope={PROJECT_12} />)

    const dialog = await openSeveral()
    fireEvent.change(amount(dialog, "Client price"), { target: { value: "120." } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Create 2 tasks" }))
    expect(await within(dialog).findByText(INVALID_AMOUNT)).toBeInTheDocument()
    expect(createTasksInScope).not.toHaveBeenCalled()
    expect(screen.getByRole("dialog")).toBeInTheDocument()

    fireEvent.change(amount(dialog, "Client price"), { target: { value: "120.5" } })
    expect(within(dialog).queryByText(INVALID_AMOUNT)).not.toBeInTheDocument()
  })

  it("previews revenue and the editor's share across currencies, and warns when the pay is more", async () => {
    session.usdRate = 26000
    session.rates = { AUD: 17000, EUR: 28000 }
    writeCreateTaskDraft(
      severalKey(),
      { ...FULL_DRAFT, clientCurrency: "AUD", usdText: "10", editorCurrency: "USD", wage: 10 },
      "project:12",
      Date.now(),
    )
    render(<Harness scope={PROJECT_12} />)

    const dialog = await openSeveral()
    expect(within(dialog).getByText("1 AUD = 17.000 đ · 1 USD = 26.000 đ")).toBeInTheDocument()
    // 10 AUD → 6,54 USD → 170.040 đ; 10 USD → 260.000 đ
    expect(within(dialog).getByText("170.040 đ")).toBeInTheDocument()
    expect(within(dialog).getByText("152.9%")).toBeInTheDocument()
    expect(within(dialog).getByText(OVERPAID)).toBeInTheDocument()

    fireEvent.change(amount(dialog, "Client price"), { target: { value: "100" } })
    // 100 AUD → 65,38 USD → 1.699.880 đ
    expect(within(dialog).getByText("1.699.880 đ")).toBeInTheDocument()
    expect(within(dialog).queryByText(OVERPAID)).not.toBeInTheDocument()
  })

  describe("price templates (USD and VND only)", () => {
    const TEMPLATE: PriceTemplateResponse = {
      id: "pt-1",
      name: "QA-Standard",
      priceUSD: 120,
      wageVND: 750000,
      sortOrder: 0,
      createdAt: "2026-10-01T00:00:00Z",
    }

    async function openTemplates(dialog: HTMLElement) {
      fireEvent.click(within(dialog).getByRole("button", { name: "Templates" }))
      return screen.findByRole("menu")
    }

    it("can't save another currency as a template, and says why", async () => {
      writeCreateTaskDraft(severalKey(), { ...FULL_DRAFT, clientCurrency: "EUR", usdText: "100" }, "project:12", Date.now())
      render(<Harness scope={PROJECT_12} />)

      const dialog = await openSeveral()
      const menu = await openTemplates(dialog)
      expect(within(menu).getByText("Templates save USD and VND prices only.")).toBeInTheDocument()
      fireEvent.change(within(menu).getByPlaceholderText("Save current prices as…"), { target: { value: "QA-Euro" } })
      expect(within(menu).getByRole("button", { name: "Save" })).toBeDisabled()
      expect(createPriceTemplate).not.toHaveBeenCalled()
    })

    it("picking a template fills both amounts and switches them back to USD and VND", async () => {
      vi.mocked(getPriceTemplates).mockResolvedValue(ok([TEMPLATE]))
      writeCreateTaskDraft(
        severalKey(),
        { ...FULL_DRAFT, clientCurrency: "EUR", usdText: "100", editorCurrency: "AUD", wage: 50 },
        "project:12",
        Date.now(),
      )
      render(<Harness scope={PROJECT_12} />)

      const dialog = await openSeveral()
      const menu = await openTemplates(dialog)
      // The row still reads in dollars and dong.
      const row = await within(menu).findByRole("menuitem", { name: /QA-Standard/ })
      expect(row).toHaveTextContent("$120 · 750.000 đ")
      fireEvent.click(row)

      await waitFor(() => expect(currencyPicker(dialog, "Client price currency")).toHaveTextContent("$ USD"))
      expect(amount(dialog, "Client price")).toHaveValue("120")
      expect(currencyPicker(dialog, "Editor pay currency")).toHaveTextContent("đ VND")
      expect(amount(dialog, "Editor pay")).toHaveValue("750.000")
    })

    it("a template without a pay keeps the editor's currency and amount", async () => {
      vi.mocked(getPriceTemplates).mockResolvedValue(ok([{ ...TEMPLATE, wageVND: null }]))
      writeCreateTaskDraft(
        severalKey(),
        { ...FULL_DRAFT, clientCurrency: "EUR", usdText: "100", editorCurrency: "AUD", wage: 50 },
        "project:12",
        Date.now(),
      )
      render(<Harness scope={PROJECT_12} />)

      const dialog = await openSeveral()
      const menu = await openTemplates(dialog)
      fireEvent.click(await within(menu).findByRole("menuitem", { name: /QA-Standard/ }))

      await waitFor(() => expect(amount(dialog, "Client price")).toHaveValue("120"))
      expect(currencyPicker(dialog, "Editor pay currency")).toHaveTextContent("A$ AUD")
      expect(amount(dialog, "Editor pay")).toHaveValue("50")
    })

    it("saves dollars and dong as before", async () => {
      vi.mocked(createPriceTemplate).mockResolvedValue(ok({ ...TEMPLATE, id: "pt-2", name: "QA-New", priceUSD: 120.5 }))
      writeCreateTaskDraft(severalKey(), FULL_DRAFT, "project:12", Date.now())
      render(<Harness scope={PROJECT_12} />)

      const dialog = await openSeveral()
      const menu = await openTemplates(dialog)
      expect(within(menu).queryByText("Templates save USD and VND prices only.")).not.toBeInTheDocument()
      fireEvent.change(within(menu).getByPlaceholderText("Save current prices as…"), { target: { value: "QA-New" } })
      fireEvent.click(within(menu).getByRole("button", { name: "Save" }))
      await waitFor(() =>
        expect(createPriceTemplate).toHaveBeenCalledWith("ws-1", { name: "QA-New", priceUSD: 120.5, wageVND: 750000 }),
      )
    })
  })
})

describe("Several tasks — copying the notes", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("copies the notes as HTML and as plain text with a line per block and links spelled out", async () => {
    const write = vi.fn(async () => {})
    const writeText = vi.fn(async () => {})
    class FakeClipboardItem {
      constructor(public items: Record<string, Blob>) {}
    }
    vi.stubGlobal("ClipboardItem", FakeClipboardItem)
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { write, writeText } })
    writeCreateTaskDraft(
      severalKey(),
      { ...FULL_DRAFT, notes: '<div>Hook <b>first</b></div><div>See <a href="https://ref.example/a">the ref</a></div><script>x()</script>' },
      "project:12",
      Date.now(),
    )
    render(<Harness scope={PROJECT_12} />)
    const dialog = await openSeveral()

    fireEvent.click(within(dialog).getByRole("button", { name: "Copy" }))
    await waitFor(() => expect(write).toHaveBeenCalledTimes(1))
    const [item] = (write.mock.calls[0] as unknown as [FakeClipboardItem[]])[0]
    const html = await item.items["text/html"].text()
    expect(html).toContain("<b>first</b>")
    expect(html).toContain('href="https://ref.example/a"')
    expect(html).not.toContain("script")
    expect(await item.items["text/plain"].text()).toBe("Hook first\nSee the ref (https://ref.example/a)")
    expect(writeText).not.toHaveBeenCalled()
  })
})

describe("BulkCreateDialog — who the tasks can go to", () => {
  const picker = (dialog: HTMLElement, text: string) =>
    within(dialog).getAllByRole("combobox").find((el) => el.textContent?.includes(text))!

  beforeEach(() => {
    vi.mocked(getAssignableOutsiders).mockReset().mockResolvedValue(okResponse([]))
  })

  it("offers the agency's other people as Editor, for this folder", async () => {
    vi.mocked(getAssignableOutsiders).mockResolvedValue(
      okResponse([{ userId: "u-nam", username: "nam", displayName: "Nam Pham", avatarUrl: null }])
    )
    render(<Harness scope={PROJECT_12} />)
    const dialog = await openSeveral()

    fireEvent.click(picker(dialog, "Leave blank — goes to the task queue"))

    expect(await screen.findByRole("option", { name: /Nam Pham/ })).toBeInTheDocument()
    expect(getAssignableOutsiders).toHaveBeenCalledWith("ws-1")
  })

  it("keeps the Manager to the folder's own Owners and Supervisors", async () => {
    render(<Harness scope={PROJECT_12} />)
    const dialog = await openSeveral()

    fireEvent.click(picker(dialog, "You (default)"))

    expect(await screen.findByRole("option", { name: /QA Manager/ })).toBeInTheDocument()
    expect(getAssignableOutsiders).not.toHaveBeenCalled()
  })
})
