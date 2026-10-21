import { describe, expect, it } from "vitest"

import { cn, getInitials, TYPE_ROLES } from "@/lib/utils"

describe("cn — the type roles are font sizes, not colours (CO-01)", () => {
  it("keeps a role next to a text colour, in either order", () => {
    expect(cn("text-meta text-muted-foreground")).toBe("text-meta text-muted-foreground")
    expect(cn("text-muted-foreground", "text-meta")).toBe("text-muted-foreground text-meta")
    for (const role of TYPE_ROLES) {
      expect(cn(`text-${role}`, "text-foreground")).toBe(`text-${role} text-foreground`)
      expect(cn(`text-${role}`, "text-primary-ink")).toBe(`text-${role} text-primary-ink`)
      expect(cn("text-amber-800", `text-${role}`)).toBe(`text-amber-800 text-${role}`)
    }
  })

  it("lets the later size win between a role and a Tailwind size", () => {
    expect(cn("text-sm", "text-meta")).toBe("text-meta")
    expect(cn("text-meta", "text-sm")).toBe("text-sm")
    for (const role of TYPE_ROLES) {
      expect(cn("text-xs", `text-${role}`)).toBe(`text-${role}`)
      expect(cn("text-[11px]", `text-${role}`)).toBe(`text-${role}`)
    }
    expect(cn("text-page", "text-section")).toBe("text-section")
  })

  it("drops an earlier line height, as for any font size (a role sets its own)", () => {
    expect(cn("leading-tight", "text-body")).toBe("text-body")
  })

  it("still merges colours and sizes as before", () => {
    expect(cn("text-red-500", "text-blue-500")).toBe("text-blue-500")
    expect(cn("text-xs", "text-sm")).toBe("text-sm")
    expect(cn("text-xs text-muted-foreground", "text-foreground")).toBe("text-xs text-foreground")
    expect(cn("dark:text-amber-300", "dark:text-amber-400")).toBe("dark:text-amber-400")
    expect(cn("px-2", false, null, undefined, { "px-3": true })).toBe("px-3")
  })

  it("leaves the type-* utilities alone", () => {
    expect(cn("type-meta", "text-foreground")).toBe("type-meta text-foreground")
    expect(cn("type-section", "text-meta")).toBe("type-section text-meta")
  })
})

describe("getInitials", () => {
  it.each([
    ["Mia Tran", "MT"],
    ["  mia   van tran ", "MV"],
    ["mia", "MI"],
    ["u1", "U1"],
  ])("%s → %s", (name, initials) => {
    expect(getInitials(name)).toBe(initials)
  })
})
