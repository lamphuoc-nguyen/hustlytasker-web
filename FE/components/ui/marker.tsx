import * as React from "react"

import { cn } from "@/lib/utils"

function Marker({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="marker"
      className={cn(
        "flex items-center gap-1.5 text-xs text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

const markerContentClassName =
  "inline-flex items-center rounded-full bg-muted px-2 py-0.5 font-medium text-muted-foreground"

function MarkerContent({
  className,
  asChild,
  ...props
}:
  | (React.ComponentProps<"span"> & { asChild?: false })
  | (React.ComponentProps<"button"> & { asChild: true })) {
  if (asChild) {
    return (
      <button
        data-slot="marker-content"
        className={cn(markerContentClassName, className)}
        {...(props as React.ComponentProps<"button">)}
      />
    )
  }
  return (
    <span
      data-slot="marker-content"
      className={cn(markerContentClassName, className)}
      {...(props as React.ComponentProps<"span">)}
    />
  )
}

export { Marker, MarkerContent }
