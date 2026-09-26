/** Unsent discussion messages are kept per channel in this browser, under this prefix. */
export const DISCUSSION_DRAFT_PREFIX = "velox-discussion-draft:"

export const discussionDraftKey = (channelKey: string) => `${DISCUSSION_DRAFT_PREFIX}${channelKey}`

/**
 * Forgets every unsent message on an explicit sign-out: a draft is the user's own words about client work, and on a
 * shared computer it would otherwise outlive the session for whoever signs in next. (A session that merely expires
 * keeps them — the same person signing back in wants their draft.)
 */
export function clearDiscussionDrafts(): void {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i)
      if (key?.startsWith(DISCUSSION_DRAFT_PREFIX)) localStorage.removeItem(key)
    }
  } catch {
    // Storage unavailable — nothing was kept there either.
  }
}
