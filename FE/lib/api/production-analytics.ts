/** Velox production analytics — workspace managers (ADMIN+). */

import { apiFetch } from "./client";
import type { ApiResponse, ProductionAnalytics, ProductionAnalyticsParams } from "./types";

export async function getProductionAnalytics(
  workspaceId: string,
  params: ProductionAnalyticsParams,
): Promise<ApiResponse<ProductionAnalytics>> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") query.set(key, String(value));
  }
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return apiFetch<ProductionAnalytics>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/production-analytics${suffix}`,
  );
}
