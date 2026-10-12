"use client"

import { Toast } from "@base-ui/react/toast"
import { X, CheckCircle2, AlertCircle, Info } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * Global toast manager — usable outside React (e.g. a socket.io event
 * handler) via `toast.add(...)` / `toast.close(id)` / `toast.update(...)`,
 * same API as the Base UI `useToastManager()` hook.
 */
export const toast = Toast.createToastManager()

const typeIcon: Record<string, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
}

const typeIconStyles: Record<string, string> = {
  success: "text-emerald-600 dark:text-emerald-400",
  error: "text-destructive",
  info: "text-primary-ink",
}

function ToastList() {
  const { toasts } = Toast.useToastManager()

  return toasts.map((item) => {
    const Icon = typeIcon[item.type ?? ""] ?? Info

    return (
      <Toast.Root
        key={item.id}
        toast={item}
        className={cn(
          "w-full rounded-xl bg-popover px-4 py-3 text-popover-foreground shadow-lg ring-1 ring-foreground/10",
          "transition-all duration-300 ease-out",
          "data-starting-style:translate-y-2 data-starting-style:opacity-0",
          "data-ending-style:opacity-0"
        )}
      >
        <div className="flex items-start gap-2.5">
          <Icon className={cn("mt-0.5 size-4.5 shrink-0", typeIconStyles[item.type ?? ""] ?? typeIconStyles.info)} strokeWidth={2.5} />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {item.title && (
              <Toast.Title className="text-sm font-semibold text-foreground" />
            )}
            {item.description && (
              <Toast.Description className="text-sm text-muted-foreground" />
            )}
            {item.actionProps && (
              <Toast.Action
                {...item.actionProps}
                className="mt-1.5 w-fit text-sm font-semibold text-primary-ink underline underline-offset-2 hover:text-primary-ink/80"
              />
            )}
          </div>
          <Toast.Close
            aria-label="Dismiss notification"
            className="-mt-0.5 -mr-1 flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="size-3.5" />
          </Toast.Close>
        </div>
      </Toast.Root>
    )
  })
}

/** Mount once near the root of the app — renders every toast added via `toast.add(...)`. */
export function Toaster() {
  return (
    <Toast.Provider toastManager={toast}>
      <Toast.Portal>
        <Toast.Viewport className="fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col-reverse gap-2">
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  )
}
