"use client"

import { useRef } from "react"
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

interface NotesEditorProps {
  value: string
  onChange: (html: string) => void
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
  { icon: AlignLeft, command: "justifyLeft", title: "Align left" },
  { icon: AlignCenter, command: "justifyCenter", title: "Align center" },
  { icon: AlignRight, command: "justifyRight", title: "Align right" },
]

export default function NotesEditor({ value, onChange }: NotesEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null)

  function exec(command: string, arg?: string) {
    editorRef.current?.focus()
    document.execCommand(command, false, arg)
    onChange(editorRef.current?.innerHTML ?? "")
  }

  function insertLink() {
    const url = window.prompt("Link URL")
    if (url) exec("createLink", url)
  }

  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-border">
      <div className="flex flex-wrap items-center gap-0.5 border-b border-border bg-muted/40 p-1.5">
        {TOOLBAR.map(({ icon: Icon, command, arg, title }) => (
          <button
            key={title}
            type="button"
            title={title}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => exec(command, arg)}
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Icon className="size-3.5" />
          </button>
        ))}
        <button
          type="button"
          title="Link"
          onMouseDown={(e) => e.preventDefault()}
          onClick={insertLink}
          className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <LinkIcon className="size-3.5" />
        </button>
      </div>

      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={(e) => onChange(e.currentTarget.innerHTML)}
        data-placeholder="Type your note here..."
        dangerouslySetInnerHTML={{ __html: value }}
        className={cn(
          "min-h-28 w-full px-3 py-2.5 text-sm text-foreground outline-none",
          "empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)]"
        )}
      />
    </div>
  )
}
