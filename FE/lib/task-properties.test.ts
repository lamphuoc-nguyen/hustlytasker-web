import { describe, expect, it } from "vitest"
import { hasTaskProperty } from "./task-properties"
describe("task property metadata", () => {
  it("preserves the legacy view without treating an explicit empty selection as legacy", () => {
    expect(hasTaskProperty({}, "PRICING")).toBe(true)
    expect(hasTaskProperty({ propertySet: null }, "col:custom")).toBe(true)
    expect(hasTaskProperty({ propertySet: [] }, "PRICING")).toBe(false)
  })
  it("enables only the selected properties and custom columns", () => {
    const task = { propertySet: ["ASSIGNEE", "DEADLINE", "col:a"] }
    expect(hasTaskProperty(task, "ASSIGNEE")).toBe(true)
    expect(hasTaskProperty(task, "PRICING")).toBe(false)
    expect(hasTaskProperty(task, "col:a")).toBe(true)
    expect(hasTaskProperty(task, "col:b")).toBe(false)
  })
})
