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

// ─── Shared tenant enums ────────────────────────────────────────────────────

/** Role within a Profile (organization/team). Ordered highest → lowest privilege. */
export type ProfileRole = "OWNER" | "ADMIN" | "USER" | "CLIENT";

/** Role within a Workspace. Ordered highest → lowest privilege. */
export type WorkspaceRole = "OWNER" | "ADMIN" | "MEMBER";

export type ProfileStatus = "ACTIVE" | "SOFT_DELETED";

export type WorkspaceStatus = "ACTIVE" | "SUSPENDED" | "SOFT_DELETED";

export type InvitationStatus =
  | "PENDING"
  | "ACCEPTED"
  | "DECLINED"
  | "EXPIRED"
  | "REVOKED";

export type AccessRequestStatus = "PENDING" | "APPROVED" | "REJECTED";

// ─── Profiles (/api/v1/profiles) ────────────────────────────────────────────

export interface ProfileResponse {
  id: string;
  name: string;
  bannerUrl: string | null;
  logoUrl: string | null;
  status: ProfileStatus;
  createdAt: string;
  /** Only set when returned in the context of "the current user's profiles" (e.g. getMyProfiles). */
  role: ProfileRole | null;
}

export interface CreateProfileRequest {
  /** 1–100 characters */
  name: string;
}

export interface SelectProfileRequest {
  profileId: string;
}

export interface SelectProfileResponse {
  /** Re-signed access token. Web clients get this via cookie too; mobile/API clients must store it. */
  accessToken: string;
  activeProfileId: string;
}

export interface ProfileMemberResponse {
  userId: string;
  role: ProfileRole;
  grantedAt: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface ProfileAccessRequestResponse {
  id: string;
  userId: string;
  targetProfileId: string;
  requestedById: string;
  approvedById: string | null;
  status: AccessRequestStatus;
  createdAt: string;
}

// ─── Workspaces (/api/v1/workspaces, /api/v1/profiles/{id}/workspaces) ─────

export interface WorkspaceResponse {
  id: string;
  name: string;
  description: string | null;
  profileId: string;
  marketplaceOpen: boolean;
  status: WorkspaceStatus;
  createdAt: string;
}

export interface CreateWorkspaceRequest {
  /** 1–100 characters */
  name: string;
  /** Max 500 characters */
  description?: string;
}

export interface WorkspaceMemberResponse {
  id: string;
  userId: string;
  workspaceId: string;
  role: WorkspaceRole;
  joinedAt: string;
}

export interface LandingResponse {
  /** Null if the user is not a member of any workspace in this profile yet. */
  workspaceId: string | null;
  role: WorkspaceRole | null;
}

export interface RolloverResponse {
  sourceWorkspaceId: string;
  newWorkspaceId: string;
  newWorkspaceName: string;
  tasksCopied: number;
}

export interface ChangeMemberRoleRequest {
  role: WorkspaceRole;
}

// ─── Invitations (/api/v1/invitations, workspace-scoped invite routes) ────

export interface InviteToWorkspaceRequest {
  usernameOrEmail: string;
  role: WorkspaceRole;
  /** Max 500 characters */
  message?: string;
}

export interface InviteToWorkspaceResponse {
  directAdd: boolean;
  reinvite: boolean;
  /** Only set when directAdd is true. */
  memberId: string | null;
  /** Only set when directAdd is false. */
  invitationId: string | null;
}

export interface WorkspaceInvitationResponse {
  id: string;
  workspaceId: string;
  invitedUserId: string;
  role: WorkspaceRole;
  status: InvitationStatus;
  invitedById: string;
  message: string | null;
  expiresAt: string;
  respondedAt: string | null;
  createdAt: string;
}

export interface AcceptInvitationResponse {
  workspaceId: string;
  workspaceName: string;
}
