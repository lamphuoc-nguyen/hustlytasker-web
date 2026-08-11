import type { ApiResponse } from "./types";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";

/**
 * ApiError is thrown for non-2xx responses.
 * It carries the HTTP status code and the backend's message string.
 */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Core fetch wrapper.
 *
 * - Automatically sets `Content-Type: application/json`.
 * - Includes cookies for web auth (credentials: "include").
 * - Parses the standard `ApiResponse<T>` envelope and returns `data`.
 * - Throws `ApiError` on non-2xx HTTP status or when `code !== 200`.
 */
export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<ApiResponse<T>> {
  const url = `${BASE_URL}${path}`;

  const response = await fetch(url, {
    ...init,
    credentials: "include", // send/receive HttpOnly auth cookies
    headers: {
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });

  // Try to parse the JSON body even on error responses so we can surface the
  // backend's human-readable message to the caller.
  let body: ApiResponse<T> | undefined;
  try {
    body = (await response.json()) as ApiResponse<T>;
  } catch {
    // Not JSON — fall through and use HTTP status text.
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      body?.message ?? response.statusText,
      body?.code,
    );
  }

  if (!body) {
    throw new ApiError(response.status, "Empty response from server");
  }

  return body;
}

/**
 * Convenience wrapper for authenticated requests that need a Bearer token
 * (mobile endpoints). Pass the stored access token and it will be added to the
 * Authorization header automatically.
 */
export function apiFetchWithToken<T>(
  path: string,
  accessToken: string,
  init: RequestInit = {},
): Promise<ApiResponse<T>> {
  return apiFetch<T>(path, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.headers ?? {}),
    },
  });
}
