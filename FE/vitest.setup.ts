import "@testing-library/jest-dom/vitest"
import { afterEach } from "vitest"
import { cleanup } from "@testing-library/react"

// Testing Library only auto-cleans when vitest runs with `globals: true`. This suite imports
// describe/it/expect explicitly instead, so unmount between tests here — otherwise a second
// render leaves the first one's DOM behind and every query finds two of everything.
afterEach(cleanup)

// jsdom here hands back a bare `{}` for localStorage — no getItem, no setItem, no clear. Code under
// test survives that (every reader in lib/hooks/use-stored-preference.ts is wrapped in try/catch and
// falls back to memory), but then a test can neither seed a stored value nor assert one was written.
// So give the test environment a real Storage, and let the persistence paths actually run.
if (typeof localStorage?.getItem !== "function") {
  const store = new Map<string, string>()
  const storage: Storage = {
    get length() {
      return store.size
    },
    key: (index) => [...store.keys()][index] ?? null,
    getItem: (key) => store.get(String(key)) ?? null,
    setItem: (key, value) => void store.set(String(key), String(value)),
    removeItem: (key) => void store.delete(String(key)),
    clear: () => store.clear(),
  }
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true })
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true })
}
