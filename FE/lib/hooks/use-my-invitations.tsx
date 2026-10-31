"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"

import { ApiError, acceptInvitation, declineInvitation, getMyPendingInvitations } from "@/lib/api"
import type { AcceptInvitationResponse, WorkspaceInvitationResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { toast } from "@/components/ui/toast"
import { useCurrentUser } from "@/lib/hooks/use-current-user"

interface MyInvitationsState {
  invitations: WorkspaceInvitationResponse[]
  loading: boolean
  error: string | null
}

interface MyInvitationsContextValue extends MyInvitationsState {
  respondingId: string | null
  reload: () => void
  accept: (invitationId: string) => Promise<AcceptInvitationResponse | null>
  decline: (invitationId: string) => Promise<boolean>
}

const MyInvitationsContext = createContext<MyInvitationsContextValue | null>(null)

/**
 * The current user's own pending invitations, to a folder or to an agency — the invitee side of
 * `lib/api/invitations.ts` (accept/decline), as opposed to `use-active-workspace`
 * which only deals with Workspaces the user already belongs to.
 *
 * Shared via context (mounted once in `DashboardShell`, alongside
 * `ActiveWorkspaceProvider`) so the sidebar's pending-count badge and the
 * "My Invitations" page stay in sync after an accept/decline.
 */
export function MyInvitationsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useCurrentUser()
  const [state, setState] = useState<MyInvitationsState>({
    invitations: [],
    loading: true,
    error: null,
  })
  const [respondingId, setRespondingId] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    let cancelled = false

    async function load() {
      if (!user) {
        setState({ invitations: [], loading: false, error: null })
        return
      }
      setState((prev) => ({ ...prev, loading: true, error: null }))
      try {
        const { data } = await getMyPendingInvitations()
        if (cancelled) return
        setState({ invitations: data, loading: false, error: null })
      } catch (err) {
        if (cancelled) return
        setState({
          invitations: [],
          loading: false,
          error: err instanceof ApiError ? err.message : "Failed to load your invitations.",
        })
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [user, reloadToken])

  const reload = useCallback(() => setReloadToken((t) => t + 1), [])

  const accept = useCallback(
    async (invitationId: string): Promise<AcceptInvitationResponse | null> => {
      setRespondingId(invitationId)
      try {
        const { data } = await acceptInvitation(invitationId)
        setState((prev) => ({
          ...prev,
          invitations: prev.invitations.filter((i) => i.id !== invitationId),
        }))
        return data
      } catch (err) {
        toast.add({
          type: "error",
          title: "Couldn't accept invitation",
          description: apiErrorMessage(err, "Please try again."),
        })
        return null
      } finally {
        setRespondingId(null)
      }
    },
    []
  )

  const decline = useCallback(async (invitationId: string): Promise<boolean> => {
    setRespondingId(invitationId)
    try {
      await declineInvitation(invitationId)
      setState((prev) => ({
        ...prev,
        invitations: prev.invitations.filter((i) => i.id !== invitationId),
      }))
      return true
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't decline invitation",
        description: apiErrorMessage(err, "Please try again."),
      })
      return false
    } finally {
      setRespondingId(null)
    }
  }, [])

  const value = useMemo(
    () => ({ ...state, respondingId, reload, accept, decline }),
    [state, respondingId, reload, accept, decline]
  )

  return <MyInvitationsContext.Provider value={value}>{children}</MyInvitationsContext.Provider>
}

export function useMyInvitations() {
  const ctx = useContext(MyInvitationsContext)
  if (!ctx) {
    throw new Error("useMyInvitations must be used within MyInvitationsProvider")
  }
  return ctx
}
