export interface MockClient {
  id: string
  name: string
}

export const mockClients: MockClient[] = [
  { id: "c1", name: "Acme Corp" },
  { id: "c2", name: "Bright Studio" },
  { id: "c3", name: "Nova Media" },
  { id: "c4", name: "Lumen Agency" },
]

export const TASK_TYPES = ["Short form", "Long form", "Reel", "Carousel", "Story"] as const
export type TaskType = (typeof TASK_TYPES)[number]

export interface MockAssignee {
  id: string
  name: string
}

export const mockAssignees: MockAssignee[] = [
  { id: "a1", name: "Bao Phuc" },
  { id: "a2", name: "Julia Tran" },
  { id: "a3", name: "Minh Anh" },
  { id: "a4", name: "Kevin Ng" },
  { id: "a5", name: "Fordes01" },
]

/** VND per USD, shown to the user as the conversion reference in step 3. */
export const USD_TO_VND_RATE = 26078
