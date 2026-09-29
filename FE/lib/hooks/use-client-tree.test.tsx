import { describe, expect, it, vi } from "vitest"
import { act, renderHook, waitFor } from "@testing-library/react"

import type { ClientResponse } from "@/lib/api"
import { ClientTreeProvider, useClientTree } from "@/lib/hooks/use-client-tree"

const getClients = vi.fn()

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getClients: (...args: unknown[]) => getClients(...args),
  getProjectFolders: vi.fn(async () => ({ data: [] })),
  getBrandFolders: vi.fn(async () => ({ data: [] })),
}))

const brand = (id: number, name: string) => ({ id, name, parentId: null, subsidiaries: [] }) as unknown as ClientResponse

function renderTree() {
  return renderHook(() => useClientTree(), {
    wrapper: ({ children }) => (
      <ClientTreeProvider workspaceId="ws-1" enabled>
        {children}
      </ClientTreeProvider>
    ),
  })
}

describe("ClientTreeProvider", () => {
  /**
   * A reload used to blank the list until the new one landed. The project page looks its brand up in it, so it fell
   * back to "Loading project..." — unmounting the create-task dialog, which reloads as it opens, so it came back open,
   * reloaded again, and the screen flickered between the two forever.
   */
  it("keeps the list it has on screen while a reload is in flight", async () => {
    getClients.mockResolvedValueOnce({ data: [brand(1, "Northstar")] })
    const { result } = renderTree()
    await waitFor(() => expect(result.current.byId.get(1)?.name).toBe("Northstar"))

    let answer: (value: { data: ClientResponse[] }) => void = () => {}
    getClients.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    act(() => result.current.reload())

    expect(result.current.loading).toBe(false)
    expect(result.current.byId.get(1)?.name).toBe("Northstar")

    await act(async () => answer({ data: [brand(1, "Northstar"), brand(2, "Acme")] }))
    expect(result.current.byId.get(2)?.name).toBe("Acme")
  })
})
