import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ApiError } from "@/lib/api/client"
import { bulkUpdateTasks, createClient, createTask, createTaskBatch, setTaskTags } from "@/lib/api"
import type { ApiResponse, BulkTaskLinks, CreateTaskRequest, ExchangeRates } from "@/lib/api"
import { formatMoney } from "@/lib/currency"
import { deadlinePayload } from "@/lib/deadline"
import { displayAmount, payVnd, quoteVnd, readPricingAmount } from "@/lib/pricing-amount"
import { parseTaskReferences, parseTaskResources } from "@/lib/task-resources"
import { createTaskRequest, createTasks } from "@/components/dashboard/create-task/create-task-request"
import { createTasksInScope } from "@/components/dashboard/create-task/new-task-menu"
import { submitTaskWizard, wizardTaskFields } from "@/components/dashboard/create-task/submit-wizard"
import {
  DEFAULT_PRICING,
  INVALID_AMOUNT,
  pricingRequest,
  type PricingValue,
} from "@/components/dashboard/create-task/pricing-values"
import { emptyCreateTaskForm, type CreateTaskFormData } from "@/components/dashboard/create-task/types"

// QA VQ-16 — the web half of the create round trip: wizard / "Several tasks" fields → the ONE create request → a fake
// server that stores them the way the API does (TaskCreateMapper + TaskResourceFormat) → read back with the same
// parsers the task detail uses. Every value must come back in its own field, in ONE call, with nothing dropped.

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    createTask: vi.fn(),
    createTaskBatch: vi.fn(),
    bulkUpdateTasks: vi.fn(),
    createClient: vi.fn(),
    setTaskTags: vi.fn(),
  }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

/** What the server keeps of one created task — the fields the detail reads. */
interface StoredTask {
  id: string
  title: string
  managerId: string | null
  assigneeId: string | null
  clientId: number | null
  deadline: string | null
  /** V103 — an all-day deadline's date and the zone it was picked in. */
  deadlineDate: string | null
  deadlineTimeZone: string | null
  type: string | null
  kind: string | null
  jobPriceUSD: number | null
  wageVND: number | null
  notesEn: string | null
  collectFilesLink: string | null
  /** The Delivery folder — must stay empty at creation ([ADD-02] b). */
  fileLink: string | null
  resources: string
  references: string
}

// TaskResourceFormat.packResources / packReferences on the server, as written there.
function packResources(links: BulkTaskLinks = {}) {
  const raw = links.linkRaw?.trim() ?? ""
  const broll = links.linkBroll?.trim() ?? ""
  const submission = links.submissionFolder?.trim() ?? ""
  return raw || broll || submission ? `RAW: ${raw} | BROLL: ${broll} | SUBMISSION: ${submission}` : ""
}
function packReferences(links: BulkTaskLinks = {}) {
  const ref = links.referenceLink?.trim() ?? ""
  const script = links.scriptLink?.trim() ?? ""
  if (!ref && !script) return ""
  return script ? `REF:${ref} | SCRIPT:${script}` : ref
}

/** A fake API: stores each request the way TaskCreateMapper does and hands the ids back. */
function fakeServer() {
  const tasks: StoredTask[] = []
  const store = (row: CreateTaskRequest): string => {
    const id = `task-${tasks.length + 1}`
    tasks.push({
      id,
      title: row.title,
      managerId: row.managerId?.trim() || null,
      assigneeId: row.assigneeId ?? null,
      clientId: row.clientId ?? null,
      deadline: row.deadline ?? null,
      deadlineDate: row.deadlineDate ?? null,
      deadlineTimeZone: row.deadlineTimeZone ?? null,
      type: row.type ?? null,
      kind: row.kind ?? null,
      jobPriceUSD: row.jobPriceUSD ?? null,
      wageVND: row.wageVND ?? null,
      notesEn: row.notesEn ?? null,
      collectFilesLink: row.collectFilesLink ?? null,
      // The server never stores a Delivery folder at creation ([ADD-02] b), whatever a body carries.
      fileLink: null,
      resources: packResources(row.links),
      references: packReferences(row.links),
    })
    return id
  }
  vi.mocked(createTask).mockImplementation(async (_ws, body) => ok({ id: store(body) }) as never)
  vi.mocked(createTaskBatch).mockImplementation(
    async (_ws, body) => ok({ count: body.rows.length, taskIds: body.rows.map(store), skipped: null }) as never,
  )
  return tasks
}

