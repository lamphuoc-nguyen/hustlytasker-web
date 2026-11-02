import type { PortalAppearance, ProfileSettingsResponse } from "@/lib/api"

/** What the portal looks like when an agency hasn't set anything — the same defaults the backend fills in. */
export const DEFAULT_PORTAL_APPEARANCE: PortalAppearance = {
  agencyName: null,
  logoUrl: null,
  accent: null,
  theme: "LIGHT",
  showProjectHeader: true,
  headerCollapsed: false,
  showAgencyBranding: true,
  hideProductMark: false,
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i

export function isValidAccent(value: string) {
  return HEX.test(value.trim())
}

/** `#abc` → `#aabbcc`; null for anything that isn't a hex colour. */
function expand(hex: string): string | null {
  const v = hex.trim()
  if (!HEX.test(v)) return null
  return v.length === 4 ? `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}` : v.toLowerCase()
}

/** Relative luminance (WCAG 2) of a `#rrggbb` colour. */
function luminance(hex: string) {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

/**
 * The CSS variables that recolour primary actions in the agency's accent, with a readable text colour on top (dark
 * or white, whichever contrasts more). Null when there's no valid accent — the theme's own colours apply.
 */
export function accentVariables(accent: string | null | undefined): Record<string, string> | null {
  const hex = accent ? expand(accent) : null
  if (!hex) return null
  const L = luminance(hex)
  // Contrast against #0f172b (L≈0.009) vs white (L=1): pick the larger ratio.
  const onDark = (L + 0.05) / (0.009 + 0.05)
  const onWhite = 1.05 / (L + 0.05)
  return {
    "--primary": hex,
    "--primary-foreground": onDark >= onWhite ? "#0f172b" : "#ffffff",
    "--ring": hex,
  }
}

/**
 * Text and icons in the accent, where `accentVariables` only recolours fills. Mixed towards the page's own foreground so
 * it reads in both themes: at 40% accent it holds at least 5:1 on an accent-tinted chip for any accent tried, black and
 * white included (measured in a browser; 50% falls to 3.65:1). Null when there's no valid accent.
 */
export function accentInkVariable(accent: string | null | undefined): Record<string, string> | null {
  const hex = accent ? expand(accent) : null
  return hex ? { "--primary-ink": `color-mix(in oklab, ${hex} 40%, var(--foreground))` } : null
}

/** The portal look an agency's saved settings produce (settings page → preview). */
export function appearanceFromSettings(s: ProfileSettingsResponse): PortalAppearance {
  return {
    agencyName: s.name,
    logoUrl: s.logoUrl,
    accent: s.portalAccent,
    theme: s.portalTheme ?? "LIGHT",
    showProjectHeader: s.portalShowProjectHeader ?? true,
    headerCollapsed: s.portalHeaderCollapsed ?? false,
    showAgencyBranding: s.portalShowAgencyBranding ?? true,
  }
}
