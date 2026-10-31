import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import OnScreen from "./on-screen"

class FakeObserver {
  static made = 0
  static options: IntersectionObserverInit | undefined
  static run: IntersectionObserverCallback = () => {}
  static watched = new Set<Element>()
  constructor(run: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    FakeObserver.made++
    FakeObserver.run = run
    FakeObserver.options = options
  }
  observe(element: Element) { FakeObserver.watched.add(element) }
  unobserve(element: Element) { FakeObserver.watched.delete(element) }
  disconnect() {}
}

function report(element: Element, isIntersecting: boolean, height = 0) {
  act(() => FakeObserver.run([{ target: element, isIntersecting, boundingClientRect: { height } } as never], {} as IntersectionObserver))
}

const box = (id: string) => screen.getByTestId(id).firstElementChild as HTMLElement

it("draws its children at once where IntersectionObserver does not exist", () => {
  render(<OnScreen estimate={52}><p>Row</p></OnScreen>)
  expect(screen.getByText("Row")).toBeInTheDocument()
})

describe("with IntersectionObserver", () => {
  beforeEach(() => {
    FakeObserver.watched.clear()
    vi.stubGlobal("IntersectionObserver", FakeObserver)
  })
  afterEach(() => vi.unstubAllGlobals())

  it("holds the estimated height until the row comes near", () => {
    render(<div data-testid="row"><OnScreen estimate={52}><p>Row</p></OnScreen></div>)
    expect(screen.queryByText("Row")).not.toBeInTheDocument()
    expect(box("row")).toHaveStyle({ height: "52px" })
    report(box("row"), true)
    expect(screen.getByText("Row")).toBeInTheDocument()
    expect(box("row").style.height).toBe("")
  })

  it("removes a row that goes away and keeps its measured height", () => {
    render(<div data-testid="row"><OnScreen estimate={52}><p>Row</p></OnScreen></div>)
    report(box("row"), true)
    report(box("row"), false, 88)
    expect(screen.queryByText("Row")).not.toBeInTheDocument()
    expect(box("row")).toHaveStyle({ height: "88px" })
  })

  it("keeps the estimate when a hidden list measures nothing", () => {
    render(<div data-testid="row"><OnScreen estimate={52}><p>Row</p></OnScreen></div>)
    report(box("row"), false, 0)
    expect(box("row")).toHaveStyle({ height: "52px" })
  })

  it("keeps a row mounted while it holds the focus, and removes it once the focus leaves", () => {
    render(<div data-testid="row"><OnScreen estimate={52}><input aria-label="Rename" /></OnScreen></div>)
    report(box("row"), true)
    const input = screen.getByRole("textbox", { name: "Rename" })
    fireEvent.focus(input)
    report(box("row"), false, 60)
    expect(input).toBeInTheDocument()
    fireEvent.blur(input)
    expect(input).not.toBeInTheDocument()
  })

  it("keeps a row whose focus only moves within it, and one that came back before the focus left", () => {
    render(<div data-testid="row"><OnScreen estimate={52}><input aria-label="First" /><input aria-label="Second" /></OnScreen></div>)
    report(box("row"), true)
    const first = screen.getByRole("textbox", { name: "First" })
    const second = screen.getByRole("textbox", { name: "Second" })
    fireEvent.focus(first)
    report(box("row"), false, 60)
    fireEvent.blur(first, { relatedTarget: second })
    fireEvent.focus(second)
    expect(second).toBeInTheDocument()
    report(box("row"), true)
    fireEvent.blur(second)
    expect(second).toBeInTheDocument()
  })

  it("shares one observer between rows, asks for a wide margin, and stops watching a removed row", () => {
    const { unmount } = render(<>
      <OnScreen estimate={52}><p>One</p></OnScreen>
      <OnScreen estimate={52}><p>Two</p></OnScreen>
    </>)
    expect(FakeObserver.watched.size).toBe(2)
    expect(FakeObserver.made).toBe(1)
    expect(FakeObserver.options?.rootMargin).toBe("1000px")
    unmount()
    expect(FakeObserver.watched.size).toBe(0)
  })
})