/** Every wizard field, each with its own value — so a value showing up in the wrong field is caught. */
const FULL_FORM: CreateTaskFormData = {
  ...emptyCreateTaskForm,
  kind: "MEDIA",
  client: { kind: "existing", id: 42, label: "QA-Brand / QA-Project" },
  managerId: "u-manager",
  taskType: "Reel",
  deadline: "2099-01-31",
  assigneeId: "u-editor",
  videoNames: "QA-one",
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

/** The contract's table (backend report §3): wizard field → API field. */
const EXPECTED_REQUEST = {
  clientId: 42,
  managerId: "u-manager",
  assigneeId: "u-editor",
  // Was `deadline: "2099-01-31T00:00:00"` (Vietnam midnight = all day). The wizard picks a day, now sent as all day in
  // the creator's own zone (V103 form 1).
  deadlineDate: "2099-01-31",
  deadlineAllDay: true,
  deadlineTimeZone: "Asia/Tokyo",
  type: "Reel",
  kind: "MEDIA",
  jobPriceUSD: 150,
  wageVND: 900000,
  notesEn: "<p>QA notes</p>",
  collectFilesLink: "https://example.invalid/QA-collect",
  links: {
    linkRaw: "https://example.invalid/QA-raw",
    linkBroll: "https://example.invalid/QA-broll",
    submissionFolder: "https://example.invalid/QA-submit",
    referenceLink: "https://example.invalid/QA-ref",
    scriptLink: "https://example.invalid/QA-script",
  },
}

/** Read back as the task detail does, and check every wizard value is in its own field. */
function expectReadBack(task: StoredTask, title: string) {
  expect(task.title).toBe(title)
  expect(task.managerId).toBe("u-manager")
  expect(task.assigneeId).toBe("u-editor")
  expect(task.clientId).toBe(42)
  expect(task.deadline).toBeNull()
  expect(task.deadlineDate).toBe("2099-01-31")
  expect(task.deadlineTimeZone).toBe("Asia/Tokyo")
  expect(task.type).toBe("Reel")
  expect(task.jobPriceUSD).toBe(150)
  expect(task.wageVND).toBe(900000)
  expect(task.notesEn).toBe("<p>QA notes</p>")
  expect(task.collectFilesLink).toBe("https://example.invalid/QA-collect")
  expect(task.fileLink).toBeNull()
  expect(parseTaskResources(task.resources)).toEqual({
    raw: "https://example.invalid/QA-raw",
    broll: "https://example.invalid/QA-broll",
    submission: "https://example.invalid/QA-submit",
  })
  expect(parseTaskReferences(task.references)).toEqual({
    reference: "https://example.invalid/QA-ref",
    script: "https://example.invalid/QA-script",
  })
}

/** Every leaf string/number of a request, to prove no wizard value lands twice or nowhere. */
function leaves(value: unknown): unknown[] {
  if (value && typeof value === "object") return Object.values(value).flatMap(leaves)
  return value === undefined ? [] : [value]
}

afterEach(() => {
  vi.unstubAllEnvs()
})

beforeEach(() => {
  // The creator is in Tokyo: deadlines are written in their zone.
  vi.stubEnv("TZ", "Asia/Tokyo")
  vi.mocked(createTask).mockReset()
  vi.mocked(createTaskBatch).mockReset()
  vi.mocked(createClient).mockReset()
  vi.mocked(bulkUpdateTasks).mockReset()
  vi.mocked(setTaskTags).mockReset()
})

describe("the create-task wizard → API round trip (QA VQ-16)", () => {
  it("single task: every field, the Manager and the links go in the ONE create call and come back in their own fields", async () => {
    const tasks = fakeServer()
    const created = vi.fn()

    expect(await submitTaskWizard("ws-1", FULL_FORM, undefined, created)).toBeNull()

    expect(createTask).toHaveBeenCalledTimes(1)
    expect(createTask).toHaveBeenCalledWith("ws-1", { title: "QA-one", ...EXPECTED_REQUEST })
    expect(createTaskBatch).not.toHaveBeenCalled()
    expect(bulkUpdateTasks).not.toHaveBeenCalled()
    expect(created).toHaveBeenCalledWith(["task-1"])
    expect(tasks).toHaveLength(1)
    expectReadBack(tasks[0], "QA-one")
  })

  it("batch of two: each row carries exactly the single request's fields — notes, collect file, submission, Manager, links", async () => {
    const tasks = fakeServer()
    const created = vi.fn()

    expect(await submitTaskWizard("ws-1", { ...FULL_FORM, videoNames: "QA-one\n\nQA-two\n" }, undefined, created)).toBeNull()

    expect(createTask).not.toHaveBeenCalled()
    expect(bulkUpdateTasks).not.toHaveBeenCalled()
    expect(createTaskBatch).toHaveBeenCalledTimes(1)
    expect(createTaskBatch).toHaveBeenCalledWith("ws-1", {
      rows: [
        { title: "QA-one", ...EXPECTED_REQUEST },
        { title: "QA-two", ...EXPECTED_REQUEST },
      ],
      skipInvalid: false,
    })
    expect(created).toHaveBeenCalledWith(["task-1", "task-2"])
    expect(tasks).toHaveLength(2)
    expectReadBack(tasks[0], "QA-one")
    expectReadBack(tasks[1], "QA-two")
  })

  it("batch of one: a one-line list is the single call with the very same request a batch row would carry", async () => {
    const tasks = fakeServer()
    const fields = wizardTaskFields(FULL_FORM, 42)

    expect(await createTasks("ws-1", ["QA-one"], fields)).toEqual(["task-1"])

    const single = vi.mocked(createTask).mock.calls[0][1]
    expect(single).toEqual(createTaskRequest("QA-one", fields))
    expect(single).toEqual({ title: "QA-one", ...EXPECTED_REQUEST })
    expect(createTaskBatch).not.toHaveBeenCalled()
    expect(bulkUpdateTasks).not.toHaveBeenCalled()
    expectReadBack(tasks[0], "QA-one")
  })

  it("each wizard value reaches exactly one request field, and nothing is sent as the Delivery folder (fileLink)", () => {
    const request = createTaskRequest("QA-one", wizardTaskFields(FULL_FORM, 42))
    expect(request).not.toHaveProperty("fileLink")
    const sent = leaves(request)
    const typed: (keyof CreateTaskFormData)[] = [
      "managerId",
      "assigneeId",
      "taskType",
      "rawFootage",
      "collectedFile",
      "bRolls",
      "references",
      "submission",
      "script",
      "notes",
    ]
    for (const key of typed) {
      expect(sent.filter((v) => v === FULL_FORM[key]), key).toHaveLength(1)
    }
    expect(sent.filter((v) => v === 150)).toHaveLength(1)
    expect(sent.filter((v) => v === 900000)).toHaveLength(1)
  })

  it("leaves out what wasn't filled in — blank Manager/editor, no links — and trims the links", () => {
    const bare = createTaskRequest("QA-one", wizardTaskFields({ ...emptyCreateTaskForm, videoNames: "QA-one" }, undefined))
    expect(bare.managerId).toBeUndefined()
    // Payroll period round C: nothing picked = nothing sent — the server stamps the newest OPEN period (or none).
    expect(bare.payrollPeriodId).toBeUndefined()
    expect(bare.assigneeId).toBeUndefined()
    expect(bare.links).toBeUndefined()
    expect(bare.collectFilesLink).toBeUndefined()
    expect(bare.notesEn).toBeUndefined()

    const spaced = createTaskRequest(
      "QA-one",
      wizardTaskFields({ ...emptyCreateTaskForm, rawFootage: "  https://example.invalid/QA-raw  ", script: "   " }, undefined),
    )
    expect(spaced.links).toEqual({ linkRaw: "https://example.invalid/QA-raw" })
  })

  it("a refused create reports it in English and nothing as created — no half-made task without its links", async () => {
    vi.mocked(createTaskBatch).mockRejectedValue(
      new ApiError(400, "Manager phải là OWNER hoặc ADMIN đang hoạt động của workspace này", 1595),
    )
    const created = vi.fn()

    const message = await submitTaskWizard("ws-1", { ...FULL_FORM, videoNames: "QA-one\nQA-two" }, undefined, created)

    expect(message).toBe("The chosen manager isn't an Owner or Supervisor of this folder any more. Pick another manager.")
    expect(created).not.toHaveBeenCalled()
    expect(bulkUpdateTasks).not.toHaveBeenCalled()
  })
})

describe("createTasksInScope — the New Task menu and \"Several tasks\" (QA VQ-16)", () => {
  const extras = {
    jobPriceUSD: 150,
    wageVND: 900000,
    notesEn: "<p>QA notes</p>",
    collectFilesLink: "https://example.invalid/QA-collect",
    links: {
      linkRaw: "https://example.invalid/QA-raw",
      linkBroll: "https://example.invalid/QA-broll",
      submissionFolder: "https://example.invalid/QA-submit",
      referenceLink: "https://example.invalid/QA-ref",
    },
  }
  const shared = {
    clientId: 12,
    kind: "DOCUMENT",
    type: "Brief",
    // 09:30 in the creator's zone, with its offset (V103 form 2).
    deadline: "2099-01-31T09:30:00+09:00",
    deadlineAllDay: false,
    deadlineTimeZone: "Asia/Tokyo",
    assigneeId: "u-editor",
    ...extras,
  }

  it("one line: the single call, with the links inside it", async () => {
    fakeServer()
    const result = await createTasksInScope("ws-1", { clientId: 12 }, {
      kind: "DOCUMENT",
      titles: ["QA-one"],
      type: "Brief",
      deadline: deadlinePayload("2099-01-31", "09:30") ?? undefined,
      assigneeId: "u-editor",
      extras,
    })

    expect(result).toEqual({ ids: ["task-1"], warning: undefined })
    expect(createTask).toHaveBeenCalledWith("ws-1", { title: "QA-one", ...shared })
    expect(createTaskBatch).not.toHaveBeenCalled()
    expect(bulkUpdateTasks).not.toHaveBeenCalled()
  })

  it("two lines: one batch call whose rows all carry the links — no follow-up links call", async () => {
    const tasks = fakeServer()
    const result = await createTasksInScope("ws-1", { clientId: 12 }, {
      kind: "DOCUMENT",
      titles: ["QA-one", "QA-two"],
      type: "Brief",
      deadline: deadlinePayload("2099-01-31", "09:30") ?? undefined,
      assigneeId: "u-editor",
      extras,
    })

    expect(result).toEqual({ ids: ["task-1", "task-2"], warning: undefined })
    expect(createTaskBatch).toHaveBeenCalledWith("ws-1", {
      rows: [
        { title: "QA-one", ...shared },
        { title: "QA-two", ...shared },
      ],
      skipInvalid: false,
    })
    expect(bulkUpdateTasks).not.toHaveBeenCalled()
    for (const task of tasks) {
      expect(parseTaskResources(task.resources).submission).toBe("https://example.invalid/QA-submit")
      expect(parseTaskReferences(task.references).reference).toBe("https://example.invalid/QA-ref")
      expect(task.fileLink).toBeNull()
    }
  })

  it("the untitled task from the menu sends no empty links", async () => {
    fakeServer()
    await createTasksInScope("ws-1", { clientId: 12 }, { kind: "MEDIA", titles: ["Untitled task"] })
    const body = vi.mocked(createTask).mock.calls[0][1]
    expect(body.links).toBeUndefined()
    expect(body.title).toBe("Untitled task")
  })

  it("a failed tag write after the create is a warning about tags only — the links are never 'not saved'", async () => {
    fakeServer()
    vi.mocked(setTaskTags).mockRejectedValue(new Error("network"))
    const result = await createTasksInScope("ws-1", { clientId: 12 }, {
      kind: "MEDIA",
      titles: ["QA-one", "QA-two"],
      extras: { ...extras, tagIds: ["tag-1"] },
    })
    expect(result).toEqual({
      ids: ["task-1", "task-2"],
      warning: "Created, but the tags weren't saved on every task — add them on the task.",
    })
  })

  it("a refused create is an error, never a partial success", async () => {
    vi.mocked(createTask).mockRejectedValue(new ApiError(400, "x", 1595))
    const result = await createTasksInScope("ws-1", { clientId: 12 }, { kind: "MEDIA", titles: ["QA-one"], extras })
    expect(result).toEqual({
      error: "The chosen manager isn't an Owner or Supervisor of this folder any more. Pick another manager.",
    })
    expect(bulkUpdateTasks).not.toHaveBeenCalled()
  })
})

describe("payroll period on create (round C)", () => {
  it("sends the picked period on the single call and on every batch row", () => {
    const fields = wizardTaskFields({ ...FULL_FORM, payrollPeriodId: "pp-oct" }, 42)
    expect(fields.payrollPeriodId).toBe("pp-oct")
    expect(createTaskRequest("QA-one", fields).payrollPeriodId).toBe("pp-oct")
    expect(createTaskRequest("QA-one", { payrollPeriodId: "  " }).payrollPeriodId).toBeUndefined()
  })
})

describe("the currency of the price and the pay on create (bulk-create currency)", () => {
  const CURRENCY_PRICING = { clientCurrency: "EUR", clientPrice: 1250.5, editorCurrency: "AUD", editorAmount: 40.5 }
  const OLD_KEYS = ["jobPriceUSD", "wageVND", "value", "exchangeRate"]

  it("\"Several tasks\": the four fields go on the single call and on every batch row, and none of the old ones", async () => {
    fakeServer()
    await createTasksInScope("ws-1", { clientId: 12 }, { kind: "MEDIA", titles: ["QA-one"], extras: CURRENCY_PRICING })
    const single = vi.mocked(createTask).mock.calls[0][1]
    expect(single).toMatchObject({ title: "QA-one", ...CURRENCY_PRICING })
    for (const key of OLD_KEYS) expect(single[key as keyof CreateTaskRequest]).toBeUndefined()

    await createTasksInScope("ws-1", { clientId: 12 }, { kind: "MEDIA", titles: ["QA-one", "QA-two"], extras: CURRENCY_PRICING })
    const { rows } = vi.mocked(createTaskBatch).mock.calls[0][1]
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      expect(row).toMatchObject(CURRENCY_PRICING)
      for (const key of OLD_KEYS) expect(row[key as keyof CreateTaskRequest]).toBeUndefined()
    }
  })

  it("dollars and dong keep the old body: no currency key is even in the JSON", () => {
    const body = createTaskRequest("QA-one", { ...pricingRequest({ ...DEFAULT_PRICING, clientPriceText: "150", editorPayText: "900.000" }) })
    const json = JSON.parse(JSON.stringify(body))
    expect(json).toEqual({ title: "QA-one", jobPriceUSD: 150, wageVND: 900000 })
  })

  it("the wizard sends the currencies picked in its Finance step", async () => {
    fakeServer()
    const form = { ...FULL_FORM, clientCurrency: "EUR", jobPriceUsd: "1,250.5", editorCurrency: "AUD", editorRewardVnd: "40.5" }
    expect(await submitTaskWizard("ws-1", form)).toBeNull()
    const body = vi.mocked(createTask).mock.calls[0][1]
    expect(body).toEqual({ title: "QA-one", ...EXPECTED_REQUEST, jobPriceUSD: undefined, wageVND: undefined, ...CURRENCY_PRICING })
    expect(body.jobPriceUSD).toBeUndefined()
    expect(body.wageVND).toBeUndefined()
  })

  it("the wizard refuses an amount it can't read before it creates anything — a new client included", async () => {
    const message = await submitTaskWizard("ws-1", {
      ...FULL_FORM,
      client: { kind: "new", name: "QA-New-Client" },
      jobPriceUsd: "150.",
    })
    expect(message).toBe(INVALID_AMOUNT)
    expect(createClient).not.toHaveBeenCalled()
    expect(createTask).not.toHaveBeenCalled()
    expect(createTaskBatch).not.toHaveBeenCalled()
  })

  it("a currency the server refuses (1511) is explained in English", async () => {
    vi.mocked(createTask).mockRejectedValue(new ApiError(400, "Đơn vị tiền tệ không được hỗ trợ", 1511))
    const result = await createTasksInScope("ws-1", { clientId: 12 }, { kind: "MEDIA", titles: ["QA-one"], extras: CURRENCY_PRICING })
    expect(result).toEqual({
      error: "This currency isn't supported. Pick VND, USD, AUD, CAD, SGD, HKD, NZD, EUR, GBP or CNY.",
    })
  })
})

