import type { ApiResponse } from "./types";

export const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";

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

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Reads the `XSRF-TOKEN` cookie the backend sets on every non-CSRF-exempt
 * request (Spring Security's `CookieCsrfTokenRepository`, readable since
 * it's set with `withHttpOnlyFalse()` specifically so a browser JS client
 * can echo it back). Web auth is otherwise cookie-only, so without this the
 * backend's CSRF filter 403s every POST/PUT/PATCH/DELETE from a real session.
 */
function readXsrfToken(): string | undefined {
  if (typeof document === "undefined") return undefined;
  const match = document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : undefined;
}

/**
 * Core fetch wrapper.
 *
 * - Automatically sets `Content-Type: application/json`.
 * - Includes cookies for web auth (credentials: "include").
 * - Echoes the `XSRF-TOKEN` cookie back as `X-XSRF-TOKEN` on mutating
 *   requests — required by the backend's CSRF protection.
 * - Parses the standard `ApiResponse<T>` envelope and returns `data`.
 * - Throws `ApiError` on non-2xx HTTP status or when `code !== 200`.
 */
export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<ApiResponse<T>> {
  const url = `${BASE_URL}${path}`;
  const method = (init.method ?? "GET").toUpperCase();
  const xsrfToken = SAFE_METHODS.has(method) ? undefined : readXsrfToken();

  const response = await fetch(url, {
    ...init,
    credentials: "include", // send/receive HttpOnly auth cookies
    headers: {
      "Content-Type": "application/json",
      ...(xsrfToken ? { "X-XSRF-TOKEN": xsrfToken } : {}),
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
