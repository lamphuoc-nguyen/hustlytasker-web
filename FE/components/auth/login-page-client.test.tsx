import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import { ApiError, login, getCurrentUser } from "@/lib/api"
import LoginPageClient from "./login-page-client"

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, login: vi.fn(), getCurrentUser: vi.fn() }
})

beforeEach(() => {
  vi.mocked(login).mockReset()
  router.replace.mockReset()
  vi.mocked(getCurrentUser).mockReset()
  vi.mocked(getCurrentUser).mockRejectedValue(new ApiError(401, "no session", 1005))
})

describe("/login with a session (N108)", () => {
  it("sends someone already signed in back to the dashboard", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({} as Awaited<ReturnType<typeof getCurrentUser>>)
    render(<LoginPageClient />)
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/dashboard/tasks"))
  })

  it("stays on the page with no session", async () => {
    render(<LoginPageClient />)
    await waitFor(() => expect(getCurrentUser).toHaveBeenCalled())
    expect(router.replace).not.toHaveBeenCalled()
  })
})

function submit() {
  render(<LoginPageClient />)
  fireEvent.change(screen.getByLabelText("Username or Email"), { target: { value: "gpt-qa-nobody" } })
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "abcdef" } })
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }))
}

describe("login errors (BUG-S1-001)", () => {
  it("words a wrong password in English, never the backend's Vietnamese", async () => {
    vi.mocked(login).mockRejectedValue(
      new ApiError(401, "Email/tên đăng nhập hoặc mật khẩu không chính xác", 1003)
    )

    submit()

    expect(await screen.findByText("Wrong email, username or password.")).toBeInTheDocument()
    expect(screen.queryByText(/không chính xác/)).not.toBeInTheDocument()
  })

  it("words too many attempts in English", async () => {
    vi.mocked(login).mockRejectedValue(new ApiError(429, "Thao tác quá nhiều lần, vui lòng thử lại sau", 429))

    submit()

    expect(await screen.findByText("Too many attempts. Wait a few minutes and try again.")).toBeInTheDocument()
  })

  it("falls back to an English line for an unknown refusal", async () => {
    vi.mocked(login).mockRejectedValue(new ApiError(500, "Lỗi hệ thống không xác định", 500))

    submit()

    expect(await screen.findByText("We couldn't sign you in. Please try again.")).toBeInTheDocument()
  })
})
