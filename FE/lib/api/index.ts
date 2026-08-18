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
  getCurrentUser,
  getUserProfile,
} from "./auth";

export {
  // Profiles (/api/v1/profiles)
  createProfile,
  getMyProfiles,
  selectProfile,
  getProfileWorkspaces,
  createWorkspace,
  getWorkspaceTrash,
  inviteToWorkspaceViaProfile,
  getInvitationHistory,
  getProfileMembers,
  requestCrossTeamAccess,
  getPendingCrossTeamRequests,
  removeCrossTeamAccess,
} from "./profiles";

export {
  // Workspaces (/api/v1/workspaces)
  getLanding,
  getWorkspaceMembers,
  deleteWorkspace,
  restoreWorkspace,
  rolloverWorkspace,
  inviteToWorkspace,
  revokeInvitation,
  changeMemberRole,
  removeMember,
  leaveWorkspace,
} from "./workspaces";

export {
  // Invitations (/api/v1/invitations)
  getMyPendingInvitations,
  acceptInvitation,
  declineInvitation,
} from "./invitations";

export {
  // Cross-team requests (/api/v1/cross-team-requests)
  approveCrossTeamRequest,
  rejectCrossTeamRequest,
} from "./cross-team-requests";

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
  // Shared tenant enums
  ProfileRole,
  WorkspaceRole,
  ProfileStatus,
  WorkspaceStatus,
  InvitationStatus,
  AccessRequestStatus,
  // Profiles
  ProfileResponse,
  CreateProfileRequest,
  SelectProfileRequest,
  SelectProfileResponse,
  ProfileMemberResponse,
  ProfileAccessRequestResponse,
  // Workspaces
  WorkspaceResponse,
  CreateWorkspaceRequest,
  WorkspaceMemberResponse,
  LandingResponse,
  RolloverResponse,
  ChangeMemberRoleRequest,
  // Invitations
  InviteToWorkspaceRequest,
  InviteToWorkspaceResponse,
  WorkspaceInvitationResponse,
  AcceptInvitationResponse,
} from "./types";
