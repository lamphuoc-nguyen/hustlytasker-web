import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import LoginPageClient from "./login-page-client"
import SignupPageClient from "./signup-page-client"
import ForgotPasswordClient from "./forgot-password-client"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }))

describe("authentication before JavaScript hydration", () => {
  it.each([
    ["login", LoginPageClient], ["signup", SignupPageClient], ["password reset", ForgotPasswordClient],
  ] as const)("%s never submits credentials in a query string", (_name, Component) => {
    // A native submit can occur while the client bundle is unavailable. Inspect the
    // server HTML, before React installs the onSubmit handler.
    const document = new DOMParser().parseFromString(renderToStaticMarkup(<Component />), "text/html")
    const forms = [...document.querySelectorAll("form")]
    expect(forms.length).toBeGreaterThan(0)
    for (const form of forms) expect(form.method).toBe("post")
  })
})
