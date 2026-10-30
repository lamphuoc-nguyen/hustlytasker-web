/**
 * authService — typed wrappers around every /api/auth and /api/mobile/auth
 * endpoint exposed by the HustlyTasker backend.
 *
 * Web auth  → cookies are managed by the browser (HttpOnly).
 * Mobile auth → tokens returned in the response body.
 */

import { apiFetch, apiFetchWithToken, BASE_URL, runWithAuthLock } from "./client";
import type {
  ApiResponse,
  AuthResponse,
  ChangePasswordRequest,
  ForgotPasswordRequest,
  LoginRequest,
  MobileLoginRequest,
  MobileLogoutRequest,
  MobileRefreshRequest,
  ResetPasswordRequest,
  SignupRequest,
  UpdateMyProfileRequest,
  UpdateMyTimeZoneRequest,
  UserPublicResponse,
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
 *
 * Runs under the cross-tab auth lock, like impersonate and revert: a refresh
 * racing it either rotates the sign-in while logout ends it, or presents the
 * refresh token logout just revoked — which the backend treats as theft and
 * answers by signing the user out on every device.
 */
export async function logout(): Promise<ApiResponse<null>> {
  return runWithAuthLock(() => apiFetch<null>("/api/auth/logout", { method: "POST" }));
}

/**
 * Log out from all active sessions across all devices.
 * Requires a valid session cookie. Under the auth lock, like `logout`.
 * Refused while impersonating (1252): it would sign the other user out of
 * every device.
 */
export async function logoutAllDevices(): Promise<ApiResponse<null>> {
  return runWithAuthLock(() => apiFetch<null>("/api/auth/logout-all-devices", { method: "POST" }));
}

/**
 * System ADMIN only: switch this browser's session to `targetUserId`. Refused
 * for other admins (1346) and locked accounts (1251); 20 attempts an hour.
 * Until `revertImpersonation`, `GET /users/me` carries `impersonator`.
 */
export async function impersonate(targetUserId: string): Promise<ApiResponse<null>> {
  return runWithAuthLock(() =>
    apiFetch<null>("/api/auth/impersonate", {
      method: "POST",
      body: JSON.stringify({ targetUserId }),
    }),
  );
}

/** End an impersonation and get the admin's own session back. */
export async function revertImpersonation(): Promise<ApiResponse<null>> {
  return runWithAuthLock(() => apiFetch<null>("/api/auth/impersonate/revert", { method: "POST" }));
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
 * Change the signed-in user's password (web only). On success every OTHER
 * session is revoked and this browser gets fresh auth cookies in the response,
 * so the caller stays signed in. Google accounts that never set a password are
 * rejected with `PASSWORD_NOT_SET_GOOGLE_ACCOUNT` (use forgot-password instead).
 */
export async function changePassword(
  payload: ChangePasswordRequest,
): Promise<ApiResponse<null>> {
  return apiFetch<null>("/api/v1/users/me/password", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Update the signed-in user's nickname and phone number. Overwrites both, so
 * send the current value of a field you aren't changing or it gets cleared.
 */
export async function updateMyProfile(
  payload: UpdateMyProfileRequest,
): Promise<ApiResponse<UserResponse>> {
  return apiFetch<UserResponse>("/api/v1/users/me", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

/**
 * V103 — set (or with `""` clear) only the signed-in user's time zone. The server merges it: nickname and phone are
 * untouched because the body names neither. Never add other fields here.
 */
export async function updateMyTimeZone(
  payload: UpdateMyTimeZoneRequest,
): Promise<ApiResponse<UserResponse>> {
  return apiFetch<UserResponse>("/api/v1/users/me", {
    method: "PATCH",
    body: JSON.stringify({ timeZone: payload.timeZone }),
  });
}

/**
 * Replace the signed-in user's avatar. The server crops it to a 512×512 square
 * and converts it to WebP. JPG, PNG, WebP, HEIC or AVIF, 10 MB max.
 */
export async function uploadAvatar(file: File): Promise<ApiResponse<UserResponse>> {
  const body = new FormData();
  body.append("file", file);
  return apiFetch<UserResponse>("/api/v1/users/me/avatar", { method: "POST", body });
}

/**
 * Replace the signed-in user's payout QR together with their bank name and
 * account number — the backend writes all three at once, so the image is
 * required even when only the bank details change, and an empty field clears
 * that value. JPG, PNG, WebP, HEIC or AVIF, 4 MB max; kept lossless.
 */
export async function uploadPaymentQr(
  file: File,
  details: { bankName: string; accountNum: string },
): Promise<ApiResponse<UserResponse>> {
  const body = new FormData();
  body.append("file", file);
  body.append("bankName", details.bankName);
  body.append("accountNum", details.accountNum);
  return apiFetch<UserResponse>("/api/v1/users/me/payment-qr", { method: "POST", body });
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
): Promise<ApiResponse<UserPublicResponse>> {
  const path = `/api/v1/users/${encodeURIComponent(username)}`;
  if (accessToken) {
    return apiFetchWithToken<UserPublicResponse>(path, accessToken);
  }
  return apiFetch<UserPublicResponse>(path);
}
