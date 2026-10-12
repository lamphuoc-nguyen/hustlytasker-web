import { AlertTriangle, RotateCw } from "lucide-react"

import { SUPPORT_MAILTO } from "@/lib/support"
import { cn } from "@/lib/utils"

interface PageErrorProps {
  title?: string
  message: string
  onRetry?: () => void
  className?: string
}

/**
 * Full-content-area error guard for pages/views that fail to load data.
 * Renders inside existing page chrome (navbar/sidebar stay mounted) and
 * surfaces the underlying message plus a way to recover or get help.
 */
export function PageError({
  title = "Something went wrong",
  message,
  onRetry,
  className,
}: PageErrorProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-6 py-12 text-center dark:border-red-500/30 dark:bg-red-500/10",
        className,
      )}
    >
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-red-100 text-red-600 dark:bg-red-500/15 dark:text-red-400">
        <AlertTriangle className="h-5 w-5" strokeWidth={2.5} />
      </span>

      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-red-900 dark:text-red-200">{title}</h2>
        <p className="max-w-sm text-sm leading-relaxed text-red-700 dark:text-red-300">{message}</p>
      </div>

      <div className="mt-2 flex items-center gap-3">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700"
          >
            <RotateCw className="h-3.5 w-3.5" strokeWidth={2.5} />
            Try again
          </button>
        )}
        <a
          href={SUPPORT_MAILTO}
          className="text-sm font-semibold text-red-800 underline underline-offset-2 hover:text-red-900 dark:text-red-300 dark:hover:text-red-200"
        >
          Contact support
        </a>
      </div>
    </div>
  )
}
