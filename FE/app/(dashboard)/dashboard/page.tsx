"use client"

import { useRef, useState } from "react"
import { PanelRightOpen } from "lucide-react"
import type { PanelImperativeHandle } from "react-resizable-panels"

import { cn } from "@/lib/utils"
import BoardWidgetsPanel from "@/components/dashboard/board-widgets-panel"
import TaskBoardView from "@/components/dashboard/task-board-view"
import { Button } from "@/components/ui/button"
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable"

export default function DashboardPage() {
  const widgetsPanelRef = useRef<PanelImperativeHandle>(null)
  // Mirrors the panel's own imperative `isCollapsed()` so the floating
  // "expand" button below only shows up once it's actually fully closed —
  // dragging the handle in past `minSize` collapses it too (that's the
  // `collapsible` prop below), not just the panel's own collapse button.
  const [widgetsCollapsed, setWidgetsCollapsed] = useState(false)

  return (
    <div className="relative h-[calc(100dvh-8rem)] min-h-[520px]">
      <ResizablePanelGroup
        orientation="horizontal"
        className="h-full overflow-hidden rounded-xl border"
      >
        {/*
          85/15 default (not 75/25): the board needs ~1550px just for its 6
          columns at their floor width, so the left panel starts as wide as
          possible while still leaving the right panel visibly present — on
          most laptop-width screens even this won't fit all 6 in one row, at
          which point the board's own auto-fit grid wraps them (by design).
        */}
        <ResizablePanel defaultSize={85} className="min-w-0">
          <div className="h-full overflow-hidden p-4">
            <TaskBoardView />
          </div>
        </ResizablePanel>
        <ResizableHandle className="before:bg-muted-foreground/20 hover:before:bg-muted-foreground/40 active:before:bg-primary before:pointer-events-none before:absolute before:top-1/2 before:left-1/2 before:z-10 before:h-8 before:w-1 before:-translate-x-1/2 before:-translate-y-1/2 before:scale-y-75 before:rounded-full before:transition-all before:duration-300 before:ease-[cubic-bezier(0.32,0.72,0,1)] hover:before:scale-y-100 active:before:h-14 active:before:w-1.5 active:before:scale-y-100" />
        <ResizablePanel
          panelRef={widgetsPanelRef}
          collapsible
          collapsedSize={0}
          onResize={() => setWidgetsCollapsed(!!widgetsPanelRef.current?.isCollapsed())}
          defaultSize={15}
          // Floor wide enough for the button below to never spill past this
          // panel's own border when someone drags the handle in close —
          // dragging past this floor collapses the panel instead of just
          // clamping at it (see `collapsible` above).
          minSize="12rem"
          className={cn("min-w-0", !widgetsCollapsed && "border-l border-border")}
        >
          <BoardWidgetsPanel />
        </ResizablePanel>
      </ResizablePanelGroup>

      {widgetsCollapsed && (
        <Button
          variant="outline"
          size="icon"
          aria-label="Expand widgets panel"
          onClick={() => widgetsPanelRef.current?.expand()}
          className="absolute top-4 right-4 z-10 shadow-sm"
        >
          <PanelRightOpen className="size-4" />
        </Button>
      )}
    </div>
  )
}
