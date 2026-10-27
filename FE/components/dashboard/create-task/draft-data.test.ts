import { describe, expect, it } from "vitest"

import {
  EMPTY_SEVERAL_TASKS_DRAFT,
  parseSeveralTasksDraft,
  parseWizardDraft,
  reachableWizardStep,
} from "@/components/dashboard/create-task/draft-data"
import { emptyCreateTaskForm, type CreateTaskFormData } from "@/components/dashboard/create-task/types"

const FORM: CreateTaskFormData = {
  ...emptyCreateTaskForm,
  client: { kind: "new", name: "QA-New-Client" },
  managerId: "u-mgr",
  deadline: "2099-01-31",
  videoNames: "QA-one",
  notes: "<p>QA</p>",
}

describe("wizard draft shape (VQ-20)", () => {
  it("round-trips every field, the Manager pick and a new client included", () => {
    const parsed = parseWizardDraft(JSON.parse(JSON.stringify({ form: FORM, step: 3 })))
    expect(parsed).toEqual({ form: FORM, step: 3 })
  })

  it("fills a string field an older draft didn't have, and rejects a wrong type, kind or client", () => {
    const withoutManager: Record<string, unknown> = { ...FORM }
    delete withoutManager.managerId
    expect(parseWizardDraft({ form: withoutManager, step: 1 })?.form.managerId).toBe("")
    expect(parseWizardDraft({ form: { ...FORM, notes: 42 }, step: 1 })).toBeNull()
    expect(parseWizardDraft({ form: { ...FORM, kind: "VIDEO" }, step: 1 })).toBeNull()
    expect(parseWizardDraft({ form: { ...FORM, client: { kind: "existing", id: "12" } }, step: 1 })).toBeNull()
    expect(parseWizardDraft({ form: null, step: 1 })).toBeNull()
    expect(parseWizardDraft("QA")).toBeNull()
  })

  it("never restores onto a step the wizard's Next rules wouldn't reach", () => {
    expect(reachableWizardStep({ ...FORM, deadline: "" }, 5)).toBe(1)
    expect(reachableWizardStep({ ...FORM, videoNames: "  \n " }, 5)).toBe(2)
    expect(reachableWizardStep(FORM, 5)).toBe(5)
    expect(reachableWizardStep(FORM, 99)).toBe(5)
    expect(reachableWizardStep(FORM, -3)).toBe(1)
    expect(parseWizardDraft({ form: FORM, step: "4" })?.step).toBe(1)
  })
})

describe("several-tasks draft shape (VQ-20)", () => {
  it("round-trips every field", () => {
    const draft = {
      ...EMPTY_SEVERAL_TASKS_DRAFT,
      kind: "DOCUMENT" as const,
      type: "Brief",
      brandId: 3,
      projectId: 12,
      wage: 500000,
      tagIds: ["tag-1"],
      names: "QA-one\nQA-two",
    }
    expect(parseSeveralTasksDraft(JSON.parse(JSON.stringify(draft)))).toEqual(draft)
  })

  it("rejects wrong types and falls back to the kind's first type", () => {
    expect(parseSeveralTasksDraft({ ...EMPTY_SEVERAL_TASKS_DRAFT, kind: "X" })).toBeNull()
    expect(parseSeveralTasksDraft({ ...EMPTY_SEVERAL_TASKS_DRAFT, wage: -1 })).toBeNull()
    expect(parseSeveralTasksDraft({ ...EMPTY_SEVERAL_TASKS_DRAFT, projectId: "12" })).toBeNull()
    expect(parseSeveralTasksDraft({ ...EMPTY_SEVERAL_TASKS_DRAFT, tagIds: [1] })).toBeNull()
    expect(parseSeveralTasksDraft({ ...EMPTY_SEVERAL_TASKS_DRAFT, names: ["QA"] })).toBeNull()
    expect(parseSeveralTasksDraft({ ...EMPTY_SEVERAL_TASKS_DRAFT, kind: "DOCUMENT", type: "Reel" })?.type).toBe("Script")
  })
})

