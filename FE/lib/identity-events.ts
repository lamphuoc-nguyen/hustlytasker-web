/**
 * Written when this browser's signed-in identity changes (starting or ending an
 * impersonation). Cookies are shared across tabs, so every other open tab is now
 * talking to the API as someone else — the `storage` event lets them reload
 * instead of showing the previous user.
 */
export const IDENTITY_CHANGED_KEY = "ht:identity-changed"

export function notifyIdentityChanged(): void {
  try {
    localStorage.setItem(IDENTITY_CHANGED_KEY, String(Date.now()))
  } catch {
    // Storage unavailable — other tabs catch up on their next full load.
  }
}
