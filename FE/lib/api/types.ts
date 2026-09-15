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
  /** Only set by getInvitationHistory (ADMIN+) — null from getMyPendingInvitations. */
  invitedUsername: string | null;
  /** Only set by getInvitationHistory (ADMIN+) — null from getMyPendingInvitations. */
  invitedUserEmail: string | null;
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

// ─── Notifications (/api/v1/notifications) ──────────────────────────────────

/**
 * Native Postgres enum (V1 baseline + F05 A10's `TASK_CLAIMED`/`TASK_RETURNED`
 * appended last) — keep in sync with `xyz.hustlytasker.notification.entity.NotificationType`.
 * Render with a fallback for any value this list doesn't recognize yet, same
 * treatment `isKnownTaskStatus` gives the free-text `Task.status`.
 */
export const NOTIFICATION_TYPES = [
  "TASK_ASSIGNED",
  "TASK_UNASSIGNED",
  "TASK_STATUS_CHANGED",
  "TASK_DEADLINE_APPROACHING",
  "TASK_OVERDUE",
  "TASK_COMMENT",
  "TASK_STARTED",
  "TASK_DELIVERED",
  "WORKSPACE_INVITATION_ACCEPTED",
  "WORKSPACE_INVITATION_DECLINED",
  "WORKSPACE_INVITATION_RECEIVED",
  "VIDEO_VERSION_UPLOADED",
  "VIDEO_COMMENT_NEW",
  "VIDEO_REVIEW_APPROVED",
  "VIDEO_CHANGES_REQUESTED",
  "TASK_CLIENT_SUBMITTED",
  "COMMENT_ASSIGNED",
  "COMMENT_RESOLVED",
  "TASK_CLAIMED",
  "TASK_RETURNED",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** CAUTION: deliberately does NOT include emailSentAt/pushSentAt/metadata/userId — see backend NotificationResponse javadoc. */
export interface NotificationResponse {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  actorId: string | null;
  /** Set when the notification is about a Task — clicking it should open that task. */
  taskId: string | null;
  isRead: boolean;
  isArchived: boolean;
  createdAt: string;
}

/** Keyset-paginated — `nextCursor` is an opaque string, not an offset. `unreadCount` rides along so the bell doesn't need a second round-trip on open. */
export interface NotificationListResponse {
  items: NotificationResponse[];
  nextCursor: string | null;
  unreadCount: number;
}

export interface GetNotificationsParams {
  cursor?: string;
  limit?: number;
  unreadOnly?: boolean;
}

/** Free-text column server-side (see `EmailDigestMode.java`) — keep the four values in sync. */
export type EmailDigestMode = "REALTIME" | "HOURLY" | "DAILY" | "OFF";

export interface NotificationPreferenceResponse {
  emailEnabled: boolean;
  emailDigestMode: EmailDigestMode;
  /** Hour of day, 0-23. Both null means no quiet hours set. A start > end is valid — it wraps past midnight. */
  quietHoursStart: number | null;
  quietHoursEnd: number | null;
}

export interface UpdateNotificationPreferenceRequest {
  /** Every field is nullable server-side and means "leave unchanged" — omit whatever you're not touching. */
  emailEnabled?: boolean;
  emailDigestMode?: EmailDigestMode;
  quietHoursStart?: number;
  quietHoursEnd?: number;
  /** true clears both quiet-hours fields — sending it together with either field above is rejected server-side. */
  clearQuietHours?: boolean;
}

/**
 * Result of previewing an unsubscribe link (GET, no side effect). Deliberately doesn't
 * include email/userId — the endpoint is public and the token may have been forwarded.
 */
export interface NotificationUnsubscribePreviewResponse {
  emailEnabled: boolean;
}

// ─── Payroll (/api/v1/workspaces/{id}/payroll, /api/v1/profiles/{id}/bonus-config) ──

export interface PayrollLockStatusResponse {
  month: number;
  year: number;
  isLocked: boolean;
  lockedAt: string | null;
  lockedBy: string | null;
}

export interface MonthlyBonusResponse {
  id: string;
  userId: string;
  month: number;
  year: number;
  /** Top-N placement (1/2/3) this bonus was calculated for — not a letter rank. */
  rank: number;
  revenue: number;
  bonusPercent: number;
  bonusAmount: number;
  calculatedAt: string;
}

export interface PayrollEditorRow {
  userId: string;
  username: string;
  nickname: string | null;
  /** SUM(value) of this editor's completed tasks in the current cycle. */
  completedRevenue: number;
  /** SUM(value) of this editor's still-in-flight tasks in the current cycle. */
  pendingRevenue: number;
  totalPenalty: number;
  /**
   * Letter-rank grading is shadow mode server-side (D8) — always `"UNRANKED"`
   * today. Don't render it as a real rank until the backend says otherwise.
   */
  rank: string;
  /** null if this editor isn't in the current cycle's top-N bonus payout. */
  bonus: MonthlyBonusResponse | null;
  /** All four are null together — absence means UNPAID, not zero. */
  paidBaseSalary: number | null;
  paidBonus: number | null;
  paidTotalAmount: number | null;
  paymentStatus: string | null;
  paidAt: string | null;
}

/** One combined read replacing four separate round-trips — see `PayrollDataResponse` javadoc. */
export interface PayrollDataResponse {
  month: number;
  year: number;
  lockStatus: PayrollLockStatusResponse;
  editors: PayrollEditorRow[];
}

export interface PayrollResponse {
  id: string;
  userId: string;
  month: number;
  year: number;
  baseSalary: number;
  bonus: number;
  totalAmount: number;
  status: string;
  paidAt: string | null;
}

/**
 * `baseSalary`/`bonus`/`totalAmount` are figures the caller computes and
 * sends — nothing here sums `wageVND` server-side yet. `totalAmount` must
 * equal `baseSalary + bonus` or the server rejects it (`PAYROLL_AMOUNT_INVALID`).
 */
export interface ConfirmPaymentRequest {
  userId: string;
  baseSalary: number;
  bonus: number;
  totalAmount: number;
}

export interface BonusConfigResponse {
  id: string;
  profileId: string;
  top1Enabled: boolean;
  /** Percent of revenue, 0-100. */
  top1Percent: number;
  top2Enabled: boolean;
  top2Percent: number;
  top3Enabled: boolean;
  top3Percent: number;
}

/** PATCH is a full upsert — there's no partial-field update, send all six. */
export interface UpdateBonusConfigRequest {
  top1Enabled: boolean;
  top1Percent: number;
  top2Enabled: boolean;
  top2Percent: number;
  top3Enabled: boolean;
  top3Percent: number;
}

// ─── CRM · Clients (F15, /api/v1/workspaces/{id}/crm/clients) ──────────────

/** Native Postgres enum `ClientTier` — `standard` is lowercase in the DB, the other four are uppercase. */
export type ClientTier = "DIAMOND" | "GOLD" | "SILVER" | "WARNING" | "standard";

/** Plain-text column, not a DB enum. `MERGED` has no code path that sets it yet. */
export type ClientStatus = "ACTIVE" | "SOFT_DELETED" | "MERGED";

/**
 * `getClients` (ACTIVE-only) and `createClient`'s return shape.
 * `subsidiaries` is one level deep and only populated by `getClients` — always
 * `null` on a client returned from `createClient` or nested inside another
 * client's `subsidiaries`.
 */
export interface ClientResponse {
  id: number;
  name: string;
  parentId: number | null;
  status: ClientStatus;
  tier: ClientTier;
  inputQuality: number;
  paymentRating: number;
  depositBalance: number;
  subsidiaries: ClientResponse[] | null;
}

/** `getClients(name, parentId)` — `workspaceId` is scoped by the path, not the body. */
export interface CreateClientRequest {
  name: string;
  /** Omit/null for a root client; set to create a sub-client under that parent. */
  parentId?: number | null;
}

/** Flat (non-tree) row shape for the trash list — `getTrashedClients`. */
export interface ClientTrashResponse {
  id: number;
  name: string;
  parentId: number | null;
  status: ClientStatus;
  deletedAt: string;
  hardDeleteAfter: string;
}

/**
 * `restoreClient`'s result. Restoring a subtree can partially fail — a
 * descendant with a name collision (against a live ACTIVE sibling, or another
 * trashed sibling — both are dropped in that case) or whose parent got
 * skipped stays in the trash instead of failing the whole request.
 */
export interface RestoreClientResponse {
  /** Ids that actually moved to ACTIVE, in BFS order (root first). */
  restoredIds: number[];
  skipped: SkippedClient[];
}

export interface SkippedClient {
  id: number;
  name: string;
  reason: "DUPLICATE_NAME_WITH_ACTIVE" | "DUPLICATE_NAME_WITHIN_TRASH" | "PARENT_SKIPPED";
}

/**
 * Drag-and-drop "move to a new client" — reparents `clientId` (in the path)
 * under `parentId`, or, when `parentId` is `null`, promotes it to a root
 * client (the "make this the client" action on a sub-client). A non-null
 * destination must be an ACTIVE root client (no grandchildren allowed), and
 * the client being moved/promoted must not itself have children — both
 * rejected as `CRM_CLIENT_INVALID_MOVE_TARGET`.
 */
export interface MoveClientRequest {
  parentId: number | null;
}

/**
 * Drag-and-drop reorder of root clients. `orderedIds` must be exactly the
 * caller's current ACTIVE root client ids, reordered — a mismatched set is
 * rejected as `CRM_CLIENT_REORDER_MISMATCH` rather than partially applied.
 */
export interface ReorderClientsRequest {
  orderedIds: number[];
}

/** Renames `clientId` (in the path) — the only field this endpoint touches. */
export interface RenameClientRequest {
  name: string;
}
