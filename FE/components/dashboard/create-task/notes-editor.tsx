"use client"

import { useEffect, useRef } from "react"
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Heading2,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Redo,
  Strikethrough,
  Underline,
  Undo,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { sanitizeNotesHtml } from "@/lib/sanitize-html"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

interface NotesEditorProps {
  value: string
  onChange: (html: string) => void
  /** Fires when focus leaves the editor entirely (not for toolbar clicks, which never steal focus). */
  onBlur?: () => void
  onEscape?: () => void
  autoFocus?: boolean
  disabled?: boolean
  className?: string
}

const TOOLBAR: { icon: React.ComponentType<{ className?: string }>; command: string; arg?: string; title: string }[] = [
  { icon: Undo, command: "undo", title: "Undo" },
  { icon: Redo, command: "redo", title: "Redo" },
  { icon: Bold, command: "bold", title: "Bold" },
  { icon: Italic, command: "italic", title: "Italic" },
  { icon: Underline, command: "underline", title: "Underline" },
  { icon: Strikethrough, command: "strikeThrough", title: "Strikethrough" },
  { icon: Heading2, command: "formatBlock", arg: "h2", title: "Heading" },
  { icon: List, command: "insertUnorderedList", title: "Bullet list" },
  { icon: ListOrdered, command: "insertOrderedList", title: "Numbered list" },
]

const ALIGN_TOOLBAR: { icon: React.ComponentType<{ className?: string }>; command: string; title: string }[] = [
  { icon: AlignLeft, command: "justifyLeft", title: "Align left" },
  { icon: AlignCenter, command: "justifyCenter", title: "Align center" },
  { icon: AlignRight, command: "justifyRight", title: "Align right" },
]

/** Only these schemes are allowed for user-entered links — blocks `javascript:`/`data:` payloads. */
const SAFE_URL_PATTERN = /^(https?:|mailto:)/i

export default function NotesEditor({
  value,
  onChange,
  onBlur,
  onEscape,
  autoFocus,
  disabled,
  className,
}: NotesEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null)
  // The last HTML this editor itself emitted via `onChange`. Lets the sync
  // effect below tell "the parent's `value` changed because we just typed"
  // (skip re-writing the DOM — that would reset the caret to the start on
  // every keystroke) apart from "the parent changed `value` for its own
  // reason" (an external reset/revert, or switching tasks — do re-sync).
  const lastEmittedRef = useRef<string | null>(null)

  useEffect(() => {
    if (autoFocus) editorRef.current?.focus()
  }, [autoFocus])

  useEffect(() => {
    const el = editorRef.current
    if (!el || value === lastEmittedRef.current) return
    el.innerHTML = sanitizeNotesHtml(value)
    lastEmittedRef.current = value
  }, [value])

  function emitChange() {
    const html = sanitizeNotesHtml(editorRef.current?.innerHTML ?? "")
    lastEmittedRef.current = html
    onChange(html)
  }

  function exec(command: string, arg?: string) {
    editorRef.current?.focus()
    document.execCommand(command, false, arg)
    emitChange()
  }

  function insertLink() {
    const url = window.prompt("Link URL")
    if (!url) return
    if (!SAFE_URL_PATTERN.test(url.trim())) {
      window.alert("Only http://, https://, or mailto: links are allowed.")
      return
    }
    exec("createLink", url.trim())
  }

  function handlePaste(e: React.ClipboardEvent<HTMLDivElement>) {
    e.preventDefault()
    const html = e.clipboardData.getData("text/html")
    const text = e.clipboardData.getData("text/plain")
    document.execCommand("insertHTML", false, sanitizeNotesHtml(html || text))
    emitChange()
  }

  return (
    <div className={cn("flex flex-col overflow-hidden rounded-lg border border-border", className)}>
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-muted/40 p-1.5">
        <ToggleGroup variant="outline" size="sm" className="gap-0.5">
          {TOOLBAR.map(({ icon: Icon, command, arg, title }) => (
            <Tooltip key={title}>
              <TooltipTrigger
                render={
                  <ToggleGroupItem
                    value={command}
                    aria-label={title}
                    disabled={disabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => exec(command, arg)}
                    className="size-7 min-w-7"
                  />
                }
              >
                <Icon className="size-3.5" />
              </TooltipTrigger>
              <TooltipContent>{title}</TooltipContent>
            </Tooltip>
          ))}
          <Tooltip>
            <TooltipTrigger
              render={
                <ToggleGroupItem
                  value="link"
                  aria-label="Link"
                  disabled={disabled}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={insertLink}
                  className="size-7 min-w-7"
                />
              }
            >
              <LinkIcon className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent>Link</TooltipContent>
          </Tooltip>
        </ToggleGroup>

        <ToggleGroup variant="outline" size="sm" className="gap-0.5">
          {ALIGN_TOOLBAR.map(({ icon: Icon, command, title }) => (
            <Tooltip key={title}>
              <TooltipTrigger
                render={
                  <ToggleGroupItem
                    value={command}
                    aria-label={title}
                    disabled={disabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => exec(command)}
                    className="size-7 min-w-7"
                  />
                }
              >
                <Icon className="size-3.5" />
              </TooltipTrigger>
              <TooltipContent>{title}</TooltipContent>
            </Tooltip>
          ))}
        </ToggleGroup>
      </div>

      <div
        ref={editorRef}
        contentEditable={!disabled}
        suppressContentEditableWarning
        onInput={emitChange}
        onPaste={handlePaste}
        onBlur={onBlur}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault()
            onEscape?.()
          }
        }}
        data-placeholder="Type your note here..."
        className={cn(
          "min-h-28 w-full flex-1 overflow-y-auto px-3 py-2.5 text-sm text-foreground outline-none",
          "empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)]",
          // Tailwind's preflight strips list-style/padding from `ul`/`ol`, so
          // execCommand("insertUnorderedList"/"insertOrderedList") silently
          // "worked" (the DOM had a real <ul>/<ol>) but rendered as plain,
          // unindented text — indistinguishable from doing nothing. Mirror
          // the classes the read-only note view already applies for this.
          "[&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
        )}
      />
    </div>
  )
}
