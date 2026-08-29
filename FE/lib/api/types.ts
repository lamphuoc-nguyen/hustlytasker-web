/**
 * Standard API response envelope used by all HustlyTasker endpoints.
 */
export interface ApiResponse<T = unknown> {
  code: number;
  message: string;
  data: T;
}

/** User roles as defined by the backend (`xyz.hustlytasker.user.entity.UserRole`). */
export type UserRole = "ADMIN" | "USER" | "AGENCY_ADMIN" | "LOCKED" | "CLIENT";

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

// ─── Marketplace (/api/v1/workspaces/{id}/marketplace) ─────────────────────

export interface MarketplaceStatusResponse {
  marketplaceOpen: boolean;
}

export interface ToggleMarketplaceRequest {
  open: boolean;
}

// ─── Pagination (Spring Data `Page<T>` envelope) ────────────────────────────

export interface PageResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  /** Zero-based current page index. */
  number: number;
  size: number;
  first: boolean;
  last: boolean;
  empty: boolean;
}

// ─── Tasks (/api/v1/workspaces/{id}/tasks, /api/v1/tasks) ──────────────────

export type InvoiceTaskStatus = "UNBILLED" | "INVOICED";

export type ClaimSource = "ADMIN" | "MARKETPLACE";

/**
 * `Task.status` is a free-text column on the backend, not an enum — these are
 * the values `TaskStatusCatalog` currently recognizes. Keep in sync with
 * `xyz.hustlytasker.task.util.TaskStatusCatalog` (task/util/TaskStatusCatalog.java).
 */
export const TASK_STATUSES = [
  "Đang đợi giao",
  "Nhận task",
  "Đang thực hiện",
  "Revision",
  "Quá hạn",
  "Hoàn tất",
  "Đã huỷ",
  // Internal video review pipeline (F06/F07) — reachable through the review
  // page's guarded actions (submit/approve-send/confirm-fix), not meant to be
  // freely picked from a generic status dropdown. Included here so every
  // place that renders a status badge (`isKnownTaskStatus`) recognizes them
  // instead of falling back to the raw string — see REVIEW_PIPELINE_STATUSES
  // in lib/constants/task.ts for the list callers should exclude from pickers.
  "Đã nộp video (nội bộ)",
  "Đang sửa feedback (nội bộ)",
  "Đã sửa feedback (nội bộ)",
  "Đã gửi video (khách)",
  "Đã nhận feedback (khách)",
  "Đã sửa feedback (khách)",
] as const;
export type TaskStatusValue = (typeof TASK_STATUSES)[number];

