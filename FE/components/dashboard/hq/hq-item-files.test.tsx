import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import type { ApiResponse, HqFile } from "@/lib/api"
import { getHqFiles } from "@/lib/api"
import HqItemFiles from "./hq-item-files"

/** Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the Files tab's caption sits behind a (?) next to Upload files. */

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getHqFiles: vi.fn() }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

const CAPTION = "Attachments for this item — up to 200 MB each."

beforeEach(() => {
  vi.mocked(getHqFiles).mockResolvedValue(ok<HqFile[]>([]))
})

describe("HqItemFiles — help tip", () => {
  it("keeps the action and the empty state; what goes here and the size cap are in the tip", async () => {
    render(<HqItemFiles profileId="p-1" itemId="i-1" onCount={vi.fn()} />)

    expect(await screen.findByText("No files yet.")).toBeVisible()
    expect(screen.getByRole("button", { name: "Upload files" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About uploading files" })).toHaveAccessibleDescription(CAPTION)
    expect(screen.getByText(CAPTION)).not.toBeVisible()
  })
})
