import { cn } from "@/lib/utils"

/**
 * A bordered container that lays out a header, one or more content panels,
 * and a footer as a single visual block. `stacked` removes the gap between
 * panels and squares off the edges where they meet, so header/panel/footer
 * read as one seamless card instead of three separate ones; `dense` drops
 * the panel's own padding so the header/footer own the spacing instead.
 */
function Frame({
  className,
  stacked,
  dense,
  ...props
}: React.ComponentProps<"div"> & { stacked?: boolean; dense?: boolean }) {
  return (
    <div
      data-slot="frame"
      data-stacked={stacked || undefined}
      data-dense={dense || undefined}
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground",
        stacked
          ? "gap-0 divide-y divide-border"
          : "gap-3 border-none bg-transparent",
        className
      )}
      {...props}
    />
  )
}

function FramePanel({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="frame-panel" className={cn("bg-card", className)} {...props} />
}

function FrameHeader({ className, ...props }: React.ComponentProps<"header">) {
  return (
    <header
      data-slot="frame-header"
      className={cn("flex flex-col gap-1 p-4", className)}
      {...props}
    />
  )
}

function FrameTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="frame-title"
      className={cn("text-base font-semibold text-foreground", className)}
      {...props}
    />
  )
}

function FrameDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="frame-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

function FrameFooter({ className, ...props }: React.ComponentProps<"footer">) {
  return (
    <footer
      data-slot="frame-footer"
      className={cn("flex flex-col gap-2 p-4", className)}
      {...props}
    />
  )
}

export { Frame, FramePanel, FrameHeader, FrameTitle, FrameDescription, FrameFooter }
