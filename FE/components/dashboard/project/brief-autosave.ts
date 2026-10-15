import { ApiError } from "@/lib/api/client"
import type { ClientBriefResponse } from "@/lib/api/types"

export type BriefSaveState = {
  draft: string
  status: "saved" | "pending" | "saving" | "error" | "conflict"
  error: string | null
  conflict: ClientBriefResponse | null
}

/** One writer per open brief. A save in flight finishes before the latest draft is sent with its new revision. */
export class BriefAutosave {
  private state: BriefSaveState
  private server: ClientBriefResponse
  private listeners = new Set<() => void>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private running: Promise<void> | null = null
  private allowed = true
  private disposed = false

  constructor(
    initial: ClientBriefResponse,
    private readonly save: (draft: string | null, revision: number, keepalive: boolean) => Promise<ClientBriefResponse>,
    private readonly onSaved: (brief: ClientBriefResponse) => void,
    private readonly storageKey: string,
  ) {
    this.server = initial
    this.state = { draft: initial.brief ?? "", status: "saved", error: null, conflict: null }
  }

  snapshot = () => this.state
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  private update(patch: Partial<BriefSaveState>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((fn) => fn())
  }
  private persist() {
    try {
      if (this.state.status === "saved") sessionStorage.removeItem(this.storageKey)
      else sessionStorage.setItem(this.storageKey, JSON.stringify({ draft: this.state.draft, revision: this.server.revision }))
    } catch { /* A blocked/full store must not discard the in-memory draft. */ }
  }
  restore() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(this.storageKey) ?? "null")
      if (!saved || typeof saved.draft !== "string" || saved.draft === (this.server.brief ?? "")) return
      this.update({ draft: saved.draft, status: saved.revision === this.server.revision ? "pending" : "conflict",
        conflict: saved.revision === this.server.revision ? null : this.server })
    } catch { /* Invalid or unavailable local draft. */ }
  }
  receive(brief: ClientBriefResponse) {
    if (this.running || brief.revision <= this.server.revision) return
    if (this.state.status === "saved") {
      this.server = brief
      this.update({ draft: brief.brief ?? "" })
    } else this.update({ status: "conflict", conflict: brief })
  }
  setAllowed(allowed: boolean) { this.allowed = allowed; if (!allowed) clearTimeout(this.timer) }
  edit(draft: string) {
    if (!this.allowed) return
    clearTimeout(this.timer)
    this.update({ draft, status: this.state.conflict ? "conflict" : "pending", error: null })
    this.persist()
    if (!this.state.conflict) this.timer = setTimeout(() => { void this.flush() }, 1200)
  }
  flush = (keepalive = false): Promise<void> => {
    clearTimeout(this.timer)
    this.persist()
    if (this.running) return this.running
    if (!this.allowed || this.state.conflict || this.state.status === "saved") return Promise.resolve()
    this.running = this.drain(keepalive).finally(() => { this.running = null })
    return this.running
  }
  private async drain(keepalive: boolean) {
    while (this.allowed && !this.state.conflict) {
      const draft = this.state.draft
      if (draft === (this.server.brief ?? "")) { this.update({ status: "saved", error: null }); this.persist(); return }
      this.update({ status: "saving", error: null })
      try {
        const response = await this.save(draft || null, this.server.revision, keepalive)
        this.server = response
        if (!this.disposed) this.onSaved(response)
        if (this.state.draft === draft) {
          this.update({ draft: response.brief ?? "", status: "saved" })
          this.persist()
          return
        }
        // A newer edit arrived during the request: save that draft next, never the stale one.
      } catch (err) {
        const current = err instanceof ApiError && err.code === 1616 ? err.data as ClientBriefResponse | undefined : null
        if (current && typeof current.revision === "number") {
          this.update({ status: "conflict", conflict: current, error: "The brief changed elsewhere. Choose which version to keep." })
        } else {
          this.update({ status: "error", error: "Couldn't save. Your draft is kept here; try again." })
        }
        this.persist()
        return
      }
    }
  }
  resolveConflict(keepMine: boolean) {
    if (!this.state.conflict) return
    this.server = this.state.conflict
    this.update({ conflict: null, error: null, status: keepMine ? "pending" : "saved",
      ...(!keepMine ? { draft: this.server.brief ?? "" } : {}) })
    this.onSaved(this.server)
    this.persist()
    if (keepMine) void this.flush()
  }
  resume() { this.disposed = false }
  dispose() { this.disposed = true; clearTimeout(this.timer); this.persist(); this.listeners.clear() }
}

/** Explicit logout clears this account's unsent briefs; expiry leaves them for signing back in. */
export function clearBriefDrafts(userId?: string) {
  try {
    const prefix = userId ? `ht:brief:${userId}:` : "ht:brief:"
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i)
      if (key?.startsWith(prefix)) sessionStorage.removeItem(key)
    }
  } catch { /* Storage may be disabled. */ }
}
