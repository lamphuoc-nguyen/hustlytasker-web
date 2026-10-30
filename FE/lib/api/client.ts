import type { ApiResponse } from "./types";
import { noteDeadlineApiCurrent } from "../deadline";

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
    public readonly data?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Fired on `window` when a request comes back 401 and the session can't be
 * renewed — the dashboard shell listens and sends the user to /login.
 */
export const SESSION_EXPIRED_EVENT = "ht:session-expired";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * A 401 from these means bad credentials or a bad guest/portal token, not an
 * expired access token — refreshing the session wouldn't help.
 */
const NO_REFRESH_PREFIXES = [
  "/api/auth/",
  "/api/mobile/",
  "/api/v1/review/share/",
  "/api/v1/portal/share/",
  "/api/v1/notifications/unsubscribe",
  // A client's personal link (/r/i/{token}) and a contact's email opt-out — public, like the two share trees.
  "/api/v1/client-invites/open",
  "/api/v1/client-contacts/unsubscribe",
];

const REFRESH_LOCK_NAME = "ht:auth-refresh";
const REFRESHED_AT_KEY = "ht:auth-refreshed-at";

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

function send(path: string, init: RequestInit): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  // Read per attempt — a retry after refreshing must echo the current token.
  const xsrfToken = SAFE_METHODS.has(method) ? undefined : readXsrfToken();

  return fetch(`${BASE_URL}${path}`, {
    ...init,
    credentials: "include", // send/receive HttpOnly auth cookies
    headers: {
      // A FormData body needs the browser to write the multipart boundary itself.
      ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(xsrfToken ? { "X-XSRF-TOKEN": xsrfToken } : {}),
      ...(init.headers ?? {}),
    },
  });
}

function canRefresh(path: string, init: RequestInit): boolean {
  if (NO_REFRESH_PREFIXES.some((prefix) => path.startsWith(prefix))) return false;
  // Bearer-token callers (mobile) manage their own tokens.
  return !new Headers(init.headers).has("Authorization");
}

function readRefreshedAt(): number {
  try {
    return Number(localStorage.getItem(REFRESHED_AT_KEY)) || 0;
  } catch {
    return 0;
  }
}

function writeRefreshedAt(timestamp: number): void {
  try {
    localStorage.setItem(REFRESHED_AT_KEY, String(timestamp));
  } catch {
    // Storage unavailable — cross-tab dedupe degrades to the Web Lock alone.
  }
}

async function withRefreshLock(fn: () => Promise<boolean>): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.locks?.request) {
    return await navigator.locks.request(REFRESH_LOCK_NAME, fn);
  }
  return fn();
}

/**
 * Runs `fn` while holding the same cross-tab lock as a session refresh.
 * Impersonate, revert, logout and "sign out everywhere" revoke the current
 * refresh token; a refresh racing them would present that token again, which
 * the backend treats as theft and answers by revoking every session of the
 * user (or, landing first, would rotate the sign-in logout is ending). `fn`
 * must call only /api/auth/ routes — they never refresh, and a refresh inside
 * would wait on this same lock forever.
 */
export async function runWithAuthLock<T>(fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks?.request) {
    return await navigator.locks.request(REFRESH_LOCK_NAME, fn);
  }
  return fn();
}

let refreshInFlight: Promise<boolean> | null = null;

/**
 * When a refresh was last refused in this tab. A request sent before then got its 401 from the same dead session, so
 * it ends the session at once instead of queueing its own refresh behind the Web Lock: a dashboard that loses its
 * session has hundreds of requests in flight, and refreshing them one after another left the page on "Loading…" for
 * minutes before the shell could send the user to /login. A request sent after the refusal (a new sign-in) tries again.
 */
let refreshRefusedAt = 0;

/**
 * Renews the session after a 401. The backend rotates the refresh token on
 * every call and treats a second use of the old one as theft — it revokes
 * EVERY session of the user — so concurrent refreshes must collapse into one:
 * a shared promise within the tab, and a Web Lock across tabs. A tab that
 * waited on the lock skips its own refresh when another tab already refreshed
 * after its request was sent, since the cookie jar is shared.
 */
