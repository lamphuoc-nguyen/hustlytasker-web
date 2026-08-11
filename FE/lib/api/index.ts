/**
 * Public API surface for the HustlyTasker API layer.
 *
 * Exports all typed service functions and shared types.
 * The low-level `apiFetch` / `apiFetchWithToken` helpers and `ApiError`
 * are intentionally re-exported so callers can catch `ApiError` by reference.
 *
 * Usage:
 *   import { login, signup, ApiError } from "@/lib/api";
 *   import type { UserResponse } from "@/lib/api";
 */

// Service functions — one per API endpoint
export {
  // Web auth (/api/auth)
  signup,
  login,
  refreshSession,
  logout,
  logoutAllDevices,
  forgotPassword,
  verifyOtp,
  resetPassword,
  verifyEmail,
  // Mobile auth (/api/mobile/auth)
  mobileLogin,
  mobileRefresh,
  mobileLogout,
  // Users (/api/v1/users)
  getUserProfile,
} from "./auth";

// Error class — needed for `instanceof ApiError` checks in components
export { ApiError } from "./client";

// TypeScript types
export type {
  ApiResponse,
  UserRole,
  UserResponse,
  AuthResponse,
  SignupRequest,
  LoginRequest,
  ForgotPasswordRequest,
  VerifyOtpRequest,
  VerifyOtpData,
  ResetPasswordRequest,
  MobileLoginRequest,
  MobileRefreshRequest,
  MobileLogoutRequest,
} from "./types";
