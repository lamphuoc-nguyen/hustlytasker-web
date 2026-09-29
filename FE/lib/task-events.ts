/** Fired after a client request is accepted or declined, so the sidebar's pending-request badge refreshes right away. */
export const CLIENT_REQUESTS_CHANGED_EVENT = "hustlytasker:client-requests-changed"

export function notifyClientRequestsChanged(): void {
  if (typeof window === "undefined") return
  window.dispatchEvent(new Event(CLIENT_REQUESTS_CHANGED_EVENT))
}
