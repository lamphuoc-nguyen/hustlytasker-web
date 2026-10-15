"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { getMarketplaceTasks, getTasks, type GetTasksParams, type MyAccessResponse, type TaskListItemResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"

const EMPTY: TaskListItemResponse[] = []

/** A response belongs to its location AND permission snapshot. Never render rows from an older scope. */
export function useScopedTaskList(
  workspaceId: string | null,
  access: MyAccessResponse | null,
  params: GetTasksParams,
  { marketplace = false, enabled = true } = {},
) {
  const query = JSON.stringify(params)
  const key = workspaceId && access && enabled ? JSON.stringify([workspaceId, access, query, marketplace]) : null
  const activeKey = useRef<string | null>(null)
  const sequence = useRef(0)
  const [result, setResult] = useState<{
    key: string; tasks: TaskListItemResponse[]; loading: boolean; error: string | null
  } | null>(null)

  const reload = useCallback(async () => {
    // A mutation started in the previous workspace can finish after navigation and call its old callback.
    if (!workspaceId || !key || activeKey.current !== key) return
    const request = ++sequence.current
    try {
      const fetchList = marketplace ? getMarketplaceTasks : getTasks
      const response = await fetchList(workspaceId, JSON.parse(query) as GetTasksParams)
      if (sequence.current === request && activeKey.current === key) {
        setResult({ key, tasks: response.data.content, loading: false, error: null })
      }
    } catch (error) {
      if (sequence.current === request && activeKey.current === key) {
        setResult({ key, tasks: EMPTY, loading: false, error: apiErrorMessage(error, "Failed to load tasks.") })
      }
    }
  }, [workspaceId, key, query, marketplace])

  useEffect(() => {
    activeKey.current = key
    async function run() {
      await reload()
    }
    void run()
    return () => {
      activeKey.current = null
    }
  }, [key, reload])

  const removeTask = useCallback((id: string) => {
    setResult(previous => previous?.key === key ? { ...previous, tasks: previous.tasks.filter(task => task.id !== id) } : previous)
  }, [key])
  const current = key && result?.key === key ? result : null
  return { tasks: current?.tasks ?? EMPTY, loading: Boolean(key) && (current?.loading ?? true), error: current?.error ?? null, reload, removeTask }
}
