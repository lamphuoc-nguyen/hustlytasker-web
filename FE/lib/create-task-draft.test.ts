import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  CREATE_TASK_DRAFT_PREFIX,
  CREATE_TASK_DRAFT_TTL_MS,
  clearCreateTaskDrafts,
  createTaskDraftContext,
  createTaskDraftKey,
  pruneExpiredCreateTaskDrafts,
  readCreateTaskDraft,
  removeCreateTaskDraft,
  writeCreateTaskDraft,
} from "@/lib/create-task-draft"

const T0 = Date.UTC(2026, 9, 9, 3, 0, 0)
const asIs = (data: unknown) => data as { names: string }

function key(userId: string, workspaceId: string, context = "global", form: "wizard" | "several" = "several") {
  const k = createTaskDraftKey({ userId, workspaceId, form, context })
  if (!k) throw new Error("expected a key")
  return k
}

function storedKeys(): string[] {
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i) ?? "")
  return keys
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("create-task draft keys (VQ-20)", () => {
  it("separates user, workspace, form and launch context", () => {
    const keys = new Set([
      key("u-1", "ws-1"),
      key("u-2", "ws-1"),
      key("u-1", "ws-2"),
      key("u-1", "ws-1", "project:12"),
      key("u-1", "ws-1", "project:12/folder:f-1"),
      key("u-1", "ws-1", "global", "wizard"),
    ])
    expect(keys.size).toBe(6)
    for (const k of keys) expect(k.startsWith(CREATE_TASK_DRAFT_PREFIX)).toBe(true)
  })

  it("has no key until both the user and the workspace are known", () => {
    expect(createTaskDraftKey({ userId: null, workspaceId: "ws-1", form: "wizard", context: "global" })).toBeNull()
    expect(createTaskDraftKey({ userId: "u-1", workspaceId: undefined, form: "wizard", context: "global" })).toBeNull()
  })

  it("can't be confused by ids that contain the separator", () => {
    // "a:b" + "c" must not equal "a" + "b:c".
    expect(key("a:b", "c")).not.toBe(key("a", "b:c"))
  })

  it("names the launch context after the project and folder", () => {
    expect(createTaskDraftContext(undefined)).toBe("global")
    expect(createTaskDraftContext({ clientId: 12 })).toBe("project:12")
    expect(createTaskDraftContext({ clientId: 12, folderId: null })).toBe("project:12")
    expect(createTaskDraftContext({ clientId: 12, folderId: "f-1" })).toBe("project:12/folder:f-1")
  })
})