describe("payroll period in the drafts (round C)", () => {
  it("keeps the picked period, and reads an older draft without one as the default (\"\")", () => {
    expect(parseWizardDraft({ form: { ...FORM, payrollPeriodId: "pp-oct" }, step: 1 })?.form.payrollPeriodId).toBe(
      "pp-oct"
    )
    const older: Record<string, unknown> = { ...FORM }
    delete older.payrollPeriodId
    expect(parseWizardDraft({ form: older, step: 1 })?.form.payrollPeriodId).toBe("")
    expect(parseWizardDraft({ form: { ...FORM, payrollPeriodId: 7 }, step: 1 })).toBeNull()

    expect(parseSeveralTasksDraft({ ...EMPTY_SEVERAL_TASKS_DRAFT, payrollPeriodId: "pp-oct" })?.payrollPeriodId).toBe(
      "pp-oct"
    )
    const olderSeveral: Record<string, unknown> = { ...EMPTY_SEVERAL_TASKS_DRAFT }
    delete olderSeveral.payrollPeriodId
    expect(parseSeveralTasksDraft(olderSeveral)?.payrollPeriodId).toBe("")
  })
})

describe("the currency of the price and the pay in the drafts", () => {
  it("several tasks: keeps the picked currencies, and reads a draft from before currencies as USD and VND", () => {
    const eur = { ...EMPTY_SEVERAL_TASKS_DRAFT, usdText: "1,250.5", wage: 40.5, clientCurrency: "EUR", editorCurrency: "USD" }
    expect(parseSeveralTasksDraft(JSON.parse(JSON.stringify(eur)))).toEqual(eur)

    const older: Record<string, unknown> = { ...EMPTY_SEVERAL_TASKS_DRAFT, usdText: "120.5", wage: 750000 }
    delete older.clientCurrency
    delete older.editorCurrency
    expect(parseSeveralTasksDraft(older)).toMatchObject({
      usdText: "120.5",
      wage: 750000,
      clientCurrency: "USD",
      editorCurrency: "VND",
    })
  })

  it("several tasks: an unknown or non-string currency rejects the whole draft rather than change what an amount means", () => {
    expect(parseSeveralTasksDraft({ ...EMPTY_SEVERAL_TASKS_DRAFT, clientCurrency: "JPY" })).toBeNull()
    expect(parseSeveralTasksDraft({ ...EMPTY_SEVERAL_TASKS_DRAFT, editorCurrency: "vnd" })).toBeNull()
    expect(parseSeveralTasksDraft({ ...EMPTY_SEVERAL_TASKS_DRAFT, editorCurrency: "" })).toBeNull()
    expect(parseSeveralTasksDraft({ ...EMPTY_SEVERAL_TASKS_DRAFT, clientCurrency: 840 })).toBeNull()
    expect(parseSeveralTasksDraft({ ...EMPTY_SEVERAL_TASKS_DRAFT, editorCurrency: null })).toBeNull()
  })

  it("wizard: the same rules for its form", () => {
    const eur = { ...FORM, jobPriceUsd: "100", clientCurrency: "EUR", editorRewardVnd: "40", editorCurrency: "USD" }
    expect(parseWizardDraft({ form: eur, step: 3 })?.form).toEqual(eur)

    const older: Record<string, unknown> = { ...FORM, jobPriceUsd: "150", editorRewardVnd: "900000" }
    delete older.clientCurrency
    delete older.editorCurrency
    expect(parseWizardDraft({ form: older, step: 3 })?.form).toMatchObject({
      jobPriceUsd: "150",
      editorRewardVnd: "900000",
      clientCurrency: "USD",
      editorCurrency: "VND",
    })

    expect(parseWizardDraft({ form: { ...FORM, clientCurrency: "JPY" }, step: 1 })).toBeNull()
    expect(parseWizardDraft({ form: { ...FORM, editorCurrency: 704 }, step: 1 })).toBeNull()
  })
})
