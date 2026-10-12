"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"

import { ApiError, createSampleProject, deleteClient } from "@/lib/api"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { toast } from "@/components/ui/toast"

/**
 * VX-E03 — the ready-made example project: open it (making it first if the agency has none), or move it to Trash.
 * Optional everywhere — a real brand never needs it.
 */
export function useSampleProject(workspaceId: string | null) {
  const router = useRouter()
  const { roots, reload } = useClientTree()
  const [busy, setBusy] = useState(false)
  const sampleBrand = roots.find((r) => r.raw.sample) ?? null

  async function open() {
    if (!workspaceId || busy) return
    const existing = sampleBrand?.children[0] ?? sampleBrand
    if (existing) {
      router.push(`/dashboard/projects/${existing.id}`)
      return
    }
    setBusy(true)
    try {
      const { data } = await createSampleProject(workspaceId)
      reload()
      router.push(`/dashboard/projects/${data.projectId ?? data.brandId}`)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't create the sample project",
        description: err instanceof ApiError ? err.message : undefined,
      })
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!workspaceId || !sampleBrand || busy) return
    setBusy(true)
    try {
      await deleteClient(workspaceId, sampleBrand.id)
      reload()
      toast.add({ type: "success", title: "Sample moved to Trash", description: "You can restore it from Trash." })
      router.push("/dashboard/tasks")
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't remove the sample",
        description: err instanceof ApiError ? err.message : undefined,
      })
    } finally {
      setBusy(false)
    }
  }

  return { sampleBrand, open, remove, busy }
}
