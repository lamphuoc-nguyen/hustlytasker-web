"use client"

import { useState } from "react"

/**
 * Video review R1 (V08) — follow a view the ADDRESS names (`?view=`: the tree's folder links say `view=folders`,
 * Back/Forward replays `view=kanban`). `follow` is called, during render, only when the requested view CHANGES — never
 * because the page switched its own view: a switch shows at once and its `router.replace` lands later as the same view.
 * The last requested view seen is private to this hook, so a switch cannot desync it (which used to flip the page back to
 * the old view until the server answered).
 */
export function useAddressView<V extends string>(requested: V | undefined, follow: (view: V) => void): void {
  const [seen, setSeen] = useState(requested)
  if (requested !== seen) {
    setSeen(requested)
    if (requested) follow(requested)
  }
}
