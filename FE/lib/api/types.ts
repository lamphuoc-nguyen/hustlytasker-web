/**
 * Standard API response envelope used by all HustlyTasker endpoints.
 */
export interface ApiResponse<T = unknown> {
  code: number;
  message: string;
  data: T;
}

/** User roles as defined by the backend. */
export type UserRole = "USER" | "ADMIN";

/** Public user profile returned from the API. */
export interface UserResponse {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  avatarUrl: string;
  displayName: string;
  emailVerified: boolean;
}

// ─── Web Auth (/api/auth) ───────────────────────────────────────────────────

export interface SignupRequest {
  username: string;
  email: string;
  password: string;
  displayName?: string;
}

export interface LoginRequest {
  emailOrUsername: string;
  password: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface VerifyOtpRequest {
  email: string;
  /** Exactly 6 digits */
  otp: string;
}

export interface VerifyOtpData {
  resetToken: string;
  message: string;
}

export interface ResetPasswordRequest {
  resetToken: string;
  newPassword: string;
}

// ─── Mobile Auth (/api/mobile/auth) ────────────────────────────────────────

export interface MobileLoginRequest {
  emailOrUsername: string;
  password: string;
}

export interface MobileRefreshRequest {
  refreshToken: string;
}

export interface MobileLogoutRequest {
  refreshToken?: string;
}

/** Token payload returned by mobile auth endpoints. */
export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  /** Expiry in milliseconds */
  expiresIn: number;
  user: UserResponse;
}
