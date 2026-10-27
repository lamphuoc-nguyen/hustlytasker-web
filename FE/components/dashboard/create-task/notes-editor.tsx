"use client"

import { useEffect, useRef } from "react"
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Heading2,
  Italic,
  LayoutTemplate,
  Link as LinkIcon,
  List,
  ListChecks,
  ListOrdered,
  Redo,
  Strikethrough,
  Underline,
  Undo,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { sanitizeNotesHtml } from "@/lib/sanitize-html"
import { normalizePastedHtml, plainTextToHtml } from "@/lib/rich-text"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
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
  /** Canned structures offered in a "Templates" menu — inserted at the caret (or into an empty editor). */
  templates?: { label: string; html: string }[]
  placeholder?: string
  /** What the editor lets through (defaults to task notes' allowlist). */
  sanitize?: (html: string) => string
  /**
   * Adds a Checklist tool: `<ul data-checklist>` whose lines tick on a click in their box (`data-checked`). The
   * sanitizer must keep those two attributes — `sanitizeDocumentHtml` does.
   */
  checklist?: boolean
  /**
   * "page": a document laid out like Timeliner's — the toolbar across the top, the text on a sheet centred in a
   * scrolling desk. Default "card": a bordered box for notes.
   */
  layout?: "card" | "page"
  /** Shown at the right end of the toolbar (the page layout's save status). */
  toolbarEnd?: React.ReactNode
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
  templates,
  placeholder = "Type your note here...",
  sanitize = sanitizeNotesHtml,
  checklist = false,
  layout = "card",
  toolbarEnd,
}: NotesEditorProps) {
  const page = layout === "page"
  const editorRef = useRef<HTMLDivElement>(null)
  // The last HTML this editor itself emitted via `onChange`. Lets the sync
  // effect below tell "the parent's `value` changed because we just typed"
  // (skip re-writing the DOM — that would reset the caret to the start on
  // every keystroke) apart from "the parent changed `value` for its own
  // reason" (an external reset/revert, or switching tasks — do re-sync).
  const lastEmittedRef = useRef<string | null>(null)
  // Where the caret was when focus left for the Templates menu — restored before inserting there.
  const savedRangeRef = useRef<Range | null>(null)

  useEffect(() => {
    if (autoFocus) editorRef.current?.focus()
  }, [autoFocus])

  useEffect(() => {
    const el = editorRef.current
    if (!el || value === lastEmittedRef.current) return
    el.innerHTML = sanitize(value)
    lastEmittedRef.current = value
  }, [value, sanitize])

  function emitChange() {
    const html = sanitize(editorRef.current?.innerHTML ?? "")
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

  function insertTemplate(html: string) {
    const el = editorRef.current
    if (!el) return
    el.focus()
    // An empty editor has no caret position worth keeping — put the template in as the whole content.
    if (!el.textContent?.trim()) {
      el.innerHTML = sanitize(html)
      emitChange()
      return
    }
    const range = savedRangeRef.current
    const selection = window.getSelection()
    if (range && selection && el.contains(range.commonAncestorContainer)) {
      selection.removeAllRanges()
      selection.addRange(range)
    }
    document.execCommand("insertHTML", false, sanitize(html))
    emitChange()
  }

  /** A bullet list at the caret, marked as a checklist (or an existing bullet list turned into one). */
  function insertChecklist() {
    const el = editorRef.current
    if (!el) return
    el.focus()
    const selection = window.getSelection()
    const inList = selection?.anchorNode ? closestList(selection.anchorNode, el) : null
    if (!inList) document.execCommand("insertUnorderedList")
    const list = selection?.anchorNode ? closestList(selection.anchorNode, el) : null
    if (list) list.setAttribute("data-checklist", "true")
    emitChange()
  }

  /**
   * A link opens in a new tab on Ctrl/Cmd+click while writing (a plain click places the caret to edit its text), or
   * on a plain click when the editor is read-only. A click in a checklist line's box (its left gutter) ticks or
   * unticks it.
   */
  function handleClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!(e.target instanceof Element)) return
    const link = e.target.closest("a[href]")
    if (link && editorRef.current?.contains(link) && (disabled || e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      const href = link.getAttribute("href") ?? ""
      if (SAFE_URL_PATTERN.test(href.trim())) window.open(href.trim(), "_blank", "noopener,noreferrer")
      return
    }
    if (!checklist || disabled || !(e.target instanceof HTMLElement)) return
    const li = e.target.closest("li")
    if (!li || !li.parentElement?.hasAttribute("data-checklist")) return
    if (e.clientX - li.getBoundingClientRect().left > 24) return
    e.preventDefault()
    if (li.getAttribute("data-checked") === "true") li.removeAttribute("data-checked")
    else li.setAttribute("data-checked", "true")
    emitChange()
  }

  function handlePaste(e: React.ClipboardEvent<HTMLDivElement>) {
    e.preventDefault()
    const html = e.clipboardData.getData("text/html")
    const text = e.clipboardData.getData("text/plain")
    // Docs and most pages carry bold/italic/underline as inline styles the sanitizer drops — map them to tags first.
    document.execCommand("insertHTML", false, sanitize(html ? normalizePastedHtml(html) : plainTextToHtml(text)))
    emitChange()
  }

  return (
    <div className={cn("flex flex-col overflow-hidden", !page && "rounded-lg border border-border", className)}>
      <div
        className={cn(
          "flex flex-wrap items-center gap-1.5 border-b border-border",
          page ? "shrink-0 bg-background px-3 py-1.5" : "bg-muted/40 p-1.5"
        )}
      >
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
            <TooltipContent>Link · Ctrl/Cmd+click a link to open it</TooltipContent>
          </Tooltip>
          {checklist && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <ToggleGroupItem
                    value="checklist"
                    aria-label="Checklist"
                    disabled={disabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={insertChecklist}
                    className="size-7 min-w-7"
                  />
                }
              >
                <ListChecks className="size-3.5" />
              </TooltipTrigger>
              <TooltipContent>Checklist</TooltipContent>
            </Tooltip>
          )}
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

        {templates && templates.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={disabled}
              onMouseDown={(e) => e.preventDefault()}
              className="flex h-7 items-center gap-1 rounded-md border border-border px-2 text-xs text-foreground hover:bg-muted disabled:opacity-50"
            >
              <LayoutTemplate className="size-3.5" />
              Templates
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-52">
              {templates.map((t) => (
                <DropdownMenuItem key={t.label} onClick={() => insertTemplate(t.html)}>
                  {t.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {toolbarEnd && <div className="ml-auto flex items-center gap-2">{toolbarEnd}</div>}
      </div>

      <PageDesk page={page}>
      <div
        ref={editorRef}
        contentEditable={!disabled}
        suppressContentEditableWarning
        onInput={emitChange}
        onPaste={handlePaste}
        onClick={handleClick}
        onBlur={() => {
          const selection = window.getSelection()
          savedRangeRef.current = selection && selection.rangeCount > 0 ? selection.getRangeAt(0).cloneRange() : null
          onBlur?.()
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault()
            onEscape?.()
          }
        }}
        data-placeholder={placeholder}
        className={cn(
          page
            ? "mx-auto min-h-[70vh] w-full max-w-[816px] rounded-sm bg-card px-6 py-10 text-[15px] leading-relaxed text-foreground shadow-sm ring-1 ring-border outline-none sm:px-16 sm:py-14"
            : "min-h-28 w-full flex-1 overflow-y-auto px-3 py-2.5 text-sm text-foreground outline-none",
          "empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)]",
          // Tailwind's preflight strips list bullets, heading sizes and link styling, so
          // execCommand("insertUnorderedList") etc. "worked" but looked like nothing happened.
          // `rich-text` (globals.css) is the same styling every read-only view uses (RichTextView).
          "rich-text",
          checklist && "rich-checklist"
        )}
      />
      </PageDesk>
    </div>
  )
}

/** The scrolling surface a page-layout document sits on; a plain pass-through otherwise. */
function PageDesk({ page, children }: { page: boolean; children: React.ReactNode }) {
  if (!page) return <>{children}</>
  return <div className="min-h-0 flex-1 overflow-y-auto bg-muted/40 px-3 py-6 sm:px-8 sm:py-10">{children}</div>
}

/** The `ul` the caret is in, if it's inside the editor. */
function closestList(node: Node, root: HTMLElement): HTMLUListElement | null {
  const el = node instanceof HTMLElement ? node : node.parentElement
  const list = el?.closest("ul")
  return list && root.contains(list) ? list : null
}
