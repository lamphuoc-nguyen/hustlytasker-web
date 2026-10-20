import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import { forgotPassword, resetPassword, verifyOtp } from "@/lib/api"
import ForgotPasswordClient from "./forgot-password-client"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, forgotPassword: vi.fn(), verifyOtp: vi.fn(), resetPassword: vi.fn() }
})

const INTRO = [
  "Securely reset your password in three simple steps.",
  "We'll send you a one-time code to verify your email, then you can set a new password for your account.",
]

describe("ForgotPasswordClient — explanations behind a (?), security messages printed (help tips)", () => {
  it("names the page, each step and the card, with their sentences in tips", () => {
    render(<ForgotPasswordClient />)

    expect(screen.getByRole("button", { name: "About Account Recovery" })).toHaveAccessibleDescription(INTRO.join(" "))
    expect(screen.getByText(/^Securely reset your password in three simple steps\./)).not.toBeVisible()

    // Owner rule: a strip of items each with a description → each item's (?) holds it.
    expect(screen.getByRole("button", { name: "About Verify Email" })).toHaveAccessibleDescription(
      "Enter your account email"
    )
    expect(screen.getByRole("button", { name: "About Enter Code" })).toHaveAccessibleDescription(
      "Enter the 6-digit code sent to your email"
    )
    expect(screen.getByRole("button", { name: "About New Password" })).toHaveAccessibleDescription(
      "Create a new secure password"
    )
    expect(screen.getByText("Enter your account email")).not.toBeVisible()

    expect(screen.getByRole("button", { name: "About Reset Password" })).toHaveAccessibleDescription(
      "Secure your account with a new password."
    )
    // The form's own instruction stays printed.
    expect(
      screen.getByText("Enter the email address associated with your account. We'll send you a verification code.")
    ).toBeVisible()
  })

  it("after the reset, the security news stays printed and Sign in is the next step", async () => {
    vi.mocked(forgotPassword).mockResolvedValue({ code: 200, message: "OK", data: null } as never)
    vi.mocked(verifyOtp).mockResolvedValue({ code: 200, message: "OK", data: { resetToken: "rt" } } as never)
    vi.mocked(resetPassword).mockResolvedValue({ code: 200, message: "OK", data: null } as never)
    render(<ForgotPasswordClient />)

    fireEvent.change(screen.getByLabelText("Email Address"), { target: { value: "jane@agency.test" } })
    fireEvent.click(screen.getByRole("button", { name: "Send Verification Code" }))
    fireEvent.change(await screen.findByLabelText("Verification Code"), { target: { value: "123456" } })
    fireEvent.click(screen.getByRole("button", { name: "Verify Code" }))
    fireEvent.change(await screen.findByLabelText("New Password"), { target: { value: "Str0ng!pass" } })
    fireEvent.change(screen.getByLabelText("Confirm Password"), { target: { value: "Str0ng!pass" } })
    fireEvent.click(screen.getByRole("button", { name: "Reset Password" }))

    expect(
      await screen.findByText("Your password has been updated. All other sessions have been signed out.")
    ).toBeVisible()
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login")
  })
})
