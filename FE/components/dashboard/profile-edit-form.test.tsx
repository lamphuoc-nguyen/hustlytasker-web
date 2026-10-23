import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import type { ApiResponse, UserResponse } from "@/lib/api"
import { getCurrentUser } from "@/lib/api"
import { UPLOAD_IMAGE_TYPES_LABEL } from "@/lib/image-upload"
import ProfileEditForm from "./profile-edit-form"

/** Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): Edit Profile shows titles, fields and values; explanations are (?)s. */

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getCurrentUser: vi.fn(), updateMyProfile: vi.fn(), uploadAvatar: vi.fn() }
})
vi.mock("@/lib/hooks/use-current-user", () => ({ publishCurrentUser: vi.fn() }))

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

const USER = {
  id: "u-1",
  username: "mai",
  email: "mai@example.com",
  role: "USER",
  avatarUrl: "",
  displayName: "Mai Tran",
  emailVerified: true,
  nickname: "Mai",
  phoneNumber: null,
  paymentBankName: null,
  paymentAccountNum: null,
  paymentQrUrl: null,
  impersonator: null,
} as UserResponse

beforeEach(() => {
  vi.mocked(getCurrentUser).mockResolvedValue(ok(USER))
})

describe("ProfileEditForm — help tips", () => {
  it("moves the page, card and photo explanations into tips next to their titles", async () => {
    render(<ProfileEditForm />)
    await screen.findByDisplayValue("Mai Tran")

    expect(screen.getByRole("heading", { name: "Edit Profile" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Edit Profile" })).toHaveAccessibleDescription(
      "Update your photo, nickname and phone number."
    )
    expect(screen.getByText("Update your photo, nickname and phone number.")).not.toBeVisible()

    expect(screen.getByRole("button", { name: "About Basic Information" })).toHaveAccessibleDescription(
      "How you appear to your team."
    )

    // The photo's format and size limits are a hint, not a state: they wait behind the (?).
    const photoHint = `${UPLOAD_IMAGE_TYPES_LABEL}, up to 10 MB. Cropped to a square.`
    expect(screen.getByText("Profile Photo")).toBeVisible()
    expect(screen.getByRole("button", { name: "About Profile Photo" })).toHaveAccessibleDescription(photoHint)
    expect(screen.getByText(photoHint)).not.toBeVisible()
    // "Uploading..." is a state — only shown while a photo uploads.
    expect(screen.queryByText("Uploading...")).not.toBeInTheDocument()

    // Fields and values stay as they were.
    expect(screen.getByLabelText("Nickname")).toHaveValue("Mai")
    expect(screen.getByRole("button", { name: "Save Changes" })).toBeDisabled()
  })
})