function refreshAccessToken(requestStartedAt: number): Promise<boolean> {
  if (refreshRefusedAt > requestStartedAt) return Promise.resolve(false);
  if (!refreshInFlight) {
    refreshInFlight = withRefreshLock(async () => {
      if (refreshRefusedAt > requestStartedAt) return false;
      if (readRefreshedAt() > requestStartedAt) return true;
      try {
        const response = await fetch(`${BASE_URL}/api/auth/refresh`, {
          method: "POST",
          credentials: "include",
        });
        if (!response.ok) {
          // Only a refusal ends the session for older requests; a server error or an outage may pass.
          if (response.status === 401 || response.status === 403) refreshRefusedAt = Date.now();
          return false;
        }
        writeRefreshedAt(Date.now());
        return true;
      } catch {
        return false;
      }
    }).finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

function notifySessionExpired(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
}

/**
 * Core fetch wrapper.
 *
 * - Automatically sets `Content-Type: application/json`.
 * - Includes cookies for web auth (credentials: "include").
 * - Echoes the `XSRF-TOKEN` cookie back as `X-XSRF-TOKEN` on mutating
 *   requests — required by the backend's CSRF protection.
 * - On a 401, renews the 15-minute access token with the refresh cookie and
 *   retries once; if that fails, fires `SESSION_EXPIRED_EVENT`.
 * - Parses the standard `ApiResponse<T>` envelope and returns `data`.
 * - Throws `ApiError` on non-2xx HTTP status or when `code !== 200`.
 */
async function sendWithRefresh(path: string, init: RequestInit): Promise<Response> {
  const startedAt = Date.now();
  let response = await send(path, init);

  if (response.status === 401 && canRefresh(path, init)) {
    if (await refreshAccessToken(startedAt)) {
      response = await send(path, init);
    }
    if (response.status === 401) notifySessionExpired();
  }
  return response;
}

/** A zone-less ISO date-time: `2026-09-29T18:11:23` with optional fraction, and no `Z` or `+07:00` after it. */
const NAIVE_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;

/**
 * JSON reviver for the server's moments in time. The backend keeps `LocalDateTime` on the server clock, which is UTC
 * (the containers run `TZ=UTC`), and writes it without a zone — so `new Date("2026-09-29T18:11")` read it as the
 * viewer's local time and every "created"/"updated" label was off by the viewer's offset ("Updated 7 hours ago" for
 * something made a second earlier, in Vietnam). Fields named `...At` are those moments; they get their `Z` back.
 * Calendar values (`startDate`, `dueDate`) are dates, not moments, and are left alone; so is `deadline`, which V103
 * sends with its own `Z` and older servers as a Vietnam wall time (lib/deadline.ts reads both).
 *
 * It also notices the V103 deadline fields: any response naming `deadlineTimeZone` means the API takes the new deadline
 * write forms (contract §6 rollout), and lib/deadline.ts switches to them.
 */
function reviveServerMoment(key: string, value: unknown): unknown {
  if (key === "deadlineTimeZone" || key === "desiredDeadlineTimeZone") noteDeadlineApiCurrent();
  return typeof value === "string" && key.endsWith("At") && NAIVE_DATE_TIME.test(value) ? `${value}Z` : value;
}

function parseApiJson(text: string): unknown {
  return JSON.parse(text, reviveServerMoment);
}

/** A scoped response invalidated the current access snapshot, including file downloads and financial reads. */
export const ACCESS_DENIED_EVENT = "hustlytasker:access-denied";

/**
 * Start gate — a content request on a task answered 1550 (TASK_START_REQUIRED): its assignee must press Start first.
 * `detail.taskId` is the task named in the path (null when the path names none). The open task view re-reads the task
 * and shows its Start panel, rather than each panel showing its own error.
 */
export const TASK_START_REQUIRED_EVENT = "hustlytasker:task-start-required";

function notifyAccessDenied(path: string, code?: number) {
  if (typeof window === "undefined") return;
  if (code === 1550) {
    const taskId = path.match(/\/tasks\/([^/?]+)/)?.[1] ?? null;
    window.dispatchEvent(
      new CustomEvent(TASK_START_REQUIRED_EVENT, { detail: { taskId: taskId ? decodeURIComponent(taskId) : null } }),
    );
    return;
  }
  if (code !== 1615 || path.endsWith("/me/access")) return;
  const workspaceId = path.match(/\/workspaces\/([^/?]+)/)?.[1] ?? null;
  window.dispatchEvent(new CustomEvent(ACCESS_DENIED_EVENT, { detail: { workspaceId } }));
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<ApiResponse<T>> {
  const response = await sendWithRefresh(path, init);

  // Try to parse the JSON body even on error responses so we can surface the
  // backend's human-readable message to the caller.
  let body: ApiResponse<T> | undefined;
  try {
    body = parseApiJson(await response.text()) as ApiResponse<T>;
  } catch {
    // Not JSON — fall through and use HTTP status text.
  }

  if (!response.ok) {
    notifyAccessDenied(path, body?.code);
    throw new ApiError(
      response.status,
      body?.message ?? response.statusText,
      body?.code,
      body?.data,
    );
  }

  if (!body) {
    throw new ApiError(response.status, "Empty response from server");
  }

  return body;
}

/**
 * For the few endpoints that answer with a bare JSON body (no `ApiResponse` envelope) or no body at all — the cloud
 * integrations module does both. Same auth, refresh and CSRF handling as `apiFetch`; errors still come back as the
 * usual envelope, so `ApiError` carries the backend code.
 */
export async function apiFetchBare<T>(path: string, init: RequestInit = {}): Promise<T | null> {
  const response = await sendWithRefresh(path, init);
  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = parseApiJson(text);
    } catch {
      body = null;
    }
  }

  if (!response.ok) {
    const envelope = body as { message?: string; code?: number } | null;
    notifyAccessDenied(path, envelope?.code);
    throw new ApiError(response.status, envelope?.message ?? response.statusText, envelope?.code);
  }
  return body as T | null;
}

/**
 * For endpoints that answer with a file (e.g. a rendered PDF). Same auth, refresh and CSRF handling as `apiFetch`;
 * a failure still comes back as the JSON envelope, so `ApiError` carries the backend code.
 */
export async function apiFetchBlob(path: string, init: RequestInit = {}): Promise<Blob> {
  const response = await sendWithRefresh(path, init);
  if (!response.ok) {
    let envelope: { message?: string; code?: number } | null = null;
    try {
      envelope = (await response.json()) as { message?: string; code?: number };
    } catch {
      envelope = null;
    }
    notifyAccessDenied(path, envelope?.code);
    throw new ApiError(response.status, envelope?.message ?? response.statusText, envelope?.code);
  }
  return response.blob();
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
