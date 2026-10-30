"use client"

import { useRef, type ReactNode } from "react"
import { MoreHorizontal } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

/**
 * One entry of a task row's or card's menu. The same list feeds the right-click menu and the "⋯" button, so the two
 * never offer different things. A destructive entry after others gets its separator.
 */
export interface TaskMenuAction {
  id: string
  label: string
  icon: ReactNode
  onSelect: () => void
  destructive?: boolean
  /** The action moves focus itself (Rename's input): the "⋯" menu doesn't hand focus back to its button on close. */
  takesFocus?: boolean
}

/** The right-click menu around `children` (the row or card). Nothing to offer: `children` alone, with no menu. */
export function TaskContextMenu({ actions, children }: { actions: TaskMenuAction[]; children: ReactNode }) {
  if (actions.length === 0) return <>{children}</>
  return (
    <ContextMenu>
      <ContextMenuTrigger>{children}</ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        {actions.map((action, index) => (
          <MenuEntry key={action.id} action={action} separated={!!action.destructive && index > 0} kind="context" />
        ))}
      </ContextMenuContent>
    </ContextMenu>
  )
}

function MenuEntry({ action, separated, kind }: { action: TaskMenuAction; separated: boolean; kind: "context" | "dropdown" }) {
  const Item = kind === "context" ? ContextMenuItem : DropdownMenuItem
  const Separator = kind === "context" ? ContextMenuSeparator : DropdownMenuSeparator
  return (
    <>
      {separated && <Separator />}
      <Item variant={action.destructive ? "destructive" : "default"} onClick={action.onSelect}>
        {action.icon}
        {action.label}
      </Item>
    </>
  )
}

function stop(event: React.SyntheticEvent) {
  event.stopPropagation()
}

/** Escape is Base UI's (it closes the menu); every other key stays here — a drag sensor reads Space/Enter as "pick up". */
function stopKeys(event: React.KeyboardEvent) {
  if (event.key !== "Escape") event.stopPropagation()
}

/**
 * The "⋯" button: the same actions as the right-click menu, for touch screens and for anyone who doesn't think to
 * right-click. Events from the button and its (portaled) menu stop here, so the row or card behind it never opens,
 * drags or shows its own context menu because of them.
 */
export function TaskMoreMenu({ title, actions, className }: { title: string; actions: TaskMenuAction[]; className?: string }) {
  const keepFocus = useRef(false)
  if (actions.length === 0) return null
  return (
    <span
      className="contents"
      onClick={stop}
      onDoubleClick={stop}
      onPointerDown={stop}
      onMouseDown={stop}
      onTouchStart={stop}
      onContextMenu={stop}
      onKeyDown={stopKeys}
    >
      <DropdownMenu onOpenChange={(open) => open && (keepFocus.current = false)}>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`More actions: ${title}`}
              title="More actions"
              className={cn("text-muted-foreground hover:text-foreground", className)}
            />
          }
        >
          <MoreHorizontal aria-hidden="true" className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48" finalFocus={() => !keepFocus.current}>
          {actions.map((action, index) => (
            <MenuEntry
              key={action.id}
              action={{
                ...action,
                onSelect: () => {
                  keepFocus.current = !!action.takesFocus
                  action.onSelect()
                },
              }}
              separated={!!action.destructive && index > 0}
              kind="dropdown"
            />
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  )
}
