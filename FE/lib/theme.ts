/**
 * Theme preference — shared by the pre-paint inline script in the root layout
 * and the `useTheme` hook. Deliberately no "use client": the root layout (a
 * Server Component) imports THEME_INIT_SCRIPT as a plain string.
 */

export type Theme = "light" | "dark" | "system"

export const THEME_STORAGE_KEY = "theme"

const DARK_QUERY = "(prefers-color-scheme: dark)"

export function readStoredTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY)
    return stored === "light" || stored === "dark" ? stored : "system"
  } catch {
    return "system"
  }
}

export function applyTheme(theme: Theme) {
  const isDark = theme === "dark" || (theme === "system" && window.matchMedia(DARK_QUERY).matches)
  document.documentElement.classList.toggle("dark", isDark)
}

/**
 * Runs synchronously in <head> while the HTML is parsed, before first paint,
 * so a refresh never shows the wrong theme — and it doesn't depend on a theme
 * toggle being mounted (the dashboard's lives inside a closed dropdown). Also
 * follows OS changes while the preference is "system".
 * Mirrors readStoredTheme + applyTheme above; keep them in sync.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var q=window.matchMedia("${DARK_QUERY}");var apply=function(){var t=localStorage.getItem("${THEME_STORAGE_KEY}");document.documentElement.classList.toggle("dark",t==="dark"||(t!=="light"&&q.matches))};apply();q.addEventListener("change",apply)}catch(e){}})()`
