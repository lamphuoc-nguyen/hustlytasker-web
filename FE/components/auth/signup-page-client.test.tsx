import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import { ApiError, signup } from "@/lib/api"
import SignupPageClient, { signupErrorMessage } from "./signup-page-client"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, signup: vi.fn() }
})

const DUPLICATE = "An account with this email or username already exists. Sign in or reset your password."

beforeEach(() => {
  vi.mocked(signup).mockReset()
})

function fillAndSubmit(email: string) {
  render(<SignupPageClient />)
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "Jane Doe" } })
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } })
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Str0ng!pass" } })
  fireEvent.click(screen.getByRole("checkbox"))
  fireEvent.click(screen.getByRole("button", { name: "Sign up" }))
}

describe("signup (QA VQ-35)", () => {
  it("shows the duplicate-email refusal (1002) in English, never the backend's Vietnamese", async () => {
    vi.mocked(signup).mockRejectedValue(new ApiError(400, "Tài khoản đã tồn tại trong hệ thống", 1002))

    fillAndSubmit("Jane@Example.com")

    expect(await screen.findByText(DUPLICATE)).toBeInTheDocument()
    expect(screen.queryByText(/Tài khoản/)).not.toBeInTheDocument()
  })

  it("says the account was created in English", async () => {
    vi.mocked(signup).mockResolvedValue({
      code: 200,
      message: "Đăng ký tài khoản thành công. Vui lòng kiểm tra email để xác thực.",
      data: "Verification email sent",
    })

    fillAndSubmit("jane@example.com")

    expect(
      await screen.findByText("Account created. Check your email for a link to verify your address.")
    ).toBeInTheDocument()
    expect(screen.queryByText(/Đăng ký/)).not.toBeInTheDocument()
  })

  it("signupErrorMessage words the other refusals in English", () => {
    expect(signupErrorMessage(new ApiError(400, "Tài khoản đã tồn tại trong hệ thống", 1002))).toBe(DUPLICATE)
    expect(signupErrorMessage(new ApiError(400, "Mật khẩu không đáp ứng yêu cầu an toàn", 1008))).toMatch(
      /^That password isn't strong enough\./
    )
    expect(signupErrorMessage(new ApiError(429, "Thao tác quá nhiều lần, vui lòng thử lại sau", 429))).toBe(
      "Too many sign-up attempts. Wait a few minutes and try again."
    )
    expect(signupErrorMessage(new ApiError(400, "Yêu cầu không hợp lệ", 400))).toBe(
      "Couldn't create your account. Please try again."
    )
    expect(signupErrorMessage(new TypeError("Failed to fetch"))).toBe("Couldn't create your account. Please try again.")
  })
})

describe("signup — the subtitle behind a (?) (help tips)", () => {
  it("names the form and keeps its sentence in a tip after the heading", () => {
    render(<SignupPageClient />)
    const text = "Let's get started. Fill in the details below to create your account."

    expect(screen.getByRole("heading", { name: "Create an account" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Create an account" })).toHaveAccessibleDescription(text)
    expect(screen.getByText(text)).not.toBeVisible()
    // Consent and the sign-in prompt stay printed.
    expect(screen.getByText(/Already have an account\?/)).toBeVisible()
  })
})
