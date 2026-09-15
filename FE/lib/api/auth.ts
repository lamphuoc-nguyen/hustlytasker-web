/**
 * authService — typed wrappers around every /api/auth and /api/mobile/auth
 * endpoint exposed by the HustlyTasker backend.
 *
 * Web auth  → cookies are managed by the browser (HttpOnly).
 * Mobile auth → tokens returned in the response body.
 */

import { apiFetch, apiFetchWithToken, BASE_URL } from "./client";
import type {
  ApiResponse,
  AuthResponse,
  ForgotPasswordRequest,
  LoginRequest,
  MobileLoginRequest,
  MobileLogoutRequest,
  MobileRefreshRequest,
  ResetPasswordRequest,
  SignupRequest,
  UserResponse,
  VerifyOtpData,
  VerifyOtpRequest,
} from "./types";

// ─── Web Auth (/api/auth) ───────────────────────────────────────────────────

/**
 * Register a new user account.
 * A verification email is sent on success.
 *
 * Constraints:
 *   - username: 3–50 characters
 *   - email: valid format
 *   - password: 8–72 characters
 *   - displayName: optional
 */
export async function signup(
  payload: SignupRequest,
): Promise<ApiResponse<string>> {
  return apiFetch<string>("/api/auth/signup", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Authenticate a web user.
 * Sets `accessToken` and `refreshToken` as HttpOnly cookies on success.
 */
export async function login(
  payload: LoginRequest,
): Promise<ApiResponse<null>> {
  return apiFetch<null>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Refresh the access token using the `refreshToken` cookie.
 * Issues new cookies on success.
 */
export async function refreshSession(): Promise<ApiResponse<null>> {
  return apiFetch<null>("/api/auth/refresh", { method: "POST" });
}

/**
 * URL that starts the "Sign in with Google" flow (also used for sign-up —
 * the backend auto-creates an account on first Google login).
 *
 * Navigate the browser here directly (`window.location.href = ...`), not
 * `fetch` — Spring Security's oauth2Login filter needs a real top-level
 * navigation to redirect to Google and back. The backend sets the auth
 * cookies itself and redirects to `/auth/oauth2/callback` when it's done.
 */
export function getGoogleOAuthUrl(): string {
  return `${BASE_URL}/oauth2/authorization/google`;
}

/**
 * Log out the current session and clear auth cookies.
 * Requires a valid session cookie.
 */
export async function logout(): Promise<ApiResponse<null>> {
  return apiFetch<null>("/api/auth/logout", { method: "POST" });
}

/**
 * Log out from all active sessions across all devices.
 * Requires a valid session cookie.
 */
export async function logoutAllDevices(): Promise<ApiResponse<null>> {
  return apiFetch<null>("/api/auth/logout-all-devices", { method: "POST" });
}

/**
 * Send a 6-digit OTP to the given email for password reset.
 */
export async function forgotPassword(
  payload: ForgotPasswordRequest,
): Promise<ApiResponse<null>> {
  return apiFetch<null>("/api/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Verify the OTP received via email.
 * Returns a short-lived `resetToken` used in the next step.
 *
 * otp must be exactly 6 digits.
 */
export async function verifyOtp(
  payload: VerifyOtpRequest,
): Promise<ApiResponse<VerifyOtpData>> {
  return apiFetch<VerifyOtpData>("/api/auth/verify-otp", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Set a new password using the `resetToken` from `verifyOtp`.
 * All existing sessions are invalidated on success.
 *
 * newPassword must be 8–72 characters.
 */
export async function resetPassword(
  payload: ResetPasswordRequest,
): Promise<ApiResponse<null>> {
  return apiFetch<null>("/api/auth/reset-password", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Verify a user's email address using the token sent during signup.
 *
 * @param token  The verification token from the email link.
 */
export async function verifyEmail(token: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`/api/auth/verify-email?token=${encodeURIComponent(token)}`);
}

// ─── Mobile Auth (/api/mobile/auth) ────────────────────────────────────────

/**
 * Authenticate a mobile user.
 * Returns access/refresh tokens in the response body (not cookies).
 */
export async function mobileLogin(
  payload: MobileLoginRequest,
): Promise<ApiResponse<AuthResponse>> {
  return apiFetch<AuthResponse>("/api/mobile/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Refresh a mobile access token using a refresh token from the request body.
 */
export async function mobileRefresh(
  payload: MobileRefreshRequest,
): Promise<ApiResponse<AuthResponse>> {
  return apiFetch<AuthResponse>("/api/mobile/auth/refresh", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Log out a mobile session.
 * Requires a Bearer access token.
 *
 * @param accessToken  The current access token.
 * @param payload      Optional refresh token to invalidate.
 */
export async function mobileLogout(
  accessToken: string,
  payload?: MobileLogoutRequest,
): Promise<ApiResponse<null>> {
  return apiFetchWithToken<null>("/api/mobile/auth/logout", accessToken, {
    method: "POST",
    body: payload ? JSON.stringify(payload) : undefined,
  });
}

// ─── Users (/api/v1/users) ─────────────────────────────────────────────────

/**
 * Fetch the full profile of the currently authenticated user.
 *
 * @param accessToken  Optional Bearer token (for mobile callers).
 */
export async function getCurrentUser(
  accessToken?: string,
): Promise<ApiResponse<UserResponse>> {
  const path = "/api/v1/users/me";
  if (accessToken) {
    return apiFetchWithToken<UserResponse>(path, accessToken);
  }
  return apiFetch<UserResponse>(path);
}

/**
 * Fetch public profile information for a user by username.
 * Requires authentication (cookie or Bearer token).
 *
 * @param username  The target user's username.
 * @param accessToken  Optional Bearer token (for mobile callers).
 */
export async function getUserProfile(
  username: string,
  accessToken?: string,
): Promise<ApiResponse<UserResponse>> {
  const path = `/api/v1/users/${encodeURIComponent(username)}`;
  if (accessToken) {
    return apiFetchWithToken<UserResponse>(path, accessToken);
  }
  return apiFetch<UserResponse>(path);
}
