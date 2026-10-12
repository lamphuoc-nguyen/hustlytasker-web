/** Velox getting-started checklist (VX-E02) — worked out from the agency's real work. Team only. */

import { apiFetch } from "./client";
import type { ApiResponse, OnboardingProgress } from "./types";

export async function getOnboarding(profileId: string): Promise<ApiResponse<OnboardingProgress>> {
  return apiFetch<OnboardingProgress>(`/api/v1/profiles/${encodeURIComponent(profileId)}/onboarding`);
}
