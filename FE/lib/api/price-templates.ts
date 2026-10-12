/**
 * priceTemplateService — typed wrappers around /api/v1/workspaces/{id}/price-templates: named USD/VND pairs that fill
 * the create-task price fields in one click. Reading needs workspace MEMBER (editors don't get `priceUSD`); creating
 * and deleting need ADMIN and the Velox plan, at most 15 per workspace.
 */

import { apiFetch } from "./client";
import type { ApiResponse, CreatePriceTemplateRequest, PriceTemplateResponse } from "./types";

function priceTemplatesPath(workspaceId: string): string {
  return `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/price-templates`;
}

export async function getPriceTemplates(workspaceId: string): Promise<ApiResponse<PriceTemplateResponse[]>> {
  return apiFetch<PriceTemplateResponse[]>(priceTemplatesPath(workspaceId));
}

export async function createPriceTemplate(
  workspaceId: string,
  payload: CreatePriceTemplateRequest,
): Promise<ApiResponse<PriceTemplateResponse>> {
  return apiFetch<PriceTemplateResponse>(priceTemplatesPath(workspaceId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function deletePriceTemplate(workspaceId: string, templateId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${priceTemplatesPath(workspaceId)}/${encodeURIComponent(templateId)}`, { method: "DELETE" });
}
