import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, renderHook } from "@testing-library/react"

import {
  CREATE_TASK_DRAFT_TTL_MS,
  createTaskDraftKey,
  readCreateTaskDraft,
  writeCreateTaskDraft,
} from "@/lib/create-task-draft"
import { useCreateTaskDraft, type CreateTaskDraftOptions } from "@/lib/hooks/use-create-task-draft"

interface Form {
  names: string
}

const EMPTY: Form = { names: "" }
const KEY = createTaskDraftKey({ userId: "u-1", workspaceId: "ws-1", form: "several", context: "global" })!
const OTHER_KEY = createTaskDraftKey({ userId: "u-1", workspaceId: "ws-2", form: "several", context: "global" })!
const parse = (data: unknown) => data as Form

/** A clock the test moves by hand — separate from the fake timers that drive the debounce. */
function manualClock(start: number) {
  let now = start
  return {
    clock: () => now,
    advance: (ms: number) => {
      now += ms
    },
  }
}

const T0 = Date.UTC(2026, 9, 9, 3, 0, 0)

function setup(initial: Form, overrides: Partial<CreateTaskDraftOptions<Form>> = {}) {
  const time = manualClock(T0)
  const initialProps: { value: Form; key: string | null } = { value: initial, key: KEY }
  const hook = renderHook(
    (props: { value: Form; key: string | null }) =>
      useCreateTaskDraft<Form>({
        key: props.key,
        value: props.value,
        preset: "global",
        isPristine: (v) => v.names === "",
        clock: time.clock,
        ...overrides,
      }),
    { initialProps },
  )
  return { ...hook, time }
}

