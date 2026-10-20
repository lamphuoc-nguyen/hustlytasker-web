import { describe, expect, it } from "vitest"
import { render, screen } from "@testing-library/react"

import { DeliveryLink, parseDeliveryLink } from "./delivery-link"

describe("DeliveryLink", () => {
  it('shows "Delivery link" and the host and path, opening in a new tab', () => {
    const { container } = render(<DeliveryLink url="https://drive.google.com/file/d/abc123/view?usp=sharing" />)
    expect(screen.getByText("Delivery link")).toHaveClass("text-xs")
    const link = screen.getByRole("link")
    expect(link).toHaveAccessibleName("drive.google.com/file/d/abc123/view (opens in a new tab)")
    expect(link).toHaveAttribute("href", "https://drive.google.com/file/d/abc123/view?usp=sharing")
    expect(link).toHaveAttribute("target", "_blank")
    expect(link).toHaveAttribute("rel", "noopener noreferrer")
    // The address truncates instead of pushing the row wider.
    expect(link.querySelector(".truncate")).toHaveTextContent("drive.google.com/file/d/abc123/view")
    expect(container.querySelector('[data-slot="delivery-link"]')).toBeInTheDocument()
  })

  it("shows a bare host without a trailing slash", () => {
    expect(parseDeliveryLink("http://example.com/")).toEqual({ href: "http://example.com/", display: "example.com" })
    expect(parseDeliveryLink("  https://vimeo.com/12345/  ")?.display).toBe("vimeo.com/12345")
  })

  it("decodes the path for reading but keeps invisible and direction-changing characters escaped", () => {
    // A readable path stays readable.
    expect(parseDeliveryLink("https://example.com/Th%C3%A1ng%209/cut")?.display).toBe("example.com/Tháng 9/cut")
    // A right-to-left override would make the rest of the path read backwards; a zero-width space would hide a gap.
    const link = parseDeliveryLink("https://example.com/files/%E2%80%AEvom.exe")
    expect(link?.display).toBe("example.com/files/%E2%80%AEvom.exe")
    expect(link?.display).not.toMatch(/[​-‏‪-‮⁦-⁩]/)
    expect(parseDeliveryLink("https://example.com/a%E2%80%8Bb%00c")?.display).toBe("example.com/a%E2%80%8Bb%00c")
    // The link itself is the URL as parsed, untouched.
    expect(link?.href).toBe("https://example.com/files/%E2%80%AEvom.exe")
  })

  it.each([
    ["javascript:alert(1)"],
    ["mailto:someone@example.com"],
    ["ftp://files.example.com/cut.mp4"],
    ["not a url"],
    [""],
    [null],
    [undefined],
  ])("renders nothing for %s", (url) => {
    const { container } = render(<DeliveryLink url={url} />)
    expect(container).toBeEmptyDOMElement()
    expect(parseDeliveryLink(url)).toBeNull()
  })

  it("never calls the link the editor's submission", () => {
    const { container } = render(<DeliveryLink url="https://example.com/cut" />)
    expect(container).not.toHaveTextContent(/submitted|submission/i)
  })
})
