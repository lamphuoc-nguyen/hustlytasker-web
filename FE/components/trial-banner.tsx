"use client"

/**
 * Thin notice shown on every page while hustlytasker.com runs in TRIAL MODE (before cutover): data there is a copy of
 * the live system that is overwritten every Sunday 02:00 VN, so anything typed in is lost. Rendered only when the image
 * is built with NEXT_PUBLIC_TRIAL_MODE=true (FE/Dockerfile); the production image is built without it.
 *
 * The ✕ hides it in this browser (localStorage), same store pattern as the What's New dot.
 */
import { useSyncExternalStore } from "react"
import { X } from "lucide-react"

const DISMISSED_KEY = "trial-banner-dismissed"

// Covers storage that throws (private mode, blocked site data): the banner stays closed until the next load.
let dismissedThisLoad = false
const listeners = new Set<() => void>()
function subscribe(onChange: () => void) {
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
  }
}

function readDismissed(): boolean {
  if (dismissedThisLoad) return true
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === "1"
  } catch {
    return false
  }
}

function dismiss() {
  dismissedThisLoad = true
  try {
    window.localStorage.setItem(DISMISSED_KEY, "1")
  } catch {
    // Not persisted: the banner comes back on the next load.
  }
  listeners.forEach((listener) => listener())
}

export default function TrialBanner() {
  // The server can't know this browser closed it, so it renders nothing and the banner appears once hydrated —
  // a closed banner never flashes on load.
  const dismissed = useSyncExternalStore(subscribe, readDismissed, () => true)
  if (dismissed) return null

  return (
    <div
      role="status"
      className="sticky top-0 z-[60] flex w-full items-center gap-2 bg-amber-400 py-2 pl-4 pr-2 text-sm font-medium text-amber-950"
    >
      <p className="flex-1 text-center">
        Bản dùng thử: mọi thay đổi ở đây sẽ bị xoá lúc 2:00 sáng Chủ nhật hằng tuần. Làm việc thật trên{" "}
        <a href="https://hustlytasker.xyz" className="underline underline-offset-2">
          hustlytasker.xyz
        </a>
        . <span className="opacity-80">Trial copy: changes are wiped every Sunday 02:00 (GMT+7).</span>
      </p>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Đóng thông báo"
        title="Đóng"
        className="shrink-0 rounded p-1 hover:bg-amber-500/60 focus-visible:outline-2 focus-visible:outline-amber-950"
      >
        <X className="size-4" />
      </button>
    </div>
  )
}