/** Full Task detail — jobPriceUSD/profitVND are masked to `null` for non-admin callers. */
export interface TaskResponse {
  id: string;
  title: string;
  deadline: string | null;
  value: number;
  status: string;
  type: string;
  references: string | null;
  resources: string | null;
  notesVi: string | null;
  notesEn: string | null;
  fileLink: string | null;
  assigneeId: string | null;
  productLink: string | null;
  isPenalized: boolean;
  exchangeRate: number;
  jobPriceUSD: number | null;
  /** Always 0 today — no code path computes this yet (see F14 Finance & Invoice). */
  profitVND: number | null;
  wageVND: number;
  clientId: number | null;
  collectFilesLink: string | null;
  version: number;
  invoiceStatus: InvoiceTaskStatus;
  isArchived: boolean;
  workspaceId: string;
  frameNote: string | null;
  framePassword: string | null;
  frameUsername: string | null;
  submissionFolder: string | null;
  profileId: string | null;
  claimSource: ClaimSource;
  claimedAt: string | null;
  duration: string | null;
  assignedById: string | null;
  clientFeedback: string | null;
  clientReview: string | null;
  clientReviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Trimmed Task shape used by list endpoints. */
export interface TaskListItemResponse {
  id: string;
  title: string;
  status: string;
  type: string;
  deadline: string | null;
  assigneeId: string | null;
  clientId: number | null;
  workspaceId: string;
  jobPriceUSD: number | null;
  profitVND: number | null;
  isArchived: boolean;
  isPenalized: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTaskRequest {
  title: string;
  clientId?: number;
  assigneeId?: string;
  deadline?: string;
  type?: string;
  value?: number;
  jobPriceUSD?: number;
  wageVND?: number;
  exchangeRate?: number;
  references?: string;
  resources?: string;
  notesVi?: string;
  notesEn?: string;
  fileLink?: string;
  collectFilesLink?: string;
}

export interface CreateTaskBatchRow {
  title: string;
  clientId?: number;
  assigneeId?: string;
  deadline?: string;
  type?: string;
  value?: number;
  jobPriceUSD?: number;
  wageVND?: number;
  exchangeRate?: number;
}

export interface CreateTaskBatchRequest {
  rows: CreateTaskBatchRow[];
  skipInvalid?: boolean;
}

export interface TaskBatchResultResponse {
  count: number;
  taskIds: string[];
  skipped: { rowIndex: number; reason: string }[] | null;
}

export interface UpdateTaskRequest {
  title?: string;
  deadline?: string | null;
  type?: string;
  value?: number;
  jobPriceUSD?: number;
  wageVND?: number;
  exchangeRate?: number;
  references?: string;
  resources?: string;
  notesVi?: string;
  notesEn?: string;
  fileLink?: string;
  collectFilesLink?: string;
  version: number;
}

export interface UpdateTaskStatusRequest {
  status: string;
  notes?: string;
  productLink?: string;
  version: number;
}

export interface AssignTaskRequest {
  assigneeId: string;
  version: number;
}

export interface GetTasksParams {
  status?: string;
  assigneeId?: string;
  page?: number;
  size?: number;
  sort?: string;
}

// ─── Task Comments (/api/v1/tasks/{id}/comments, /api/v1/comments) ────────

/** `TaskComment.visibility` — CLIENT comments are visible on the client portal, INTERNAL are staff-only. */
export type CommentVisibility = "INTERNAL" | "CLIENT";

/** A staff-facing view of one `TaskComment` — includes `authorUserId`/`visibility` that the client portal's own DTO hides. */
export interface StaffCommentResponse {
  id: string;
  taskId: string;
  authorType: string;
  authorUserId: string | null;
  clientId: number | null;
  visibility: CommentVisibility;
  body: string;
  createdAt: string;
  editedAt: string | null;
  parentId: string | null;
  /** emoji -> reaction count. No per-viewer "did I react" flag exists. */
  reactions: Record<string, number>;
  actionAssignedToId: string | null;
  actionAssignedById: string | null;
  actionAssignedAt: string | null;
  actionResolvedById: string | null;
  actionResolvedAt: string | null;
}

/**
 * A system event row in the task activity feed (e.g. "task.assigned").
 * Always empty today — no code path writes to `AuditLog` yet.
 */
export interface TaskActivityEventResponse {
  id: number;
  action: string;
  actorUserId: string;
  createdAt: string;
}

export type TaskFeedItemType = "COMMENT" | "EVENT";

/** One row of `getTaskActivityFeed` — exactly one of `comment`/`event` is set, discriminated by `type`. */
export interface TaskFeedItemResponse {
  type: TaskFeedItemType;
  createdAt: string;
  comment: StaffCommentResponse | null;
  event: TaskActivityEventResponse | null;
}

export interface MentionTargetResponse {
  userId: string;
  displayName: string;
  username: string;
}

export interface CreateTaskCommentRequest {
  body: string;
  visibility: CommentVisibility;
  parentId?: string;
}

export interface EditTaskCommentRequest {
  body: string;
}

export interface AssignTaskCommentRequest {
  assigneeUserId: string | null;
}

export interface ToggleReactionRequest {
  emoji: string;
}

// ─── Internal video review (/api/v1/review/**, /api/v1/tasks/{id}/review-asset) ───

export type ReviewMediaKind = "IMAGE" | "VIDEO";

/**
 * UPLOADING/UPLOADED/PROCESSING are transient — the frontend only needs to
 * poll and wait. READY/FAILED are terminal.
 */
export type ReviewPipelineStatus = "UPLOADING" | "UPLOADED" | "PROCESSING" | "READY" | "FAILED";

export type ReviewState = "DRAFT" | "AWAITING_REVIEW" | "CHANGES_REQUESTED" | "APPROVED";

/**
 * The review asset/version currently attached to a task, if any. `data: null`
 * (the whole envelope, not a field) means the task has no video submitted yet.
 */
export interface TaskReviewAssetResponse {
  assetId: string;
  versionId: string;
  versionNumber: number;
  fileName: string;
  mediaKind: ReviewMediaKind;
  sizeBytes: number;
  durationMs: number | null;
  pipelineStatus: ReviewPipelineStatus;
  reviewState: ReviewState;
  /** Only set when `pipelineStatus === "FAILED"`. */
  errorMessage: string | null;
  createdAt: string;
}

export interface InitiateUploadRequest {
  workspaceId: string;
  /** Task-scoped upload only (initiateTaskUpload) — omit for a plain library upload. */
  taskId?: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export interface PresignedPart {
  partNumber: number;
  url: string;
}

export interface InitiateUploadResponse {
  assetId: string;
  versionId: string;
  versionNumber: number;
  uploadSessionId: string;
  partSizeBytes: number;
  partsTotal: number;
  parts: PresignedPart[];
  expiresAt: string;
  /** true = these are re-signed URLs for a still-open session (same Idempotency-Key), not a new one. */
  reused: boolean;
}

export interface CompleteUploadRequestPart {
  partNumber: number;
  etag: string;
}

export interface CompleteUploadRequest {
  /** Leave empty for a single-part upload — the backend confirms via a HEAD on R2 instead. */
  parts: CompleteUploadRequestPart[];
}

export interface UploadStatusResponse {
  uploadSessionId: string;
  assetId: string;
  versionId: string;
  versionNumber: number;
  fileName: string;
  mediaKind: ReviewMediaKind;
  sizeBytes: number;
  pipelineStatus: ReviewPipelineStatus;
  reviewState: ReviewState;
  errorMessage: string | null;
  uploadedAt: string | null;
  readyAt: string | null;
  expiresAt: string;
  completedAt: string | null;
  abortedAt: string | null;
}

/** A short-lived "ticket" to play back a READY version — reissue when it expires, don't cache long. */
export interface PlaybackTicketResponse {
  versionId: string;
  playbackId: string;
  token: string;
  thumbnailToken: string;
  expiresAt: string;
}

export interface CreateReviewCommentRequest {
  body: string;
  /** Anchor point on the timeline (ms). Omit for a general, unpinned comment. */
  timecodeMs?: number;
  /** Only valid together with `timecodeMs`. */
  durationMs?: number;
  annotation?: unknown;
  /** Reply to another comment. Omit for a root comment. */
  parentId?: string;
}

export interface ReviewCommentResponse {
  id: string;
  versionId: string;
  parentId: string | null;
  body: string;
  timecodeMs: number | null;
  durationMs: number | null;
  annotation: unknown;
  internal: boolean;
  authorId: string | null;
  guestName: string | null;
  resolvedAt: string | null;
  resolvedById: string | null;
  editedAt: string | null;
  createdAt: string;
}

/** Returned by approve-send and confirm-fix — the task's new status after the flip. */
export interface TaskStatusFlipResponse {
  taskId: string;
  status: string;
  clientReview: string | null;
  productLink: string | null;
  version: number;
}
