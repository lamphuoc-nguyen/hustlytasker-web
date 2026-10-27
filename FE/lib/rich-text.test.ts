import { afterEach, describe, expect, it, vi } from "vitest"

import { sanitizeNotesHtml } from "./sanitize-html"
import { copyRichText, htmlToPlainText, isBlankHtml, normalizePastedHtml, plainTextToHtml } from "./rich-text"

describe("htmlToPlainText", () => {
  it("breaks lines at blocks and <br>, not mid-text", () => {
    expect(htmlToPlainText("<p>One</p><p>Two</p>")).toBe("One\nTwo")
    expect(htmlToPlainText("<div>One<br></div><div><br></div><div>Three</div>")).toBe("One\n\nThree")
    expect(htmlToPlainText("Line<br>break <b>bold</b>")).toBe("Line\nbreak bold")
    expect(htmlToPlainText("<h2>Title</h2>Body")).toBe("Title\nBody")
  })

  it("decodes entities instead of printing them", () => {
    expect(htmlToPlainText("<p>Tom &amp; Jerry&nbsp;&lt;3 &quot;hi&quot;</p>")).toBe('Tom & Jerry <3 "hi"')
  })

  it("marks list items, numbered lists and checklist ticks", () => {
    expect(htmlToPlainText("<ul><li>A</li><li>B</li></ul><ol><li>One</li><li>Two</li></ol>")).toBe("• A\n• B\n1. One\n2. Two")
    expect(htmlToPlainText('<ul data-checklist="true"><li data-checked="true">Done</li><li>Todo</li></ul>')).toBe("[x] Done\n[ ] Todo")
  })

  it("is one line for a cell, with a space at each boundary", () => {
    expect(htmlToPlainText("<div>Hook</div><div>Brand&nbsp;font</div><ul><li>A</li></ul>", { singleLine: true })).toBe("Hook Brand font A")
  })

  it("spells a link out as text (url) when asked", () => {
    const html = '<p>See <a href="https://a.example/x">the ref</a> and <a href="https://b.example/">https://b.example/</a></p>'
    expect(htmlToPlainText(html, { linkUrls: true })).toBe("See the ref (https://a.example/x) and https://b.example/")
    expect(htmlToPlainText(html)).toBe("See the ref and https://b.example/")
  })

  it("never reads script or style content as text", () => {
    expect(htmlToPlainText("<style>p{}</style><script>alert(1)</script><p>ok</p>")).toBe("ok")
  })

  it("treats an emptied editor as blank", () => {
    expect(isBlankHtml("<div><br></div>&nbsp;")).toBe(true)
    expect(isBlankHtml("<p>x</p>")).toBe(false)
    expect(isBlankHtml(null)).toBe(true)
  })
})

describe("normalizePastedHtml (Google Docs)", () => {
  const docs = (body: string) => `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1a2b3c">${body}</b>`

  it("unwraps Docs' normal-weight wrapper so the whole paste isn't bold", () => {
    const out = sanitizeNotesHtml(normalizePastedHtml(docs('<p dir="ltr"><span style="font-weight:400">Plain</span></p>')))
    expect(out).toBe("<p><span>Plain</span></p>")
  })

  it("keeps bold, italic, underline and strike that Docs writes as span styles", () => {
    const out = sanitizeNotesHtml(
      normalizePastedHtml(
        docs(
          '<p dir="ltr" style="line-height:1.38;text-align: center;margin-top:0pt">' +
            '<span style="font-weight:700;font-style:normal">Bold</span> ' +
            '<span style="font-style:italic">Ital</span> ' +
            '<span style="text-decoration:underline;-webkit-text-decoration-skip:none">Under</span> ' +
            '<span style="text-decoration:line-through">Gone</span> ' +
            '<span style="font-weight:700;font-style:italic">Both</span></p>',
        ),
      ),
    )
    expect(out).toBe(
      '<p style="text-align: center;"><span><b>Bold</b></span> <span><i>Ital</i></span> <span><u>Under</u></span> ' +
        "<span><s>Gone</s></span> <span><b><i>Both</i></b></span></p>",
    )
  })

  it("keeps real bold outside the wrapper and turns other headings into the heading the editor has", () => {
    expect(sanitizeNotesHtml(normalizePastedHtml("<h1>Big</h1><h3>Small</h3><b>Real</b>"))).toBe("<h2>Big</h2><h2>Small</h2><b>Real</b>")
    expect(sanitizeNotesHtml(normalizePastedHtml('<strong style="font-weight: normal">Not bold</strong>'))).toBe("Not bold")
  })
})

describe("plainTextToHtml", () => {
  it("escapes markup and keeps line breaks", () => {
    expect(plainTextToHtml("a < b & c\r\nnext")).toBe("a &lt; b &amp; c<br>next")
    expect(sanitizeNotesHtml(plainTextToHtml("<script>x</script>"))).toBe("&lt;script&gt;x&lt;/script&gt;")
  })
})

describe("copyRichText", () => {
  const original = Object.getOwnPropertyDescriptor(navigator, "clipboard")
  afterEach(() => {
    vi.unstubAllGlobals()
    if (original) Object.defineProperty(navigator, "clipboard", original)
    else delete (navigator as { clipboard?: unknown }).clipboard
  })

  it("writes HTML and plain text together where ClipboardItem exists", async () => {
    const write = vi.fn(async () => {})
    const writeText = vi.fn(async () => {})
    class FakeClipboardItem {
      constructor(public items: Record<string, Blob>) {}
    }
    vi.stubGlobal("ClipboardItem", FakeClipboardItem)
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { write, writeText } })

    await copyRichText('<div><b>Hi</b></div><div><a href="https://x.example/">link</a></div>')
    const [item] = (write.mock.calls[0] as unknown as [FakeClipboardItem[]])[0]
    expect(item.items["text/html"].type).toBe("text/html")
    expect(await item.items["text/html"].text()).toBe('<div><b>Hi</b></div><div><a href="https://x.example/">link</a></div>')
    expect(await item.items["text/plain"].text()).toBe("Hi\nlink (https://x.example/)")
    expect(writeText).not.toHaveBeenCalled()
  })

  it("falls back to plain text without ClipboardItem", async () => {
    const writeText = vi.fn(async () => {})
    vi.stubGlobal("ClipboardItem", undefined)
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } })

    await copyRichText("<p>One</p><p>Two</p>")
    expect(writeText).toHaveBeenCalledWith("One\nTwo")
  })
})
