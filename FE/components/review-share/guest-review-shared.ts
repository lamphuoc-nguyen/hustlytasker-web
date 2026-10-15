/**
 * What the guest review page shares with the panels it is built from: the backend error
 * copy, the two shapes a pending comment can point at, and the ids both halves name.
 */
import {
  ApiError,
  GUEST_IDENTITY_REQUIRED,
  SHARE_EXPIRED,
  SHARE_PASSWORD_INCORRECT,
  SHARE_PASSWORD_REQUIRED,
  SHARE_UNAVAILABLE,
} from "@/lib/api"
import type { DrawingShape } from "@/lib/review-drawing"

const GUEST_ERROR_MESSAGES: Record<number, string> = {
  1152: "This version is still processing. Try again in a few minutes.",
  [SHARE_UNAVAILABLE]: "This link isn't available anymore.",
  [SHARE_EXPIRED]: "This link has expired.",
  [SHARE_PASSWORD_REQUIRED]: "This link needs a password.",
  [SHARE_PASSWORD_INCORRECT]: "That password isn't right.",
  [GUEST_IDENTITY_REQUIRED]: "Please add your name and email first.",
  1164: "This version isn't part of the link.",
  1165: "This version can't be reviewed yet.",
  1166: "The review just changed. Reload the page and try again.",
  1167: "Comments are turned off for this link.",
  1305: "Downloads are turned off for this link.",
  1306: "You can download this version once it's approved.",
  1403: "The team hasn't opened downloads for this yet.",
  1168: "That code isn't right, or it has expired.",
  1169: "Too many wrong tries. Ask for a new code.",
  1294: "Write something or attach an image.",
  1295: "That moment is outside the video.",
  1296: "The comment you're replying to is gone.",
  1297: "An image didn't finish uploading. Remove it and try again.",
  1298: "Images can be at most 10 MB.",
  1299: "Only JPEG, PNG, WebP and GIF images can be attached.",
  1300: "That image is already on another comment.",
  1303: "That reaction isn't a valid emoji.",
  1304: "You can only change your own comments.",
}

export const QUICK_REACTIONS = ["👍", "🎉", "❤️", "👀"]

export function describeGuestError(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.status === 429) return "Too many attempts. Wait a minute and try again."
    if (err.code !== undefined && GUEST_ERROR_MESSAGES[err.code]) return GUEST_ERROR_MESSAGES[err.code]
  }
  return fallback
}

/** The comment box's id — the Comment tool puts the cursor there. */
export const COMPOSER_ID = "guest-review-composer"

/** What the next top-level comment points at beyond the playhead: a time range and/or a drawing on a frame. */
export interface Section {
  startMs: number
  /** null while only the in-point is set. */
  endMs: number | null
}
export interface PendingDrawing {
  atMs: number
  /** Video-review R6: v2 shapes (pen, line, arrow, rectangle) — and the undone ones Redo puts back. */
  shapes: DrawingShape[]
  redo: DrawingShape[]
  /** Pen down on the paused frame. */
  editing: boolean
}