describe("pricing round trip: what the form previews is what is stored, and what the Pricing cell then shows", () => {
  const VND_PER: Record<string, number> = { VND: 1, USD: 26000, AUD: 17000, EUR: 28000, GBP: 33000 }
  const RATES: ExchangeRates = {
    rates: Object.entries(VND_PER).map(([code, vnd]) => ({ code, name: code, symbol: code, vnd })),
    asOf: "2026-10-26T00:00:00Z",
    live: true,
  }
  const round = (x: number, dp: number) => Math.round(x * 10 ** dp) / 10 ** dp

  /** The money columns a created task holds, the way the API stores them (TaskCreateMapper / TaskPricingConversion). */
  interface StoredMoney {
    clientCurrency: string
    clientPrice: number
    jobPriceUSD: number
    exchangeRate: number
    editorCurrency: string
    editorAmount: number
    wageVND: number
  }

  function storeMoney(row: CreateTaskRequest): StoredMoney {
    const exchangeRate = VND_PER.USD
    const currencyPricing = [row.clientCurrency, row.clientPrice, row.editorCurrency, row.editorAmount].some((v) => v != null)
    if (!currencyPricing) {
      // The old path: dollars and dong as sent.
      const jobPriceUSD = row.jobPriceUSD ?? 0
      const wageVND = row.wageVND ?? 0
      return { clientCurrency: "USD", clientPrice: jobPriceUSD, jobPriceUSD, exchangeRate, editorCurrency: "VND", editorAmount: wageVND, wageVND }
    }
    const clientCurrency = row.clientCurrency ?? "USD"
    const clientPrice = round(row.clientPrice ?? 0, 2)
    const editorCurrency = row.editorCurrency ?? "VND"
    const editorAmount = round(row.editorAmount ?? 0, 2)
    const jobPriceUSD = clientCurrency === "USD" ? clientPrice : round((clientPrice * VND_PER[clientCurrency]) / exchangeRate, 2)
    const wageVND = round(editorCurrency === "VND" ? editorAmount : editorAmount * VND_PER[editorCurrency], 0)
    return { clientCurrency, clientPrice, jobPriceUSD, exchangeRate, editorCurrency, editorAmount, wageVND }
  }

  it.each<[string, PricingValue]>([
    ["dollars and dong (the old body)", { clientCurrency: "USD", clientPriceText: "1,250.5", editorCurrency: "VND", editorPayText: "750.000" }],
    ["euros and Australian dollars", { clientCurrency: "EUR", clientPriceText: "1,250.5", editorCurrency: "AUD", editorPayText: "40.5" }],
    ["a dong price and a dollar pay", { clientCurrency: "VND", clientPriceText: "2.600.000,5", editorCurrency: "USD", editorPayText: "40" }],
    ["pounds and dong", { clientCurrency: "GBP", clientPriceText: "99.99", editorCurrency: "VND", editorPayText: "1.500.000" }],
  ])("%s", async (_name, typed) => {
    const stored: StoredMoney[] = []
    vi.mocked(createTaskBatch).mockImplementation(async (_ws, body) => {
      body.rows.forEach((row) => stored.push(storeMoney(row)))
      return ok({ count: body.rows.length, taskIds: body.rows.map((_, i) => `task-${i + 1}`), skipped: null }) as never
    })

    const price = pricingRequest(typed)
    expect(price).not.toBeNull()
    await createTasksInScope("ws-1", { clientId: 12 }, { kind: "MEDIA", titles: ["QA-one", "QA-two"], extras: { ...price } })

    expect(stored).toHaveLength(2)
    const clientPrice = readPricingAmount(typed.clientPriceText, typed.clientCurrency) ?? NaN
    const editorAmount = readPricingAmount(typed.editorPayText, typed.editorCurrency) ?? NaN
    for (const task of stored) {
      // The amounts and currencies come back as typed, so the cell's popover opens on exactly what was typed.
      expect(task.clientCurrency).toBe(typed.clientCurrency)
      expect(task.editorCurrency).toBe(typed.editorCurrency)
      expect(displayAmount(task.clientPrice, task.clientCurrency)).toBe(typed.clientPriceText)
      expect(displayAmount(task.editorAmount, task.editorCurrency)).toBe(typed.editorPayText)
      // What the form previewed as Revenue and as the pay in dong is what is stored.
      expect(task.jobPriceUSD * task.exchangeRate).toBeCloseTo(quoteVnd(clientPrice, typed.clientCurrency, RATES) ?? NaN, 6)
      expect(task.wageVND).toBe(Math.round(payVnd(editorAmount, typed.editorCurrency, RATES) ?? NaN))
      // And the cell's summary reads in the currencies picked at create, the dong as "1.500.000 đ".
      expect(formatMoney(task.clientPrice, task.clientCurrency)).not.toContain("₫")
      expect(formatMoney(task.editorAmount, task.editorCurrency)).not.toContain("₫")
    }
  })
})
