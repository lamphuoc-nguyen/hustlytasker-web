import { describe, expect, it } from "vitest"

import { settleLimited } from "./settle-limited"

describe("settleLimited", () => {
  it("never runs more than the limit at once and keeps the outcomes in order", async () => {
    let running = 0
    let peak = 0
    const outcomes = await settleLimited([30, 10, 20, 5, 15], 2, async ms => {
      running++
      peak = Math.max(peak, running)
      await new Promise(resolve => setTimeout(resolve, ms))
      running--
      return ms * 2
    })
    expect(peak).toBe(2)
    expect(outcomes.map(outcome => outcome.status === "fulfilled" && outcome.value)).toEqual([60, 20, 40, 10, 30])
  })

  it("reports a failure and still runs the rest", async () => {
    const outcomes = await settleLimited(["a", "b", "c"], 1, async item => {
      if (item === "b") throw new Error("no")
      return item
    })
    expect(outcomes.map(outcome => outcome.status)).toEqual(["fulfilled", "rejected", "fulfilled"])
  })

  it("starts nothing more once the run is stale", async () => {
    const started: number[] = []
    let current = true
    await settleLimited([1, 2, 3], 1, async item => {
      started.push(item)
      current = false
    }, () => current)
    expect(started).toEqual([1])
  })

  it("resolves at once for no items", async () => {
    await expect(settleLimited([], 3, async () => 1)).resolves.toEqual([])
  })
})
