import { describe, expect, it } from "vitest"
import { render, screen } from "@testing-library/react"

import { RoleTag, type RoleWord } from "./role-tag"
import { TooltipProvider } from "@/components/ui/tooltip"

function renderTag(ui: React.ReactElement) {
  // As in the app: app/layout.tsx wraps everything in a TooltipProvider (HelpTip needs it).
  return render(<TooltipProvider>{ui}</TooltipProvider>)
}

function tag(container: HTMLElement) {
  const el = container.querySelector<HTMLElement>('[data-slot="role-tag"]')
  if (!el) throw new Error("no role tag rendered")
  return el
}

const ROLES: RoleWord[] = ["Owner", "Supervisor", "Editor", "Client", "Guest", "Mixed roles"]

describe("RoleTag", () => {
  it.each(ROLES)("shows %s as a word with an icon, on a neutral pill", (role) => {
    const { container } = renderTag(<RoleTag role={role} />)
    const el = tag(container)
    expect(el).toHaveTextContent(new RegExp(`^${role}$`))
    expect(el.querySelector("svg")).toHaveAttribute("aria-hidden", "true")
    const pill = el.firstElementChild as HTMLElement
    expect(pill).toHaveClass("border-border", "text-foreground", "text-xs")
    // Hue is reserved for status: no palette colour on the pill.
    expect(pill.className).not.toMatch(/(amber|violet|emerald|blue|orange|cyan|pink|sky|red)-\d/)
  })

  it("adds the scope after the role", () => {
    const { container } = renderTag(<RoleTag role="Editor" scope="Tháng 9/2026" />)
    expect(tag(container)).toHaveTextContent("Editor · Tháng 9/2026")
  })

  it("puts the explanation behind one (?) next to the tag, outside its text", () => {
    const { container } = renderTag(
      <RoleTag role="Mixed roles" help={["Editor in Tháng 9/2026", "Supervisor in Tháng 10/2026"]} />
    )
    const buttons = screen.getAllByRole("button")
    expect(buttons).toHaveLength(1)
    expect(buttons[0]).toHaveAccessibleName("About mixed roles")
    expect(buttons[0]).toHaveAccessibleDescription("Editor in Tháng 9/2026 Supervisor in Tháng 10/2026")
    expect((tag(container).firstElementChild as HTMLElement).contains(buttons[0])).toBe(false)
  })

  it("renders no (?) without help", () => {
    renderTag(<RoleTag role="Owner" />)
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("renders no (?) for empty help (an empty list of allowed actions, an empty string)", () => {
    renderTag(
      <>
        <RoleTag role="Editor" help={[]} />
        <RoleTag role="Guest" help="" />
      </>
    )
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("names a single role's (?) after the role", () => {
    renderTag(<RoleTag role="Supervisor" help="Whole folder, money off." />)
    expect(screen.getByRole("button")).toHaveAccessibleName("About the Supervisor role")
  })
})
