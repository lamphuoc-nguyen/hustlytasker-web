import { ApiError } from "@/lib/api/client"
import { apiErrorMessage } from "@/lib/api-error-messages"

/**
 * The client portal (`/share/{token}`) in the client's words. The backend writes its messages in Vietnamese and a client
 * only ever reads English, so the portal never shows `err.message`: it shows the text for the code, or the caller's own
 * English fallback.
 */
export const PORTAL_ERROR_MESSAGES: Readonly<Record<number, string>> = {
  1128: "Something changed while you were looking. Refresh and try again.",
  1171: "This link isn't available anymore.",
  1172: "This invoice isn't ready to download yet. Please contact the team.",
  1173: "We couldn't build the PDF for this invoice. Please try again later.",
  1174: "This was already approved.",
  1175: "This isn't waiting for your review anymore. Refresh to see where it is.",
  1176: "Describe what needs to change.",
  1177: "Write something first.",
  1178: "This can be rated once it's approved.",
  1179: "This work has already been rated.",
  // Round B/C: a request is filed under one of the link's workspaces (never a payroll period).
  1180: "Pick a valid brand and workspace.",
  1181: "Couldn't send your request. Please try again.",
  1182: "That code isn't right, or it has expired.",
  1183: "Too many wrong tries. Ask for a new code.",
  1184: "This unsubscribe link isn't valid.",
  1185: "We couldn't build the zip. Please try again.",
  1186: "That request wasn't found.",
  1187: "The team already accepted this request.",
  1188: "That comment wasn't found.",
  1189: "The comment you're replying to is gone.",
  1222: "This link needs its password.",
  1223: "That password isn't right.",
  1337: "The team has paused new requests.",
  1387: "Your link can view this, but not comment.",
}

/** English text for a failed portal call; `fallback` (English) covers network failures and codes not listed here. */
export function portalErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.status === 429) return "Too many attempts. Wait a minute and try again."
    if (err.code !== undefined && PORTAL_ERROR_MESSAGES[err.code]) return PORTAL_ERROR_MESSAGES[err.code]
  }
  return apiErrorMessage(err, fallback)
}