describe("reading and writing a draft", () => {
  it("restores within 3 minutes of the last save and is gone (and removed) at 3 minutes", () => {
    const k = key("u-1", "ws-1")
    expect(writeCreateTaskDraft(k, { names: "QA-one" }, "global", T0)).toBe(true)

    expect(readCreateTaskDraft(k, asIs, T0 + CREATE_TASK_DRAFT_TTL_MS - 1)).toEqual({
      data: { names: "QA-one" },
      savedAt: T0,
      preset: "global",
    })
    expect(readCreateTaskDraft(k, asIs, T0 + CREATE_TASK_DRAFT_TTL_MS)).toBeNull()
    expect(localStorage.getItem(k)).toBeNull()
  })

  it("counts the 3 minutes from the LAST save", () => {
    const k = key("u-1", "ws-1")
    writeCreateTaskDraft(k, { names: "QA-one" }, "global", T0)
    writeCreateTaskDraft(k, { names: "QA-one\nQA-two" }, "global", T0 + 2 * 60_000)
    expect(readCreateTaskDraft(k, asIs, T0 + 4 * 60_000)?.data).toEqual({ names: "QA-one\nQA-two" })
  })

  it("treats a save stamped in the future (clock moved back) as expired", () => {
    const k = key("u-1", "ws-1")
    writeCreateTaskDraft(k, { names: "QA-one" }, "global", T0 + 60_000)
    expect(readCreateTaskDraft(k, asIs, T0)).toBeNull()
    expect(localStorage.getItem(k)).toBeNull()
  })

  it("never reads another user's, workspace's or context's draft", () => {
    writeCreateTaskDraft(key("u-1", "ws-1"), { names: "QA-mine" }, "global", T0)
    expect(readCreateTaskDraft(key("u-2", "ws-1"), asIs, T0)).toBeNull()
    expect(readCreateTaskDraft(key("u-1", "ws-2"), asIs, T0)).toBeNull()
    expect(readCreateTaskDraft(key("u-1", "ws-1", "project:12"), asIs, T0)).toBeNull()
    expect(readCreateTaskDraft(key("u-1", "ws-1"), asIs, T0)?.data).toEqual({ names: "QA-mine" })
  })

  it("ignores and removes corrupt JSON, a foreign envelope and a payload the parser rejects", () => {
    const k = key("u-1", "ws-1")
    for (const raw of ["{not json", "null", "[]", '"text"', JSON.stringify({ v: 99, savedAt: T0, preset: "", data: {} })]) {
      localStorage.setItem(k, raw)
      expect(readCreateTaskDraft(k, asIs, T0)).toBeNull()
      expect(localStorage.getItem(k)).toBeNull()
    }
    writeCreateTaskDraft(k, { names: 42 }, "global", T0)
    expect(readCreateTaskDraft(k, () => null, T0)).toBeNull()
    expect(localStorage.getItem(k)).toBeNull()
    writeCreateTaskDraft(k, { names: 42 }, "global", T0)
    expect(
      readCreateTaskDraft(
        k,
        () => {
          throw new Error("bad shape")
        },
        T0,
      ),
    ).toBeNull()
  })

  it("survives a storage that throws on every call", () => {
    const k = key("u-1", "ws-1")
    // Private mode / blocked site data: every call throws.
    const throwing = {
      get length(): number {
        throw new Error("SecurityError")
      },
      getItem: () => {
        throw new Error("SecurityError")
      },
      setItem: () => {
        throw new Error("QuotaExceededError")
      },
      removeItem: () => {
        throw new Error("SecurityError")
      },
      key: () => {
        throw new Error("SecurityError")
      },
      clear: () => {},
    }
    const original = Object.getOwnPropertyDescriptor(window, "localStorage")
    Object.defineProperty(window, "localStorage", { value: throwing, configurable: true })
    try {
      expect(writeCreateTaskDraft(k, { names: "QA-one" }, "global", T0)).toBe(false)
      expect(readCreateTaskDraft(k, asIs, T0)).toBeNull()
      expect(() => removeCreateTaskDraft(k)).not.toThrow()
      expect(() => pruneExpiredCreateTaskDrafts(T0)).not.toThrow()
      expect(() => clearCreateTaskDrafts("u-1")).not.toThrow()
    } finally {
      if (original) Object.defineProperty(window, "localStorage", original)
    }
  })

  it("survives a localStorage getter that throws (site data blocked)", () => {
    const original = Object.getOwnPropertyDescriptor(window, "localStorage")
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new Error("SecurityError")
      },
    })
    try {
      const k = key("u-1", "ws-1")
      expect(writeCreateTaskDraft(k, { names: "QA-one" }, "global", T0)).toBe(false)
      expect(readCreateTaskDraft(k, asIs, T0)).toBeNull()
      expect(() => clearCreateTaskDrafts()).not.toThrow()
    } finally {
      if (original) Object.defineProperty(window, "localStorage", original)
    }
  })
})

describe("housekeeping and logout", () => {
  it("prunes every expired or unreadable create-task draft and leaves live ones and other keys alone", () => {
    const live = key("u-1", "ws-1")
    const expired = key("u-2", "ws-1")
    const corrupt = key("u-3", "ws-1")
    writeCreateTaskDraft(live, { names: "QA-live" }, "global", T0)
    writeCreateTaskDraft(expired, { names: "QA-old" }, "global", T0 - CREATE_TASK_DRAFT_TTL_MS)
    localStorage.setItem(corrupt, "{oops")
    localStorage.setItem("velox-discussion-draft:c-1", "keep me")

    pruneExpiredCreateTaskDrafts(T0)

    expect(localStorage.getItem(live)).not.toBeNull()
    expect(localStorage.getItem(expired)).toBeNull()
    expect(localStorage.getItem(corrupt)).toBeNull()
    expect(localStorage.getItem("velox-discussion-draft:c-1")).toBe("keep me")
  })

  it("logout clears every create-task draft of that user — and only that user's", () => {
    const mine = [key("u-1", "ws-1"), key("u-1", "ws-2", "project:7"), key("u-1", "ws-1", "global", "wizard")]
    const theirs = key("u-10", "ws-1")
    for (const k of [...mine, theirs]) writeCreateTaskDraft(k, { names: "QA" }, "global", T0)
    localStorage.setItem("velox-discussion-draft:c-1", "keep me")

    clearCreateTaskDrafts("u-1")

    for (const k of mine) expect(localStorage.getItem(k)).toBeNull()
    // "u-1" is a prefix of "u-10" as text, but not as a key segment.
    expect(localStorage.getItem(theirs)).not.toBeNull()
    expect(localStorage.getItem("velox-discussion-draft:c-1")).toBe("keep me")
  })

  it("logout without a loaded user clears every create-task draft", () => {
    writeCreateTaskDraft(key("u-1", "ws-1"), { names: "QA" }, "global", T0)
    writeCreateTaskDraft(key("u-2", "ws-1"), { names: "QA" }, "global", T0)
    localStorage.setItem("velox-discussion-draft:c-1", "keep me")

    clearCreateTaskDrafts(null)

    expect(storedKeys().filter((k) => k.startsWith(CREATE_TASK_DRAFT_PREFIX))).toEqual([])
    expect(localStorage.getItem("velox-discussion-draft:c-1")).toBe("keep me")
  })
})
