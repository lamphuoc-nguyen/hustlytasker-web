export type ClientStatus = "active" | "paused"

export const AVATAR_COLORS = [
  "violet",
  "blue",
  "emerald",
  "amber",
  "rose",
  "cyan",
] as const

export type AvatarColor = (typeof AVATAR_COLORS)[number]

export interface SubBrand {
  id: string
  name: string
  revenue: number
  taskTotal: number
}

export interface Client {
  id: string
  name: string
  avatarColor: AvatarColor
  revenue: number
  taskTotal: number
  blockerPct: number
  status: ClientStatus
  subBrands: SubBrand[]
}

export const initialClients: Client[] = [
  {
    id: "c1",
    name: "Dawn Foods",
    avatarColor: "violet",
    revenue: 48500000,
    taskTotal: 32,
    blockerPct: 6,
    status: "active",
    subBrands: [
      { id: "c1-1", name: "Dawn Foods — Snacks", revenue: 21000000, taskTotal: 14 },
      { id: "c1-2", name: "Dawn Foods — Beverages", revenue: 27500000, taskTotal: 18 },
    ],
  },
  {
    id: "c2",
    name: "Lumen Cosmetics",
    avatarColor: "rose",
    revenue: 15200000,
    taskTotal: 19,
    blockerPct: 32,
    status: "active",
    subBrands: [{ id: "c2-1", name: "Lumen — Skincare", revenue: 15200000, taskTotal: 19 }],
  },
  {
    id: "c3",
    name: "Vietstar Logistics",
    avatarColor: "blue",
    revenue: 9800000,
    taskTotal: 8,
    blockerPct: 0,
    status: "active",
    subBrands: [],
  },
  {
    id: "c4",
    name: "b",
    avatarColor: "amber",
    revenue: 0,
    taskTotal: 0,
    blockerPct: 0,
    status: "paused",
    subBrands: [],
  },
]