function stored(key = KEY, now = T0) {
  return readCreateTaskDraft(key, parse, now)
}

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("useCreateTaskDraft (VQ-20)", () => {
  it("saves every change after the debounce, stamped with the injected clock", () => {
    const { rerender, time } = setup(EMPTY)
    rerender({ value: { names: "QA-one" }, key: KEY })
    expect(localStorage.getItem(KEY)).toBeNull()

    time.advance(1_000)
    act(() => void vi.advanceTimersByTime(300))
    expect(stored(KEY, T0 + 1_000)).toEqual({ data: { names: "QA-one" }, savedAt: T0 + 1_000, preset: "global" })
  })

  it("flush() writes the last keystroke synchronously, inside the debounce window ([ADD-05] b)", () => {
    const { result, rerender } = setup(EMPTY)
    rerender({ value: { names: "QA-typed-just-now" }, key: KEY })
    act(() => result.current.flush())
    expect(stored()?.data).toEqual({ names: "QA-typed-just-now" })
  })

  it("an unmount within milliseconds of the last keystroke still keeps it", () => {
    const { rerender, unmount } = setup(EMPTY)
    rerender({ value: { names: "QA-closed-fast" }, key: KEY })
    unmount()
    expect(stored()?.data).toEqual({ names: "QA-closed-fast" })
  })

  it("the page being hidden (tab closed) flushes too", () => {
    const { rerender } = setup(EMPTY)
    rerender({ value: { names: "QA-tab-closed" }, key: KEY })
    act(() => void window.dispatchEvent(new Event("pagehide")))
    expect(stored()?.data).toEqual({ names: "QA-tab-closed" })
  })

  it("opening a restored draft writes nothing; closing it restarts its 3 minutes (HustlyTasker parity)", () => {
    writeCreateTaskDraft(KEY, { names: "QA-restored" }, "global", T0 - 60_000)
    const { result, unmount, time } = setup({ names: "QA-restored" })
    act(() => void vi.advanceTimersByTime(1_000))
    expect(stored()?.savedAt).toBe(T0 - 60_000)

    time.advance(2 * 60_000)
    act(() => result.current.flush())
    expect(stored(KEY, T0 + 2 * 60_000)?.savedAt).toBe(T0 + 2 * 60_000)
    unmount()
  })

  it("[VQ-20] a form left open past 3 minutes and then closed by mistake is still there on reopen", () => {
    const { result, rerender, unmount, time } = setup(EMPTY)
    rerender({ value: { names: "QA-typed-then-idle" }, key: KEY })
    act(() => void vi.advanceTimersByTime(300))
    expect(stored()?.savedAt).toBe(T0)

    // Reading the brief in another tab for 3 min 10 s, the dialog still open — then a click outside closes it.
    time.advance(CREATE_TASK_DRAFT_TTL_MS + 10_000)
    act(() => result.current.flush())
    unmount()

    const reopenedAt = T0 + CREATE_TASK_DRAFT_TTL_MS + 15_000
    expect(stored(KEY, reopenedAt)?.data).toEqual({ names: "QA-typed-then-idle" })
    expect(stored(KEY, T0 + 2 * CREATE_TASK_DRAFT_TTL_MS + 10_000)).toBeNull()
  })

  it("a close followed by its unmount writes once", () => {
    const owner: Storage = Object.prototype.hasOwnProperty.call(localStorage, "setItem")
      ? localStorage
      : Object.getPrototypeOf(localStorage)
    const { result, rerender, unmount } = setup(EMPTY)
    rerender({ value: { names: "QA-closed-once" }, key: KEY })
    const writes = vi.spyOn(owner, "setItem")
    act(() => result.current.flush())
    unmount()
    expect(writes).toHaveBeenCalledTimes(1)
    expect(stored()?.data).toEqual({ names: "QA-closed-once" })
    writes.mockRestore()
  })

  it("the unmount and the page being hidden restart the 3 minutes too", () => {
    const first = setup(EMPTY)
    first.rerender({ value: { names: "QA-unmounted" }, key: KEY })
    act(() => void vi.advanceTimersByTime(300))
    first.time.advance(CREATE_TASK_DRAFT_TTL_MS + 1_000)
    first.unmount()
    expect(stored(KEY, T0 + CREATE_TASK_DRAFT_TTL_MS + 2_000)?.data).toEqual({ names: "QA-unmounted" })

    localStorage.clear()
    const second = setup(EMPTY)
    second.rerender({ value: { names: "QA-tab-hidden" }, key: KEY })
    act(() => void vi.advanceTimersByTime(300))
    second.time.advance(CREATE_TASK_DRAFT_TTL_MS + 1_000)
    act(() => void window.dispatchEvent(new Event("pagehide")))
    expect(stored(KEY, T0 + CREATE_TASK_DRAFT_TTL_MS + 2_000)?.data).toEqual({ names: "QA-tab-hidden" })
    second.unmount()
  })

  it("a form emptied by hand removes its draft instead of saving an empty one", () => {
    const { rerender } = setup({ names: "QA-restored" })
    rerender({ value: EMPTY, key: KEY })
    writeCreateTaskDraft(KEY, { names: "QA-restored" }, "global", T0)
    act(() => void vi.advanceTimersByTime(300))
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it("an untouched form writes nothing", () => {
    const { result, unmount } = setup(EMPTY)
    act(() => result.current.flush())
    unmount()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it("[ADD-22] clear() then close/unmount in the same tick leaves storage empty — no resurrection", () => {
    const { result, rerender, unmount } = setup(EMPTY)
    rerender({ value: { names: "QA-created" }, key: KEY })
    act(() => void vi.advanceTimersByTime(300))
    expect(stored()?.data).toEqual({ names: "QA-created" })

    // A later keystroke is still pending in the debounce when the create succeeds.
    rerender({ value: { names: "QA-created!" }, key: KEY })
    act(() => {
      result.current.clear()
      // The close handler flushes, then the form resets and unmounts — all in the same tick.
      result.current.flush()
    })
    rerender({ value: EMPTY, key: KEY })
    rerender({ value: { names: "QA-created" }, key: KEY })
    unmount()
    act(() => void vi.advanceTimersByTime(10_000))
    window.dispatchEvent(new Event("pagehide"))

    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it("discard() then close leaves nothing — the discarded draft is not kept by the close", () => {
    const { result, unmount } = setup({ names: "QA-restored" })
    writeCreateTaskDraft(KEY, { names: "QA-restored" }, "global", T0)
    act(() => {
      result.current.discard()
      result.current.flush()
    })
    unmount()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it("discard() removes the draft, and the next edit saves a new one", () => {
    const { result, rerender } = setup({ names: "QA-restored" })
    writeCreateTaskDraft(KEY, { names: "QA-restored" }, "global", T0)
    act(() => result.current.discard())
    expect(localStorage.getItem(KEY)).toBeNull()

    rerender({ value: EMPTY, key: KEY })
    act(() => void vi.advanceTimersByTime(300))
    expect(localStorage.getItem(KEY)).toBeNull()

    rerender({ value: { names: "QA-fresh" }, key: KEY })
    act(() => void vi.advanceTimersByTime(300))
    expect(stored()?.data).toEqual({ names: "QA-fresh" })
  })

  it("starts saving once the user is known, without losing what was typed before", () => {
    const { rerender } = setup(EMPTY)
    rerender({ value: EMPTY, key: null })
    rerender({ value: { names: "QA-early" }, key: null })
    act(() => void vi.advanceTimersByTime(300))
    expect(localStorage.length).toBe(0)

    rerender({ value: { names: "QA-early" }, key: KEY })
    act(() => void vi.advanceTimersByTime(300))
    expect(stored()?.data).toEqual({ names: "QA-early" })
  })

  it("never carries a form into another workspace's draft when the key changes under it", () => {
    const { rerender, unmount } = setup(EMPTY)
    rerender({ value: { names: "QA-ws-1" }, key: KEY })
    // Workspace switched before the debounce fired: the pending edit is saved where it was typed…
    rerender({ value: { names: "QA-ws-1" }, key: OTHER_KEY })
    expect(stored()?.data).toEqual({ names: "QA-ws-1" })
    // …and nothing from this form is ever written under the new workspace.
    rerender({ value: { names: "QA-ws-1 more" }, key: OTHER_KEY })
    act(() => void vi.advanceTimersByTime(300))
    unmount()
    expect(localStorage.getItem(OTHER_KEY)).toBeNull()
    expect(stored()?.data).toEqual({ names: "QA-ws-1" })
  })

  it("a closed draft is gone once 3 minutes pass", () => {
    const { rerender, unmount, time } = setup(EMPTY)
    rerender({ value: { names: "QA-one" }, key: KEY })
    unmount()
    time.advance(CREATE_TASK_DRAFT_TTL_MS - 1)
    expect(stored(KEY, T0 + CREATE_TASK_DRAFT_TTL_MS - 1)?.data).toEqual({ names: "QA-one" })
    expect(stored(KEY, T0 + CREATE_TASK_DRAFT_TTL_MS)).toBeNull()
  })
})
