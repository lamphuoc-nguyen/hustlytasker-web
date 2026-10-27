import { describe, expect, it } from "vitest"

import { sanitizeDocumentHtml, sanitizeNotesHtml } from "./sanitize-html"

describe.each([
  ["notes", sanitizeNotesHtml],
  ["document", sanitizeDocumentHtml],
])("%s sanitizer", (_name, sanitize) => {
  it("keeps a block's alignment and nothing else from its style", () => {
    expect(sanitize('<div style="text-align: center;">Centered</div>')).toBe('<div style="text-align: center;">Centered</div>')
    expect(sanitize('<p style="color: red; TEXT-ALIGN:Right ; font-size: 40px">Right</p>')).toBe('<p style="text-align: right;">Right</p>')
    expect(sanitize('<h2 style="text-align: justify">J</h2>')).toBe('<h2 style="text-align: justify;">J</h2>')
  })

  it("drops every other style, a bad alignment value, and any style on an inline element", () => {
    expect(sanitize('<div style="color: red">x</div>')).toBe("<div>x</div>")
    expect(sanitize('<div style="text-align: start">x</div>')).toBe("<div>x</div>")
    expect(sanitize('<div style="text-align: center; background: url(javascript:alert(1))">x</div>')).toBe(
      '<div style="text-align: center;">x</div>',
    )
    expect(sanitize('<div style="background: url(x); text-align: expression(alert(1))">x</div>')).toBe("<div>x</div>")
    expect(sanitize('<span style="text-align: center; font-weight: 700">x</span>')).toBe("<span>x</span>")
    expect(sanitize('<b style="text-align: center">x</b>')).toBe("<b>x</b>")
  })

  it("turns a legacy align attribute into the same style", () => {
    expect(sanitize('<div align="center">x</div>')).toBe('<div style="text-align: center;">x</div>')
    expect(sanitize('<div align="middle">x</div>')).toBe("<div>x</div>")
  })

  it("opens links in a new tab without the opener, whatever the input said", () => {
    expect(sanitize('<a href="https://a.example/" target="_self" rel="opener">a</a>')).toBe(
      '<a href="https://a.example/" target="_blank" rel="noopener noreferrer">a</a>',
    )
    expect(sanitize('<a name="x" target="_top">a</a>')).toBe("<a>a</a>")
  })

  it("is stable when run again on its own output (stored HTML round-trips unchanged)", () => {
    const once = sanitize('<div style="text-align:right">Hi <a href="https://a.example/">a</a></div>')
    expect(sanitize(once)).toBe(once)
  })

  it("still blocks scripts, handlers and javascript: links", () => {
    // The href goes, so the link gets no target either.
    expect(sanitize('<a href="javascript:alert(1)" onclick="x()">a</a><script>alert(1)</script><img src=x onerror=alert(1)>')).toBe(
      "<a>a</a>",
    )
  })
})

it("the document allowlist keeps checklist marks", () => {
  expect(sanitizeDocumentHtml('<ul data-checklist="true"><li data-checked="true">Done</li></ul>')).toBe(
    '<ul data-checklist="true"><li data-checked="true">Done</li></ul>',
  )
})
