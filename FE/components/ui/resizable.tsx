"use client"

import * as React from "react"
import * as ResizablePrimitive from "react-resizable-panels"

import { cn } from "@/lib/utils"

function ResizablePanelGroup({
  className,
  orientation = "horizontal",
  ...props
}: React.ComponentProps<typeof ResizablePrimitive.Group>) {
  return (
    <ResizablePrimitive.Group
      data-slot="resizable-panel-group"
      data-orientation={orientation}
      orientation={orientation}
      className={cn(
        "flex h-full w-full data-vertical:flex-col",
        className
      )}
      {...props}
    />
  )
}

function ResizablePanel({
  defaultSize,
  ...props
}: React.ComponentProps<typeof ResizablePrimitive.Panel>) {
  return (
    <ResizablePrimitive.Panel
      data-slot="resizable-panel"
      // This library reads a bare number as pixels; the panels here are
      // meant to split the group proportionally like the classic
      // percentage-based API, so a number is treated as a percent instead.
      defaultSize={typeof defaultSize === "number" ? `${defaultSize}%` : defaultSize}
      {...props}
    />
  )
}

function ResizableHandle({
  className,
  ...props
}: React.ComponentProps<typeof ResizablePrimitive.Separator>) {
  return (
    <ResizablePrimitive.Separator
      data-slot="resizable-handle"
      className={cn("relative flex w-px shrink-0 outline-none", className)}
      {...props}
    />
  )
}

export { ResizablePanelGroup, ResizablePanel, ResizableHandle }
