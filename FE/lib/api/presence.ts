/**
 * presenceService — "who's online" (P4). The user comes from the session, not
 * the body. The backend accepts only ONLINE or AWAY, and drops anyone who
 * hasn't sent a heartbeat for 5 minutes from the live list.
 */

import { apiFetch } from "./client";
import type { ApiResponse, PresenceStatus } from "./types";

/** Reports the caller's status. The dashboard sends one every 30 seconds; 30 per minute is the cap. */
export async function sendPresenceHeartbeat(status: PresenceStatus): Promise<ApiResponse<null>> {
  return apiFetch<null>("/api/v1/presence/heartbeat", {
    method: "POST",
    body: JSON.stringify({ status }),
  });
}
