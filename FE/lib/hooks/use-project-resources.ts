"use client"
import { useCallback, useEffect, useState } from "react"
import { getClientBrief, getClientLinks, getClientPages, getFolderResources } from "@/lib/api"
import type { ClientBriefResponse, ClientLinkResponse, ClientPageResponse, FolderResources } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import type { SetStateAction } from "react"
interface State { key: string; brief: ClientBriefResponse | null; links: ClientLinkResponse[]; pages: ClientPageResponse[]; folder: FolderResources | null; loading: boolean; error: string | null }
const empty = (key: string): State => ({ key, brief: null, links: [], pages: [], folder: null, loading: true, error: null })
export function useProjectResources(workspaceId: string | null, clientId: number, folderId: string | null, accessKey: string) {
  const [nonce, setNonce] = useState(0)
  const key = `${workspaceId}:${clientId}:${folderId ?? "project"}:${accessKey}:${nonce}`
  const [state, setState] = useState(() => empty(key))
  const current = state.key === key ? state : empty(key)
  useEffect(() => {
    if (!workspaceId) return
    let active = true
    const commit = (next: State) => { if (active) setState(next) }
    async function load() {
      try {
        const folder = folderId ? (await getFolderResources(workspaceId!, folderId)).data : null
        if (folder?.mode === "INDEPENDENT") {
          commit({ key, brief: folder.brief, links: folder.links, pages: folder.pages, folder, loading: false, error: null })
          return
        }
        const [brief, links, pages] = await Promise.allSettled([
          !folder || folder.briefVisible ? getClientBrief(workspaceId!, clientId) : Promise.resolve({ data: null }),
          !folder || folder.linksVisible ? getClientLinks(workspaceId!, clientId) : Promise.resolve({ data: [] }),
          !folder || folder.pagesVisible ? getClientPages(workspaceId!, clientId) : Promise.resolve({ data: [] }),
        ])
        commit({ key, brief: brief.status === "fulfilled" ? brief.value.data : null,
          links: links.status === "fulfilled" ? links.value.data : [], pages: pages.status === "fulfilled" ? pages.value.data : [],
          folder, loading: false, error: null })
      } catch (e) { commit({ ...empty(key), loading: false, error: apiErrorMessage(e, "Couldn't load this folder's content.") }) }
    }
    void load()
    return () => { active = false }
  }, [workspaceId, clientId, folderId, key, nonce])
  // An old editor may finish an autosave after navigation. It can only update the scope it was opened in.
  const setBrief = useCallback((brief: ClientBriefResponse) => setState(s => s.key === key ? { ...s, brief } : s), [key])
  const setLinks = useCallback((links: ClientLinkResponse[]) => setState(s => s.key === key ? { ...s, links } : s), [key])
  const setPages = useCallback((action: SetStateAction<ClientPageResponse[]>) => setState(s => s.key === key ? { ...s, pages: typeof action === "function" ? action(s.pages) : action } : s), [key])
  return { ...current, setBrief, setLinks, setPages, reload: useCallback(() => setNonce(n => n + 1), []) }
}
