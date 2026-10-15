"use client"

import type { ReactNode } from "react"
import { canSeeView, type AccessView } from "@/lib/access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"

export default function ScopedViewGate({ view, children }: { view: AccessView; children: ReactNode }) {
  const { access, accessLoading } = useActiveWorkspace()
  if (accessLoading) return <p role="status" className="p-5 text-sm text-muted-foreground">Checking access…</p>
  if (!canSeeView(access, view)) return <p role="alert" className="p-5 text-sm text-muted-foreground">This view is not available with your current access.</p>
  return children
}
