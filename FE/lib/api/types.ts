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
  /** Editable through `PATCH /api/v1/users/me`; null when unset. */
  nickname: string | null;
  phoneNumber: string | null;
  /** Payout details, written together with the QR image (`POST /api/v1/users/me/payment-qr`). */
  paymentBankName: string | null;
  paymentAccountNum: string | null;
  paymentQrUrl: string | null;
  /** Set only on `GET /users/me` while a system admin is impersonating this user. */
  impersonator: ImpersonatorInfo | null;
  /**
   * V103 — the IANA zone deadline notices, e-mails and exports are written in; null = not set (the server then uses
   * Asia/Ho_Chi_Minh). Absent from servers before V103. The web syncs it to the browser's zone (lib/hooks/use-time-zone-sync).
   */
  timeZone?: string | null;
}

export interface ImpersonatorInfo {
  id: string;
  username: string;
  displayName: string | null;
}

/** `GET /api/v1/users/{username}` — public fields only. */
export interface UserPublicResponse {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
}

/**
 * `PATCH /api/v1/users/me`. Overwrites both fields — an omitted or empty one is
 * cleared. Nickname max 100 characters, phone max 30 (no format check).
 */
export interface UpdateMyProfileRequest {
  nickname: string;
  phoneNumber: string;
}

/**
 * V103 — `PATCH /api/v1/users/me` with only the zone: merged, so nickname and phone stay as they are. `""` clears it
 * (back to the server default), an IANA id sets it, anything else is 400.
 */
export interface UpdateMyTimeZoneRequest {
  timeZone: string;
}

/** `POST /api/v1/presence/heartbeat` accepts only these two; BUSY and OFFLINE are rejected. */
export type PresenceStatus = "ONLINE" | "AWAY";

/** The caller's dashboard widget panel layout, saved to their account (`/api/v1/users/me/dashboard-layout`). */
export interface DashboardLayoutResponse {
  /** Enabled widget ids in display order. `null` = never saved — use the default layout. `[]` = all turned off. */
  widgets: string[] | null;
  /** Widget id → "compact" | "expanded". Absent = "comfortable". */
  sizePresets: Record<string, string>;
  updatedAt: string | null;
}

/** Overwrites the whole layout. Widget ids: letter first, then letters/digits/`_`/`-`, max 64; at most 50. */
export interface SaveDashboardLayoutRequest {
  widgets: string[];
  sizePresets: Record<string, string>;
}

/** `POST /api/v1/users/me/password`. The password policy is enforced server-side (`PASSWORD_POLICY_VIOLATION`). */
export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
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
  /** The server's answer to "may I invite people into this agency?": read this, never the role. Only with `role`. */
  canInviteToAgency?: boolean;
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
  /** The requester — filled only by the pending list (`getPendingCrossTeamRequests`). */
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

/** `GET/PATCH /api/v1/profiles/{id}/settings`. Dates are zone-less LocalDateTime strings. */
export interface ProfileSettingsResponse {
  id: string;
  name: string;
  bannerUrl: string | null;
  logoUrl: string | null;
  /** `#rgb` or `#rrggbb`; null = the default colour. */
  portalAccent: string | null;
  /** Client portal appearance — defaults filled in (see PortalAppearance). */
  portalTheme: PortalTheme;
  portalShowProjectHeader: boolean;
  portalHeaderCollapsed: boolean;
  portalShowAgencyBranding: boolean;
  status: ProfileStatus;
  deletedAt: string | null;
  /** While in trash: the restore deadline. */
  hardDeleteAfter: string | null;
  createdAt: string;
  /** The caller's own role — only OWNER can change settings. */
  callerRole: ProfileRole;
}

/**
 * `PATCH /api/v1/profiles/{id}/settings`, OWNER only. Merges: omit a field to
 * keep it, send null to clear it. Name 1–50 characters (creating allows 100).
 * An invalid or empty `portalAccent` resets the colour rather than erroring.
 */
export interface UpdateProfileSettingsRequest {
  name?: string;
  bannerUrl?: string | null;
  logoUrl?: string | null;
  portalAccent?: string | null;
  /** null (or anything but LIGHT/DARK) resets to the default. */
  portalTheme?: PortalTheme | null;
  portalShowProjectHeader?: boolean | null;
  portalHeaderCollapsed?: boolean | null;
  portalShowAgencyBranding?: boolean | null;
}

/** `GET /api/v1/profiles/trash` — trashed teams the caller owns, newest deletion first. */
export interface ProfileTrashResponse {
  id: string;
  name: string;
  logoUrl: string | null;
  status: ProfileStatus;
  deletedAt: string;
  /** Restore deadline. Nothing purges the team after it — it just can't be restored. */
  hardDeleteAfter: string;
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
  /**
   * Legacy only: the month the workspace stood for before payroll periods (the migration named its first period after
   * it). Payroll no longer reads it — pay goes by `PayrollPeriod` — and Roll over is gone. `null` on newer workspaces.
   */
  cycleMonth: number | null;
  cycleYear: number | null;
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
  /** Joined through a task assignment: here they see only the tasks assigned to them, and no marketplace. */
  assignedOnly?: boolean;
}

export interface LandingResponse {
  /** Null if the user is not a member of any workspace in this profile yet. */
  workspaceId: string | null;
  role: WorkspaceRole | null;
}

// Roll over (POST /workspaces/{id}/rollover) was removed with payroll periods: no `RolloverResponse` any more.

export interface ChangeMemberRoleRequest {
  role: WorkspaceRole;
}

/** What a member had not been paid yet in one period (`status: "NONE"`, id and name null = their tasks without a period). */
export interface MemberUnpaidPayPeriod {
  periodId: string | null;
  periodName: string | null;
  status: PayrollPeriodStatus | "NONE";
  taskCount: number;
  /** null when the caller may not read payroll money (a workspace admin who isn't a team admin) — the count stays. */
  amountVnd: number | null;
}

/**
 * `GET /workspaces/{ws}/members/{userId}/unpaid-pay` — the pre-check before Remove member (workspace ADMIN+; 1117 when
 * not a member). Completed tasks not paid yet: OPEN periods (live), LOCKED/CLOSED periods without a PAID row (snapshot),
 * tasks without a period. Bonuses are not counted. Removing is never refused because of it: they stay payable.
 */
export interface MemberUnpaidPayResponse {
  userId: string;
  /** Show the warning only when true. */
  hasUnpaidPay: boolean;
  taskCount: number;
  /** null when the caller may not read payroll money (not a team admin, contract §4.6) — show the counts only. */
  amountVnd: number | null;
  /** Newest period first, the tasks without a period ("NONE") last. */
  periods: MemberUnpaidPayPeriod[];
}

/** `DELETE /workspaces/{ws}/members/{userId}` — the member was removed; `unpaidPay` is what they were still owed then. */
export interface RemoveMemberResponse {
  userId: string;
  removed: boolean;
  unpaidPay: MemberUnpaidPayResponse;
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

/** Into one folder, or into the agency (no folder: one appears when a task in it is assigned to them). */
export type InvitationScope = "FOLDER" | "AGENCY";

/** One person, by username or email, into the agency. Always as an Editor: no role to choose. */
export interface InviteToAgencyRequest {
  usernameOrEmail: string;
  /** Max 500 characters */
  message?: string;
}

export interface InviteToAgencyResponse {
  invitationId: string;
  /** A pending invite for them already existed: it was refreshed. */
  reinvite: boolean;
}

/** Someone in the agency but not in this folder: assigning them a task here adds them to it as Editor. */
export interface AssignableOutsiderResponse {
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

export interface WorkspaceInvitationResponse {
  id: string;
  /** Absent from an API that has no agency invitations yet: read it as FOLDER. */
  scope?: InvitationScope;
  /** Null on an agency invitation. */
  workspaceId: string | null;
  /** The agency. Set on agency invitations and on getMyPendingInvitations rows. */
  profileId?: string | null;
  invitedUserId: string;
  /** Only set by getInvitationHistory (ADMIN+) — null from getMyPendingInvitations. */
  invitedUsername: string | null;
  /** Only set by getInvitationHistory (ADMIN+) — null from getMyPendingInvitations. */
  invitedUserDisplayName: string | null;
  /** Only set by getInvitationHistory (ADMIN+) — null from getMyPendingInvitations. */
  invitedUserEmail: string | null;
  /** Only set by getMyPendingInvitations — what the invitee needs to answer (QA S6, BUG-S6-005). */
  workspaceName: string | null;
  /** The agency the invitation belongs to. Only set by getMyPendingInvitations. */
  profileName: string | null;
  /** Who sent it. Only set by getMyPendingInvitations. */
  invitedByName: string | null;
  role: WorkspaceRole;
  status: InvitationStatus;
  invitedById: string;
  message: string | null;
  expiresAt: string;
  respondedAt: string | null;
  createdAt: string;
}

export interface AcceptInvitationResponse {
  scope?: InvitationScope;
  /** Null after an agency invitation: joining the agency gives no folder. */
  workspaceId: string | null;
  workspaceName: string | null;
  profileId?: string | null;
  profileName?: string | null;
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

// ─── Audit log (/api/v1/profiles/{id}/audit-logs) ───────────────────────────

export interface AuditLogActorResponse {
  id: string;
  username: string;
  nickname: string | null;
}

export interface AuditLogResponse {
  /** A bigint, sent as a string. */
  id: string;
  workspaceId: string | null;
  profileId: string | null;
  /** Free-form `module.event`, e.g. `payroll.payment_confirmed` — the backend has no label for it. */
  action: string;
  targetType: string;
  targetId: string | null;
  /** Null for scheduled (system) actions. */
  actor: AuditLogActorResponse | null;
  /** JSON strings. Today `afterData` is only set — to `{"impersonatorId": …}` — when support acted as the user. */
  beforeData: string | null;
  afterData: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  /** Zone-less LocalDateTime. */
  createdAt: string;
}

/** Every filter matches one exact value. `size` is clamped to 1–100 server-side. */
export interface AuditLogQuery {
  action?: string;
  actorUserId?: string;
  /** Zone-less ISO datetimes, both inclusive, e.g. `2026-09-03T00:00:00`. */
  from?: string;
  to?: string;
  page?: number;
  size?: number;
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

/**
 * VX-D26 — what a task delivers. MEDIA: video, image or audio (uploaded, versioned, reviewed). DOCUMENT: script, brief
 * or text written in the app's editor. PARENT: one main deliverable whose outputs (variants) keep their own history.
 */
export type TaskKind = "MEDIA" | "DOCUMENT" | "PARENT";

/** B4r — who wrote a task's `productLink` (`Task.productLinkSource`, V69, exposed in V101). */
export type ProductLinkSource = "EDITOR" | "MANAGER" | "REVIEW_LINK";

/**
 * D13 — where a task's assignee or Manager was removed from (`task.dto.response.RemovedFrom`), read by the server from
 * membership as it is now: `AGENCY` no staff access to the folder's agency any more; `FOLDER` still on the agency's team,
 * but no longer a member of the task's folder. Removal never unassigns the task.
 */
export type RemovedFrom = "AGENCY" | "FOLDER";

/** Full Task detail — jobPriceUSD/profitVND are masked to `null` for non-admin callers. */
export interface TaskResponse {
  resourceItems?: import("./task-resources").TaskResourceItem[];
  propertySet?: string[] | null;
  propertySetOrigin?: "FULL" | "MINIMAL" | "CUSTOM" | null;
  id: string;
  title: string;
  /**
   * V103 — the due moment, ISO-8601 with `Z` (servers before V103: a zone-less Vietnam wall time, T00:00:00 = all day).
   * Read it through lib/deadline.ts, never `new Date(deadline)`.
   */
  deadline: string | null;
  /** V103 — the whole day `deadlineDate` in `deadlineTimeZone` (due at its last second). Absent before V103. */
  deadlineAllDay?: boolean;
  /** V103 — IANA zone of whoever set the deadline; null without one. */
  deadlineTimeZone?: string | null;
  /** V103 — the deadline's date in `deadlineTimeZone` ("yyyy-MM-dd"); for an all-day one, THE date picked. */
  deadlineDate?: string | null;
  value: number;
  status: string;
  type: string;
  /** VX-D26: what the task delivers — picked from "New task", fixed after creation. */
  kind: TaskKind;
  references: string | null;
  resources: string | null;
  notesVi: string | null;
  notesEn: string | null;
  fileLink: string | null;
  assigneeId: string | null;
  productLink: string | null;
  /**
   * B4r (V101) — who wrote `productLink`: `EDITOR` the editor's own submit by link (internal: Approve & send replaces
   * it with the review link), `MANAGER` typed by an Owner/Supervisor (kept by the send, shown to the client),
   * `REVIEW_LINK` the send wrote the task's /r/ link. Null = no link, or one saved before V69. Absent (undefined) from
   * servers before V101: read that as "not known".
   */
  productLinkSource?: ProductLinkSource | null;
  /**
   * B4r — the note of the task's latest submission; null when that submission had none. An automatic move into review
   * (C1/V1, V7, T3) and Confirm fix done are submissions without a note, so they clear it; it leaves with its editor
   * (reassign, unassign, return, claim). Absent from servers before V101.
   */
  submitNote?: string | null;
  /** B4r — when {@link submitNote} was written (server wall time, no offset); null with the note. */
  submitNoteAt?: string | null;
  /** B4r — who wrote {@link submitNote} (a user id); null with the note. */
  submitNoteById?: string | null;
  exchangeRate: number;
  jobPriceUSD: number | null;
  /** Always 0 today — no code path computes this yet (see F14 Finance & Invoice). */
  profitVND: number | null;
  wageVND: number;
  /** V63: billing currency and the client price in it (null for non-admins, like jobPriceUSD). */
  clientCurrency: string;
  clientPrice: number | null;
  /** V64: the editor's pay as agreed (masked like wageVND). */
  editorCurrency: string;
  editorAmount: number | null;
  projectFolderId?: string | null;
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
  /** Who assigned the task (rewritten by claim, return and unassign) — not the Manager. */
  assignedById: string | null;
  /**
   * QA VQ-16 — the task's Manager: picked on create (the creator when none is picked) or on the task. The server counts
   * them only while they are an active OWNER/ADMIN; null = none, and then (as for a Manager it no longer counts) the
   * manager notices go to whoever assigned the task, else to every owner and admin. Absent from servers older than V76.
   */
  managerId?: string | null;
  /**
   * D13 — `assigneeId` is set and that person has no member row in the task's folder now (removed from the folder, or
   * from the agency). The task stays theirs. Never null; same value for every caller. Absent from servers before D13:
   * read as false (behave as before).
   */
  assigneeRemoved?: boolean;
  /** D13 — where the assignee was removed from; null unless {@link assigneeRemoved}. */
  assigneeRemovedFrom?: RemovedFrom | null;
  /** D13 — the assignee's display name (else username), sent because the folder's member list no longer has them; null unless removed. */
  assigneeRemovedName?: string | null;
  /** D13 — the same test for `managerId`. Never null; absent from servers before D13. */
  managerRemoved?: boolean;
  /** D13 — null unless {@link managerRemoved}. */
  managerRemovedFrom?: RemovedFrom | null;
  /** D13 — null unless {@link managerRemoved}. */
  managerRemovedName?: string | null;
  /**
   * Payroll period round A — the period the task is paid (and later billed) in; null = "Tasks without a period". Not
   * money, never masked: editors see it too. Only workspace OWNER/ADMIN change it (`updateTask` / `setTaskPayrollPeriod`,
   * `bulkSetTaskPeriod`); its name is in the period list (`listPayrollPeriods`).
   */
  payrollPeriodId: string | null;
  clientFeedback: string | null;
  clientReview: string | null;
  clientReviewedAt: string | null;
  /** VX-R02 — the team opened client downloads for this task (only decides anything under the MANUAL policy). */
  clientDownloadGranted: boolean;
  createdAt: string;
  updatedAt: string;
  // Status automation v2 (spec §4, §9.6, §10): `overdue` is the server's answer (status Overdue, or — while switch C3
  // is on — a production/review task past its due time); never recompute it from the date. Review-group tasks keep
  // their status and only carry the flag. `deadlinePassed`: the due time is past, whatever the status or switch (AC26).
  /** TaskStatusCatalog group name of `status` (null for an unknown status). */
  statusGroup?: string | null;
  /** Whether `status` counts toward the editor's pending pay — false for Overdue on purpose. */
  pendingPay?: boolean | null;
  overdue?: boolean;
  deadlinePassed?: boolean;
  /**
   * Start gate (V102) — the caller is this task's assignee, its folder has "Require Start before editors see a task" on,
   * and the task isn't started yet: the server sent only the title, place, people, deadline and status, every content
   * field is empty, and the task's content requests answer 1550. Pressing Start opens it. Absent = false (older servers,
   * and everyone else).
   */
  contentLocked?: boolean;
}

/** Trimmed Task shape used by list endpoints. */
export interface TaskListItemResponse {
  notesEn?: string | null;
  notesVi?: string | null;
  fileLink?: string | null;
  resourceItems?: import("./task-resources").TaskResourceItem[];
  tags?: TagCategoryResponse[];
  rawResourceCount?: number;
  rawResourceLabel?: string | null;
  propertySet?: string[] | null;
  propertySetOrigin?: "FULL" | "MINIMAL" | "CUSTOM" | null;
  id: string;
  title: string;
  status: string;
  type: string;
  /** VX-D26: what the task delivers — picked from "New task", fixed after creation. */
  kind: TaskKind;
  /**
   * V103 — the due moment, ISO-8601 with `Z` (servers before V103: a zone-less Vietnam wall time, T00:00:00 = all day).
   * Read it through lib/deadline.ts, never `new Date(deadline)`.
   */
  deadline: string | null;
  /** V103 — the whole day `deadlineDate` in `deadlineTimeZone` (due at its last second). Absent before V103. */
  deadlineAllDay?: boolean;
  /** V103 — IANA zone of whoever set the deadline; null without one. */
  deadlineTimeZone?: string | null;
  /** V103 — the deadline's date in `deadlineTimeZone` ("yyyy-MM-dd"); for an all-day one, THE date picked. */
  deadlineDate?: string | null;
  assigneeId: string | null;
  /** QA VQ-16 — the task's Manager (see TaskResponse.managerId). */
  managerId?: string | null;
  /** D13 — same as TaskResponse.assigneeRemoved (absent from servers before D13: read as false). */
  assigneeRemoved?: boolean;
  /** D13 — same as TaskResponse.assigneeRemovedFrom; null unless `assigneeRemoved`. */
  assigneeRemovedFrom?: RemovedFrom | null;
  /** D13 — same as TaskResponse.assigneeRemovedName; null unless `assigneeRemoved`. */
  assigneeRemovedName?: string | null;
  /** D13 — same as TaskResponse.managerRemoved. */
  managerRemoved?: boolean;
  /** D13 — null unless `managerRemoved`. */
  managerRemovedFrom?: RemovedFrom | null;
  /** D13 — null unless `managerRemoved`. */
  managerRemovedName?: string | null;
  clientId: number | null;
  /** The project subfolder this task is filed in (Velox Folders view); null = the project's top level. */
  projectFolderId: string | null;
  workspaceId: string;
  /** Payroll period round A — the task's period; null = none (see TaskResponse.payrollPeriodId). */
  payrollPeriodId: string | null;
  /** The period's current name — filled on the workspace lists (tasks, cancelled, search), null on the marketplace list. */
  payrollPeriodName: string | null;
  jobPriceUSD: number | null;
  profitVND: number | null;
  /** The editor's pay (VND); null unless the caller is an admin or this task's assignee. */
  wageVND: number | null;
  /** V63: the currency the client is billed in, the price in it (admin-only, like jobPriceUSD), VND per US dollar. */
  clientCurrency: string;
  clientPrice: number | null;
  exchangeRate: number | null;
  /** V64: the editor's pay as agreed — its currency and amount (null unless admin or this task's editor). */
  editorCurrency: string;
  editorAmount: number | null;
  isArchived: boolean;
  version: number;
  /** The RAW link parsed out of `Task.resources`; null when none is set. */
  rawFootageUrl: string | null;
  createdAt: string;
  updatedAt: string;
  /**
   * The client's request for changes is still open (TaskResponse.clientReview = CHANGES) — holds guided Submit back.
   * Only this flag: the raw client mark never comes with a list item.
   */
  clientChangesOpen?: boolean;
  /**
   * B1 — the client's current mark is APPROVED (portal or /r/). Never true together with `clientChangesOpen`. A client's
   * approval never moves the task, and the flag stays true once the task is Completed, so read it with `status`; a new
   * send or a new cut while the client holds the link resets it. Absent from servers before B1 (V101): "not known".
   */
  clientApproved?: boolean;
  // Status automation v2 — same meaning as on TaskResponse; `overdue` is the server's answer, never the date here.
  statusGroup?: string | null;
  pendingPay?: boolean | null;
  overdue?: boolean;
  deadlinePassed?: boolean;
  /** Start gate — same meaning as TaskResponse.contentLocked: the row stays, its content fields come empty. */
  contentLocked?: boolean;
}

/**
 * The task's resource links by subfield — packed by the server into `resources` (RAW | BROLL | SUBMISSION) and
 * `references` (REF | SCRIPT). A missing subfield is left alone; a string sets it. Shared by create, the batch rows and
 * POST /tasks/bulk/update.
 */
export interface BulkTaskLinks {
  linkRaw?: string;
  linkBroll?: string;
  submissionFolder?: string;
  referenceLink?: string;
  scriptLink?: string;
}

export interface CreateTaskRequest {
  resourceItems?: import("./task-resources").ResourceInput[];
  propertySet?: "FULL" | "MINIMAL" | string[];
  title: string;
  clientId?: number;
  assigneeId?: string;
  /** QA VQ-16 — an active OWNER/ADMIN of the workspace (else 1595); absent or blank = the creator ([ADD-11] a). */
  managerId?: string;
  /**
   * Payroll period round A — an OPEN period of this workspace (else 1603 unknown / 1604 not open; in a batch with
   * `skipInvalid` the row is skipped with the server's message). Absent or blank = the workspace's newest OPEN period
   * (`defaultPeriodId` of the period list); no OPEN period = the task is created without one.
   */
  payrollPeriodId?: string;
  /** One of the contract's forms (lib/deadline.ts `deadlinePayload`): an instant with its offset, or legacy zone-less. */
  deadline?: string;
  /** V103 — an all-day deadline by its date ("yyyy-MM-dd"), instead of `deadline`. */
  deadlineDate?: string;
  deadlineAllDay?: boolean;
  /** V103 — IANA zone the deadline was picked in (the browser's). */
  deadlineTimeZone?: string;
  type?: string;
  kind?: TaskKind;
  value?: number;
  jobPriceUSD?: number;
  wageVND?: number;
  exchangeRate?: number;
  /**
   * The client price and the editor pay in their own billing currencies (VND, USD, AUD, CAD, SGD, HKD, NZD, EUR, GBP or
   * CNY; else 1511) — the fields of `UpdateTaskPricingRequest`, converted by the server at its current rate as the
   * Pricing cell's are. Never with jobPriceUSD/wageVND/value/exchangeRate (the server refuses the mix). Absent currency =
   * USD (client) / VND (editor), absent amount = 0.
   */
  clientCurrency?: string;
  clientPrice?: number;
  editorCurrency?: string;
  editorAmount?: number;
  references?: string;
  resources?: string;
  notesVi?: string;
  notesEn?: string;
  // No fileLink: the Delivery folder is empty at creation ([ADD-02] b) and the server ignores one sent here. A form's
  // "Submission" goes in `links.submissionFolder`.
  collectFilesLink?: string;
  /** QA VQ-16 — written inside the create transaction, so a task never exists without the links it was sent with. */
  links?: BulkTaskLinks;
  /**
   * Video review R1 (V08) — the project subfolder the task is created in, filed inside the create (1363 unknown folder,
   * 1366 another project's: nothing is created). Absent = the project's top level.
   */
  projectFolderId?: string;
}

/** What "Duplicate task" copies from the source; each key is one checkbox of the dialog. */
export interface DuplicateTaskInclude {
  notes: boolean;
  /** The task's URL resources (raw footage, B-roll, references, script, …). */
  links: boolean;
  /** Uploaded files and library items attached as resources. */
  files: boolean;
  tags: boolean;
  /** The property set and the custom column values. */
  properties: boolean;
  type: boolean;
  deadline: boolean;
  manager: boolean;
  assignee: boolean;
  /** Needs Money access over the project (else 1615 VIEW_NOT_PERMITTED). */
  clientPrice: boolean;
  /** Needs Money access over the project (else 1615 VIEW_NOT_PERMITTED). */
  editorPay: boolean;
  payrollPeriod: boolean;
  /** A DOCUMENT task's document body. */
  document: boolean;
}

/**
 * `POST /api/v1/workspaces/{id}/tasks/{taskId}/duplicate` — a new task like the source, in its project, sub-folder and
 * kind. Status, versions, comments, feedback, history, payments and a parent's subtasks are never copied. Absent
 * `include` = everything but the assignee. One `idempotencyKey` per attempt: a retried send returns the same copy.
 */
export interface DuplicateTaskRequest {
  title?: string;
  include?: DuplicateTaskInclude;
  idempotencyKey?: string;
}

/** `PATCH /api/v1/tasks/{taskId}/pricing` — the server converts `clientPrice` at its own rate. */
export interface UpdateTaskPricingRequest {
  /** Omitted fields keep each task's stored value, including values hidden from the caller. */
  clientCurrency?: string;
  clientPrice?: number;
  editorCurrency?: string;
  editorAmount?: number;
  version: number;
}

/** `GET /api/v1/exchange-rates` — VND per unit of each billing currency. `live` is false on the fallback table. */
export interface ExchangeRates {
  rates: { code: string; name: string; symbol: string; vnd: number }[];
  asOf: string;
  live: boolean;
}

/** QA VQ-16 — a batch row takes exactly the single request's fields (one server mapper, TaskCreateMapper, for both). */
export type CreateTaskBatchRow = CreateTaskRequest;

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
  /** null or absent keeps the deadline — removing it takes `clearDeadline`. An instant with its offset, or legacy zone-less. */
  deadline?: string | null;
  /** V103 — an all-day deadline by its date ("yyyy-MM-dd"), instead of `deadline`. */
  deadlineDate?: string;
  deadlineAllDay?: boolean;
  /** V103 — IANA zone the deadline was picked in (the browser's). */
  deadlineTimeZone?: string;
  clearDeadline?: boolean;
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
  /**
   * QA VQ-16 — absent or null keeps the Manager, "" clears it, an id sets it (an active OWNER/ADMIN, else 1595; only
   * checked when it changes).
   */
  managerId?: string | null;
  /**
   * Payroll period round A — workspace OWNER/ADMIN only (an editor gets 1126). Absent or null keeps the period; an id
   * moves the task there: it must be an OPEN period of the task's workspace (1603 / 1604) and the task's current period
   * must be OPEN or none (1604). The same id as now is a no-op. "" never clears a period (400). Only this field (+
   * version) = one version step; with other fields too the version goes up by 2 — use the response's `version`.
   */
  payrollPeriodId?: string | null;
  version: number;
}

export interface UpdateTaskStatusRequest {
  status: string;
  notes?: string;
  productLink?: string;
  version: number;
  /** Spec v2 §14: which control made the change (only the history row differs). Omitted = MENU. */
  via?: TaskStatusChangeVia;
}

export interface AssignTaskRequest {
  assigneeId: string;
  version: number;
}

/** One row of a bulk request — `version` is the optimistic-lock version the caller last saw. */
export interface BulkTaskItem {
  taskId: string;
  version: number;
}

/** POST /tasks/bulk/status — "Đã huỷ" is bulk cancel (restorable per task). Max 200 items. */
export interface BulkTaskStatusRequest {
  items: BulkTaskItem[];
  status: TaskStatusValue;
  notes?: string;
}

/** POST /tasks/bulk/assign — `assigneeId: null` returns the tasks to the marketplace. Max 200 items. */
export interface BulkTaskAssignRequest {
  items: BulkTaskItem[];
  assigneeId: string | null;
}

/** Files tasks into a project folder; `projectFolderId` null = back to the project's top level. */
export interface BulkTaskFolderRequest {
  items: BulkTaskItem[];
  projectFolderId: string | null;
}

/**
 * POST /tasks/bulk/period — "Move to period" (bulk bar) and "Assign period" (Salary page, tasks without a period).
 * 1..200 distinct items; `payrollPeriodId` required (a period is never cleared). Each row goes through the single-task
 * rules: row codes 1603, 1604, 1128, 1125, 400. Workspace OWNER/ADMIN (1103 for the whole request otherwise).
 */
export interface BulkTaskPeriodRequest {
  items: BulkTaskItem[];
  payrollPeriodId: string;
}

/** A Velox project subfolder — groups a project's tasks; not a Storage folder (holds no files). */
export interface ProjectFolderResponse {
  resourceMode?: "PENDING" | "INDEPENDENT";
  activatedAt?: string | null;
  id: string;
  clientId: number;
  name: string;
  sortOrder: number;
  /** Live tasks filed here (cancelled and archived ones don't count). */
  taskCount: number;
  /** The later of the folder's own change and its newest task change. */
  updatedAt: string;
  createdAt: string;
}

/**
 * POST /tasks/bulk/update — null/omitted fields are left alone. `links` edits single subfields of the packed
 * `resources`/`references` columns, so setting `linkRaw` keeps each task's B-roll/submission links intact.
 */
export interface BulkTaskUpdateRequest {
  items: BulkTaskItem[];
  /** One deadline for every selected task (lib/deadline.ts `deadlinePayload`). Omitted, each task keeps its own. */
  deadline?: string;
  /** V103 — an all-day deadline by its date, instead of `deadline`. */
  deadlineDate?: string;
  deadlineAllDay?: boolean;
  deadlineTimeZone?: string;
  links?: BulkTaskLinks;
}

/** Velox task row — outputs/version/poster from the review side. Tasks with no outputs are absent. */
export interface TaskMediaSummaryResponse {
  taskId: string;
  outputCount: number;
  latestVersion: number | null;
  /** Pair with `thumbnailToken` for a signed Mux poster; both null unless an output is a READY video. */
  playbackId: string | null;
  thumbnailToken: string | null;
  /** Length of the poster video; null when there's no poster or the pipeline didn't measure it. */
  durationMs: number | null;
  /** Unresolved top-level review comments across the outputs' current versions. */
  openFeedbackCount: number;
  /**
   * B6 — open threads on every live version of every live output (unresolved, not deleted, top-level; internal and
   * client alike); a trashed version or output never counts. Absent from servers before B6: fall back to
   * `openFeedbackCount`.
   */
  openFeedbackAllVersions?: number;
  /** Every live output (asset), oldest first — separate deliverables, not older cuts. */
  outputs: TaskMediaOutput[];
}

export interface TaskMediaOutput {
  assetId: string;
  name: string;
  mediaKind: string | null;
  /** Null while the first upload has no version yet. */
  versionNumber: number | null;
  playbackId: string | null;
  thumbnailToken: string | null;
  durationMs: number | null;
  openFeedbackCount: number;
  /** B6 — the same count as the task row's `openFeedbackAllVersions`, for this output. Absent before B6. */
  openFeedbackAllVersions?: number;
  /**
   * VX-E10 — the output's own saved decisions, read fresh on every load: the team's (`statusId`, "Hoàn tất" = approved)
   * and the client's verdict on the current version (`reviewState`). Null before a first version.
   */
  statusId?: string | null;
  reviewState?: ReviewState | null;
  /** VX-E10 — current version's frame size ("16:9" / "9:16"); null when not measured. */
  width?: number | null;
  height?: number | null;
  /**
   * VX-E11 — when the team approved the current version (its latest team decision on it was an approval). Survives the
   * move to the client, which clears `statusId` so the client decides afresh.
   */
  teamApprovedAt?: string | null;
}

/**
 * VX-E10 — a project's progress with its formula: every live task counts once (cancelled don't); a completed task
 * counts 1; a parent not yet completed counts the share of its outputs the client approved; anything else 0.
 * `percent` = round(100 × doneUnits / taskCount).
 */
export interface ProjectProgressResponse {
  percent: number;
  doneUnits: number;
  taskCount: number;
  completedTasks: number;
  /**
   * VX-NAV-PROJECT-CREATE - the automatic period: earliest and latest deadline among this project's live tasks.
   * Both null when no task has a deadline. A project with its own `startDate`/`endDate` uses those instead.
   */
  firstDeadline: string | null;
  lastDeadline: string | null;
  parents: { taskId: string; title: string; approvedOutputs: number; outputs: number }[];
}

/**
 * VX-R10 — the project's access check. Every answer is the server's own guard talking: the capability, the verdict and
 * the branch of the rule that decided it. The per-task answers come back `NEEDS_TASK` until a task is chosen, because
 * the rules they describe turn on the task (its editor, and whether it has been with the client).
 */
export type ProjectAccessCapability =
  | "OPEN_PROJECT"
  | "EDIT_PROJECT"
  | "CREATE_TASK"
  | "MOVE_TASK"
  | "SEND_TO_CLIENT"
  | "CLIENT_LINK";

export type ProjectAccessVerdict = "ALLOWED" | "DENIED" | "NEEDS_TASK";

export interface ProjectAccessResponse {
  clientId: number;
  /** The task the per-task answers were computed for, or null. */
  taskId: string | null;
  taskTitle: string | null;
  taskAssigneeId: string | null;
  /** The workspace review settings two of the answers turn on (Agency settings -> Team permissions). */
  extendedEditorPermissions: boolean;
  supervisorReviewEveryRound: boolean;
  /** Whether the chosen task has ever been with the client. */
  taskSentToClientBefore: boolean;
  members: {
    userId: string;
    workspaceRole: WorkspaceRole;
    /** Their agency role, or null when they have no agency access row. */
    profileRole: ProfileRole | null;
    answers: { capability: ProjectAccessCapability; verdict: ProjectAccessVerdict; reason: string }[];
  }[];
}

/**
 * VX-TASK-COLUMN-MENU-001 — the six kinds of custom column a project's task list can have. Fixed at creation: a
 * column that changed type would reinterpret every value already under it.
 */
export type TaskColumnType = "TEXT" | "NUMBER" | "DATE" | "LINK" | "SELECT" | "CHECKBOX";

export interface TaskColumnView {
  id: string;
  clientId: number;
  name: string;
  type: TaskColumnType;
  /** SELECT only; empty for every other type. */
  options: string[];
  sortOrder: number;
}

/** A column's value on one task, in the canonical shape of its type (digits, yyyy-MM-dd, true/false, an option, a URL). */
export interface TaskColumnValueView {
  columnId: string;
  taskId: string;
  value: string;
}

/** A project's custom columns and every value under them — one read, so the list never draws a column blind. */
export interface TaskColumnsResponse {
  columns: TaskColumnView[];
  values: TaskColumnValueView[];
}

export interface CreateTaskColumnRequest {
  /** 1–40 characters, unique in the project. */
  name: string;
  type: TaskColumnType;
  /** SELECT only: 1–20 choices, 40 characters each. */
  options?: string[];
}

/** Every bulk route's result, one row per requested task in request order. */
export interface TaskBulkResultResponse {
  requested: number;
  succeeded: number;
  failed: number;
  results: {
    taskId: string;
    ok: boolean;
    /** The task's new version when `ok`. */
    version: number | null;
    code: number | null;
    message: string | null;
  }[];
}

export interface GetTasksParams {
  status?: string;
  assigneeId?: string;
  /** One project (client); a root client includes its sub-clients' tasks. */
  clientId?: number;
  /** VX-D27 — any of these people; "UNASSIGNED" adds tasks nobody holds. */
  assigneeIds?: string[];
  /** VX-D27 — any of these task kinds. */
  kinds?: TaskKind[];
  /**
   * Payroll period round A — a period id (an unknown/foreign id matches nothing, no error) or `"none"` (the tasks
   * without a period, `PAYROLL_PERIOD_NONE`). Absent = any period. Editors keep it on their own tasks.
   */
  periodId?: string;
  /**
   * Video review R1 (V08) — only the tasks filed in this project subfolder (filtered on the server, so List and Kanban of a
   * subfolder show exactly its tasks). An unknown/foreign id matches nothing. Editors keep it on their own tasks.
   */
  projectFolderId?: string;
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

/** PDF (VX-E07): a document reviewed page by page — ready on upload, comments carry a page instead of a timecode. */
export type ReviewMediaKind = "IMAGE" | "VIDEO" | "PDF";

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
  /** The cut's own status (a task status string), or `null` when none is set. "Hoàn tất" is what confirm-complete needs. */
  statusId: string | null;
  /** Send back as `expectedRowVersion` when changing `statusId`. */
  rowVersion: number;
  /** Whether you may Approve & send this cut to the client — admins, or the assignee when the workspace allows it. */
  callerCanSendToClient: boolean;
  /**
   * The head Approve & send sends — send it back as `expectedVersionId`. The asset's newest READY version; null before
   * any version is ready.
   */
  headVersionId?: string | null;
  headVersionNumber?: number | null;
  /**
   * T2 "Reopen after new feedback" — when the task reopens for changes by itself if the client adds nothing more: the
   * server's own time (with its zone), the same one the client's page shows and the job acts on. Null when T2 isn't in
   * effect or nothing is waiting. Task-level: the same on every output of the task.
   */
  reopensAt?: string | null;
}

export interface InitiateUploadRequest {
  workspaceId: string;
  /** Task-scoped upload only (initiateTaskUpload) — omit for a plain library upload. */
  taskId?: string;
  /** Library upload: the folder to put a new file in (omit = the workspace root). Never together with `assetId`. */
  folderId?: string;
  /**
   * Library upload: the file to add a version to. Task upload (video-review R6): the task's own output — "New version"
   * on the review page, whatever the new file is called.
   */
  assetId?: string;
  /** Video-review R6: said, never guessed — NEW_ASSET never stacks by name, NEW_VERSION needs `assetId`. */
  intent?: ReviewUploadIntent;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export type ReviewUploadIntent = "NEW_ASSET" | "NEW_VERSION";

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

/** Short-lived (15 min) signed GET URL to an IMAGE version's original on R2 — videos go through the playback ticket instead. */
export interface SignedUrlResponse {
  versionId: string;
  fileName: string;
  mimeType: string;
  url: string;
  expiresAt: string;
}

// ─── Review file explorer (/api/v1/review/tree, /folders, /items, /trash) ───

export type ReviewItemType = "FOLDER" | "ASSET";

export interface ReviewTreeNode {
  id: string;
  /** `null` only for the workspace root folder. */
  parentId: string | null;
  name: string;
  hasChildren: boolean;
  /** The caller may upload and add subfolders here: always for admins, for an editor only inside their own folders. */
  writable: boolean;
}

/** Every live folder of the workspace, root included, sorted by name. Empty until the workspace's first upload/folder. */
export interface ReviewTreeResponse {
  folders: ReviewTreeNode[];
}

export interface ReviewFolderPreviewTile {
  kind: ReviewMediaKind;
  /** Only for READY videos — pair with `thumbnailToken` to build a Mux thumbnail URL. */
  playbackId: string | null;
  thumbnailToken: string | null;
}

export interface ReviewFolderResponse {
  id: string;
  workspaceId: string;
  parentId: string | null;
  name: string;
  /** AUTO = system-made (root, task folders), MANUAL = user-made. */
  origin: "AUTO" | "MANUAL";
  taskId: string | null;
  /** Live subfolders + live assets directly inside. */
  itemCount: number;
  /** Live bytes of the whole subtree. */
  totalBytes: number;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  rowVersion: number;
  /** Only on children listings; `null` = plain folder icon. */
  preview: { tiles: ReviewFolderPreviewTile[]; more: number } | null;
}

export interface ReviewFolderCrumb {
  id: string;
  name: string;
  deleted: boolean;
}

export interface ReviewFolderDetailResponse {
  folder: ReviewFolderResponse;
  /** Ancestors from the root down, NOT including the folder itself. */
  breadcrumb: ReviewFolderCrumb[];
}

export interface ReviewExplorerAssetVersion {
  id: string;
  versionNumber: number | null;
  fileName: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  pipelineStatus: ReviewPipelineStatus | null;
  reviewState: ReviewState | null;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  uploaderId: string | null;
  commentCount: number | null;
  readyAt: string | null;
  playbackId: string | null;
  thumbnailToken: string | null;
}

export interface ReviewExplorerAssetResponse {
  id: string;
  workspaceId: string;
  folderId: string;
  taskId: string | null;
  clientId: string | null;
  mediaKind: ReviewMediaKind;
  name: string;
  statusId: string | null;
  currentVersionId: string | null;
  versionCount: number;
  commentCountTotal: number;
  createdById: string;
  createdAt: string;
  /** Send back as `expectedRowVersion` when moving. */
  rowVersion: number;
  currentVersion: ReviewExplorerAssetVersion | null;
}

export type ReviewChildrenSort =
  | "name"
  | "createdAt"
  | "status"
  | "duration"
  | "sizeBytes"
  | "uploader"
  | "commentCount";

export interface GetReviewFolderChildrenParams {
  /** Required when `folderId` is `"root"`. */
  workspaceId?: string;
  sort?: ReviewChildrenSort;
  dir?: "asc" | "desc";
  cursor?: string;
  /** 1–200, backend default 60. */
  limit?: number;
}

export interface ReviewFolderChildrenResponse {
  /** First page only (no cursor); later pages return an empty list. */
  folders: ReviewFolderResponse[];
  assets: ReviewExplorerAssetResponse[];
  summary: { folderCount: number; assetCount: number; totalBytes: number };
  /** `null` = no more asset pages. */
  nextCursor: string | null;
}

export interface CreateReviewFolderRequest {
  workspaceId: string;
  /** Omit for the workspace root. */
  parentId?: string;
  name: string;
}

export interface RenameReviewFolderRequest {
  name: string;
  expectedRowVersion?: number;
}

export interface ReviewItemRefInput {
  type: ReviewItemType;
  id: string;
}

export interface MoveReviewItemsRequest {
  workspaceId: string;
  /** Omit to move to the workspace root. */
  targetFolderId?: string;
  items: (ReviewItemRefInput & { expectedRowVersion?: number })[];
}

export interface MoveReviewItemsResponse {
  moved: { type: ReviewItemType; id: string; rowVersion: number }[];
}

export interface GroupReviewItemsRequest {
  workspaceId: string;
  /** 2–200 assets, all in the same folder. */
  assetIds: string[];
  /** Required in practice — the backend rejects a missing name (1315). A clash gets " (n)" appended. */
  name: string;
}

export interface GroupReviewItemsResponse {
  folderId: string;
  folder: ReviewFolderResponse;
}

export interface UngroupReviewFolderResponse {
  movedAssetIds: string[];
  parentId: string;
}

/** Build a folder tree in one go. `paths` are like "Shoot/Day 1"; every prefix is created too. Max 250 paths. */
export interface CreateReviewFolderBatchRequest {
  workspaceId: string;
  /** Omit for the workspace root. */
  parentId?: string;
  paths: string[];
}

/** `map`: each path as sent (segments trimmed, empty ones dropped) and all its prefixes → folder id. Same-named folders are reused. */
export interface CreateReviewFolderBatchResponse {
  parentId: string;
  map: Record<string, string>;
  created: number;
}

export interface ReviewAssetVersionItem {
  id: string;
  versionNumber: number;
  fileName: string;
  mimeType: string;
  sizeBytes: number | null;
  pipelineStatus: ReviewPipelineStatus;
  reviewState: ReviewState;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  /** Video-review R6: the frame rate Mux reported (null until READY, and for images/PDFs). */
  fpsNumerator?: number | null;
  fpsDenominator?: number | null;
  uploaderId: string | null;
  commentCount: number | null;
  createdAt: string;
  readyAt: string | null;
  /** The asset's head version. */
  current: boolean;
  playbackId: string | null;
  thumbnailToken: string | null;
}

/** Every live version of an asset, newest first. */
export interface ReviewAssetVersionsResponse {
  asset: ReviewExplorerAssetResponse;
  versions: ReviewAssetVersionItem[];
}

/** `asset` is the new file holding the split-off version; `sourceAsset` is the original afterwards. */
export interface DetachReviewVersionResponse {
  asset: ReviewExplorerAssetResponse;
  sourceAsset: ReviewExplorerAssetResponse;
}

export interface StackReviewAssetsResponse {
  asset: ReviewExplorerAssetResponse;
  mergedVersionIds: string[];
}

export interface CopyReviewItemsRequest {
  workspaceId: string;
  /** Omit to copy into the workspace root. */
  targetFolderId?: string;
  items: ReviewItemRefInput[];
}

/** `skippedAssetIds`: files not copied because their current version hasn't finished processing. */
export interface CopyReviewItemsResponse {
  copied: { type: ReviewItemType; sourceId: string; newId: string }[];
  skippedAssetIds: string[];
}

export interface ReviewFolderManifestFile {
  versionId: string;
  assetId: string;
  /** Path below the requested folder, "/"-separated, already made safe for file systems. */
  relPath: string;
  sizeBytes: number | null;
  mimeType: string;
  /** Signed download link, valid until the manifest's `expiresAt` (15 minutes). */
  url: string;
}

/** Every finished file in a folder's subtree, as download links. Max 1000 files. */
export interface ReviewFolderManifestResponse {
  folderId: string | null;
  folderName: string | null;
  fileCount: number;
  totalBytes: number;
  expiresAt: string;
  files: ReviewFolderManifestFile[];
}

export interface DeleteReviewItemsRequest {
  workspaceId: string;
  items: ReviewItemRefInput[];
}

export interface DeleteReviewItemsResponse {
  deleteBatchId: string;
  folders: number;
  assets: number;
  versions: number;
}

/** Restoring any item restores its whole delete batch. */
export type RestoreReviewItemsRequest = DeleteReviewItemsRequest;

export interface ReviewItemRef {
  type: ReviewItemType;
  id: string;
  name: string;
}

export interface RestoreReviewItemsResponse {
  restored: ReviewItemRef[];
  /** Items whose parent is still trashed land in the root instead. */
  movedToRoot: ReviewItemRef[];
  versions: number;
}

export interface ReviewTrashItemResponse {
  type: ReviewItemType;
  id: string;
  name: string;
  parentId: string | null;
  parentAlive: boolean;
  path: string | null;
  deletedAt: string;
  deletedById: string | null;
  deleteBatchId: string;
}

export interface ReviewTrashListResponse {
  items: ReviewTrashItemResponse[];
  nextCursor: string | null;
}

export interface CreateReviewCommentRequest {
  /** Optional when the comment has attachments (or a drawing) — at least one of the three is required. */
  body?: string;
  /** Anchor point on the timeline (ms). Omit for a general, unpinned comment. */
  timecodeMs?: number;
  /** Only valid together with `timecodeMs`. */
  durationMs?: number;
  /** VX-E07 — the PDF page (from 1) a root comment and its drawing are on. PDF versions only, never with a timecode. */
  pageNumber?: number;
  annotation?: unknown;
  /** Reply to another comment. Omit for a root comment. */
  parentId?: string;
  /** Up to 6 images already PUT to storage via `initiateReviewCommentAttachment`. */
  attachments?: ReviewCommentAttachmentInput[];
}

/** An image on a review comment. `url` is an app path that redirects to a short-lived storage link — see `reviewAttachmentSrc`. */
export interface ReviewCommentAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number | null;
  width: number | null;
  height: number | null;
  url: string;
}

/** One emoji on a comment, grouped: how many people used it and whether you did. */
export interface ReviewCommentReaction {
  emoji: string;
  count: number;
  reactedByMe: boolean;
}

/** An uploaded image to attach. `fileName`/`mimeType` must match what was given to initiate. */
export interface ReviewCommentAttachmentInput {
  attachmentId: string;
  fileName: string;
  mimeType: string;
  width?: number;
  height?: number;
}

export interface InitiateReviewCommentAttachmentRequest {
  workspaceId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

/** PUT the file to `putUrl` with `Content-Type: mimeType` (the normalized type), then attach it by `attachmentId`. */
export interface InitiateReviewCommentAttachmentResponse {
  attachmentId: string;
  putUrl: string;
  mimeType: string;
  expiresAt: string;
}

/** `removed` counts the comment plus any replies deleted with it. */
export interface ReviewCommentDeleteResponse {
  id: string;
  removed: number;
}

export interface ReviewAssetStatusResponse {
  id: string;
  statusId: string | null;
  rowVersion: number;
  /**
   * VX-E06 — set when the workspace's "advance parent" rule looked at this approval: SENT (the parent went to the
   * client; output decisions were cleared), NEEDS_SENDER (every output approved, but the caller may not send),
   * OUTPUTS_PENDING (other outputs still need approval).
   */
  parentAdvance?: "SENT" | "NEEDS_SENDER" | "OUTPUTS_PENDING" | "SKIPPED" | null;
}

/** `type` of a {@link ReviewStatusHistoryEntry} that is a row of the task's status history (spec §14). */
export const REVIEW_HISTORY_TASK_STATUS = "TASK_STATUS";

/**
 * `GET /api/v1/review/assets/{assetId}/status-history` — a line of a cut's history in the player, oldest first. Two kinds:
 * - `type === "TASK_STATUS"`: a row of the TASK's status history for this cut (or task-level, tied to no cut), with every
 *   field of {@link TaskStatusHistoryResponse} — format it with `formatStatusHistoryRow`.
 * - any other `type` (TASK_SENT_TO_CLIENT, GUEST_DECISION_APPROVED, GUEST_DECISION_CHANGES_REQUESTED,
 *   ASSET_STATUS_CHANGED, TASK_COMPLETED_FROM_ASSET): the cut's own activity. Actor and version fields are set; the
 *   automation fields (`outcome`, `skipReason`, `trigger`, `switchCode`, `reason`) are null. `fromStatus`/`toStatus` are
 *   the cut's status when the activity has one.
 * Staff only. `actorEmail` (a client's) reaches admins only.
 */
export interface ReviewStatusHistoryEntry {
  id: string;
  type: string;
  taskId?: string | null;
  assetId?: string | null;
  versionId: string | null;
  versionNumber?: number | null;
  fromStatus?: string | null;
  toStatus?: string | null;
  outcome?: TaskStatusHistoryOutcome | string | null;
  skipReason?: TaskStatusHistorySkipReason | string | null;
  trigger?: TaskStatusHistoryTrigger | string | null;
  switchCode?: TaskStatusHistorySwitchCode | string | null;
  actorType?: TaskStatusHistoryActorType | string | null;
  actorUserId: string | null;
  actorName?: string | null;
  actorEmail?: string | null;
  reason?: string | null;
  guestName: string | null;
  meta: { fromStatus?: string | null; toStatus?: string | null } | null;
  createdAt: string;
}

export interface ReviewCommentResponse {
  id: string;
  versionId: string;
  parentId: string | null;
  /** `null` for a comment that's only images or a drawing. */
  body: string | null;
  timecodeMs: number | null;
  durationMs: number | null;
  /** VX-E07 — the PDF page (from 1); null on video and image comments. */
  pageNumber?: number | null;
  annotation: unknown;
  internal: boolean;
  authorId: string | null;
  guestName: string | null;
  resolvedAt: string | null;
  resolvedById: string | null;
  editedAt: string | null;
  createdAt: string;
  /** Always present; empty when there are none. */
  attachments: ReviewCommentAttachment[];
  reactions: ReviewCommentReaction[];
  /** Written by the viewer — the staff member's own comment, or (on a review link) this guest session's. */
  mine?: boolean;
  /** Only on the response to a client's new comment on /r/: the T2 time this comment restarted. */
  reopensAt?: string | null;
}

/**
 * B2 (V101) — one note the client saved with the portal's Request changes (`GET /api/v1/tasks/{taskId}/client-notes`,
 * newest first). Staff only: the task read's guard, never sent to the portal or to /r/ guests. Back-filled rows
 * (`backfill-<taskId>`) carry no version or author, and their date is the task's `clientReviewedAt`.
 */
export interface TaskClientNoteResponse {
  id: string;
  /** "PORTAL", the only value today. */
  source: "PORTAL" | (string & {});
  /** The note as saved (sanitized like `clientFeedback`). */
  body: string;
  /** The portal link's client name when the note was written (a snapshot); null on back-filled rows. */
  authorLabel: string | null;
  /** The output and version the portal card showed; null when it showed no media (link-only), and on back-filled rows. */
  assetId: string | null;
  versionId: string | null;
  versionNumber: number | null;
  /** When the note was saved (server wall time, no offset). */
  createdAt: string;
}

// ─── Guest review link (/api/v1/review/share/{slug}) — the public /r/[slug] page ───

/** UNAVAILABLE also covers revoked / never-existed — deliberately indistinguishable. */
export type ShareGateStatus = "UNAVAILABLE" | "EXPIRED" | "PASSWORD_REQUIRED" | "OK";

export interface ShareGateResponse {
  status: ShareGateStatus;
  /** Only set when `status === "OK"`. */
  allowComments: boolean | null;
  allowDownload: boolean | null;
  showAllVersions: boolean | null;
}

export interface UnlockShareResponse {
  unlockToken: string;
}

export interface ShareContentVersion {
  id: string;
  versionNumber: number | null;
  fileName: string | null;
  mediaKind: ReviewMediaKind;
  pipelineStatus: ReviewPipelineStatus;
  reviewState: ReviewState;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  /** The frame rate Mux reported (absent from a server before these fields, null until READY and for images/PDFs). */
  fpsNumerator?: number | null;
  fpsDenominator?: number | null;
  commentCount: number | null;
  readyAt: string | null;
}

export interface ShareContentAsset {
  id: string;
  name: string;
  mediaKind: ReviewMediaKind;
  /** The head version — "the current cut" when the link shows every version. */
  currentVersionId: string | null;
  versions: ShareContentVersion[];
  /** The task's title and its project's (client/campaign) name — null when the item isn't attached to a task. */
  taskTitle?: string | null;
  projectName?: string | null;
  /** T2 for this asset's task (UTC ISO), or null. */
  reopensAt?: string | null;
}

export interface ShareContentResponse {
  allowComments: boolean;
  /** VX-R02 — whether a download can happen on this link at all right now. */
  allowDownload: boolean;
  /**
   * VX-R02 — why: ALWAYS (anything visible), AFTER_APPROVAL (per version, once the client approves it), GRANTED (the
   * team opened this task), OFF (no downloads here).
   */
  downloadRule: GuestDownloadRule;
  showAllVersions: boolean;
  assets: ShareContentAsset[];
  /** VX-R03 — the agency that owns this link: its mark, colour and white-label state. */
  brand: ShareContentBrand;
  /**
   * T2: when the client's notes reach the team by themselves (UTC ISO) — the earliest of the board's assets; null when
   * T2 is off, nothing is waiting, or they already decided.
   */
  reopensAt?: string | null;
}

/** VX-R03 — what the review link may show of the agency (and of us). */
export interface ShareContentBrand {
  agencyName: string | null;
  logoUrl: string | null;
  accent: string | null;
  /** The agency's logo and name in the header; off = a neutral mark. */
  showAgencyBranding: boolean;
  /** White label: no HustlyTasker mark anywhere on the page, including the neutral one. */
  hideProductMark: boolean;
}

export type GuestDownloadRule = "ALWAYS" | "AFTER_APPROVAL" | "GRANTED" | "OFF";

export interface GuestIdentityResponse {
  /** Raw bearer token, returned exactly once — send it back as `X-Guest-Token`. */
  guestToken: string;
  name: string;
  email: string;
}

export interface CreateGuestCommentRequest {
  versionId: string;
  /** Optional when the comment has attachments. */
  body?: string;
  timecodeMs?: number;
  /** A section's length from `timecodeMs` (needs it). */
  durationMs?: number;
  /** A freehand drawing on the frame at `timecodeMs` (see lib/review-drawing). */
  annotation?: unknown;
  parentId?: string;
  /** Up to 6 images uploaded with `initiateGuestCommentAttachment` by the same guest session. */
  attachments?: ReviewCommentAttachmentInput[];
}

/** `status`: VERIFIED, UNSUBSCRIBED, or NONE — the code was right but nothing was waiting to be confirmed. */
export interface GuestSubscriptionResponse {
  status: string;
  affected: number;
  message: string | null;
}

/** Whether this guest gets emails about an asset — only true once the emailed code has been confirmed. */
export interface GuestNotificationStatusResponse {
  assetId: string;
  email: string;
  subscribed: boolean;
}

export type GuestDecision = "APPROVE" | "REQUEST_CHANGES";

export interface SubmitGuestDecisionRequest {
  versionId: string;
  decision: GuestDecision;
  /** Saved as a comment on the version, even when the decision itself is a no-op. */
  note?: string;
}

export interface GuestDecisionResponse {
  versionId: string;
  reviewState: ReviewState;
  /** false = the version already had this decision (still 200, note still saved). */
  changed: boolean;
  /** Whether this is the asset's newest version — only then does the decision reach the Task. */
  head: boolean;
  message: string;
}

export interface UnsubscribePreviewResponse {
  /** Partly masked on purpose. */
  maskedEmail: string | null;
  assetName: string | null;
  alreadyUnsubscribed: boolean;
}

/** A staff-side view of a /r/ review link (never carries the password hash). */
export interface ReviewShareLinkResponse {
  id: string;
  slug: string;
  /** Full client-facing URL — `{clientPortalBaseUrl}/r/{slug}`. */
  url: string;
  workspaceId: string;
  /** Optional label (≤ 120 chars). */
  name: string | null;
  taskId: string | null;
  allowComments: boolean;
  allowDownload: boolean;
  downloadOnlyWhenApproved: boolean;
  showAllVersions: boolean;
  hasPassword: boolean;
  expiresAt: string | null;
  revokedAt: string | null;
  viewCount: number;
  lastViewedAt: string | null;
  rowVersion: number;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  /** The link's assets — present on create/detail, `null` on list rows. */
  items: ReviewShareLinkItem[] | null;
}

export interface ReviewShareLinkItem {
  assetId: string;
  name: string;
  sortIndex: number;
}

/** `state` filter for `GET /review/shares`. */
export type ReviewShareState = "ALL" | "LIVE" | "REVOKED" | "EXPIRED";

export interface ReviewShareLinkListResponse {
  items: ReviewShareLinkResponse[];
  nextCursor: string | null;
}

/** 1–20 assets per link. A password (4–72 chars) needs the SHARE_LINK_PROTECTION plan feature; `expiresAt` must be in the future. */
export interface CreateReviewShareRequest {
  workspaceId: string;
  assetIds: string[];
  name?: string;
  allowComments?: boolean;
  allowDownload?: boolean;
  downloadOnlyWhenApproved?: boolean;
  showAllVersions?: boolean;
  password?: string;
  expiresAt?: string;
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
  "BILLING_TRIAL_ENDING",
  "BILLING_PAYMENT_FAILED",
  "HQ_ITEM_UPDATED",
  // VX-D29 — an @mention in a project's discussion; `link` opens the project with the dock open.
  "DISCUSSION_MENTION",
  // Status automation v2 (W5) — both carry `taskId`. A cut failed to process; a task has sat in one status too long (T5).
  "VIDEO_VERSION_FAILED",
  "TASK_IDLE_REMINDER",
  // V68 — the 1-hour deadline reminder (the 24-hour one is TASK_DEADLINE_APPROACHING). Carries `taskId`.
  "TASK_DEADLINE_IMMINENT",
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
  /** In-app path for a notification that isn't about a task (an HQ item today); null otherwise. */
  link?: string | null;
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
  /**
   * The archive, which is a separate list: every other listing leaves archived rows out. Wins over `unreadOnly`.
   */
  archivedOnly?: boolean;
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

// ─── Payroll periods (/api/v1/workspaces/{id}/payroll/periods, /api/v1/profiles/{id}/bonus-config) ──
// Contract: QA-OUTPUT/fix-evidence/ka-api-contract.md §1-§2 (rounds A, A2, B). Money is in dong unless a field says
// `payout…` (then it is in `payoutCurrency`). Fields inside `data` come as `null` when empty: treat null and absent alike.

/** OPEN → LOCKED ("Calculate bonuses" = snapshot) → CLOSED (for good). LOCKED goes back to OPEN with "Revert bonuses". */
export type PayrollPeriodStatus = "OPEN" | "LOCKED" | "CLOSED";

/**
 * A payroll period of one workspace. A period is identified by its id; its name is only a label (renaming never reopens
 * anything). The count and total fields are filled by the list route only (null elsewhere, 0 on create).
 */
export interface PayrollPeriod {
  id: string;
  workspaceId: string;
  /** Unique per workspace, ignoring case; up to 100 characters. */
  name: string;
  status: PayrollPeriodStatus;
  openedAt: string | null;
  openedById: string | null;
  lockedAt: string | null;
  lockedById: string | null;
  closedAt: string | null;
  closedById: string | null;
  /** Only on periods the migration made from an old workspace cycle. */
  legacyMonth: number | null;
  legacyYear: number | null;
  /** Bumps on every status or name change. */
  version: number;
  /** "Newest" = greatest `createdAt` (then id) — the list's order. */
  createdAt: string;
  updatedAt: string;
  /** Tasks labelled with the period, archived included — list only. */
  taskCount: number | null;
  /** Of those, the Completed ones — list only. */
  completedTaskCount: number | null;
  /** What Close must move to an open period (cancelled tasks are not counted: Close detaches them) — list only. */
  unfinishedTaskCount: number | null;
  /**
   * Workspace OWNER/ADMIN who is also a team admin (Profile ADMIN — round D: the Salary page's read rule); null for
   * everyone else. OPEN = live pay + adjustments; LOCKED/CLOSED = the snapshot.
   */
  payTotalVnd: number | null;
  /** Same rule as `payTotalVnd`: bonuses computed at Lock (0 while OPEN). */
  bonusTotalVnd: number | null;
}

/** `GET /workspaces/{ws}/payroll/periods` — any member. A workspace can have NO period: `periods: []`. */
export interface PayrollPeriodListResponse {
  /** Newest first (createdAt desc, id desc). */
  periods: PayrollPeriod[];
  /** The newest OPEN period = the default of new tasks; null = no OPEN period (tasks are created without one). */
  defaultPeriodId: string | null;
  /** English name for the next period ("November 2026"), never a taken name; the current month when there is no period. */
  suggestedName: string;
  /** Tasks without a period, archived excluded — workspace OWNER/ADMIN only (null for editors). */
  tasksWithoutPeriodCount: number | null;
}

/** `POST …/payroll/periods` — empty or absent `name` = the list's `suggestedName`; max 100 characters (1606 if taken). */
export interface CreatePayrollPeriodRequest {
  name?: string;
}

/** `PATCH …/payroll/periods/{id}` — any status, CLOSED included. */
export interface RenamePayrollPeriodRequest {
  name: string;
}

/** A bonus row computed at Lock (`rank` is the bonus tier 1..10, not a grade). */
export interface MonthlyBonusResponse {
  id: string;
  userId: string;
  payrollPeriodId: string | null;
  /** Legacy cycle — null on periods made by the app. */
  month: number | null;
  year: number | null;
  /** Bonus tier (top-N placement), 1..10. */
  rank: number;
  revenue: number;
  bonusPercent: number;
  bonusAmount: number;
  calculatedAt: string;
}

/** One editor of the Lock's summary, in pay-ranking order (base desc, tasks desc, userId). */
export interface PayrollPeriodLockEditor {
  userId: string;
  baseVnd: number;
  taskCount: number;
  payoutCurrency: string;
  /** The three bonus fields are null when the editor is outside the enabled tiers. */
  bonusRank: number | null;
  bonusPercent: number | null;
  bonusAmount: number | null;
}

/** `POST …/periods/{id}/bonus` — "Calculate bonuses": OPEN → LOCKED with a snapshot of every paid task. */
export interface PayrollPeriodLockResponse {
  /** Status LOCKED. */
  period: PayrollPeriod;
  snapshotTaskCount: number;
  editors: PayrollPeriodLockEditor[];
  bonuses: MonthlyBonusResponse[];
}

/** `POST …/periods/{id}/close` — the period must be LOCKED. */
export interface ClosePayrollPeriodRequest {
  /** The "I have reviewed…" checkbox — must be true. */
  reviewed: true;
  /** An OPEN period of this workspace (not this one). Required when the period has unfinished work (else 1605). */
  moveUnfinishedTo?: string | null;
}

/** An editor of the snapshot without a PAID row in the period — a warning only (payments can still be recorded). */
export interface ClosePayrollPeriodUnpaidEditor {
  userId: string;
  username: string | null;
  nickname: string | null;
  payVnd: number;
  bonusVnd: number;
  totalVnd: number;
}

export interface ClosePayrollPeriodResponse {
  /** Status CLOSED. */
  period: PayrollPeriod;
  movedTaskCount: number;
  movedToPeriodId: string | null;
  /** Cancelled tasks that left the period (they now have no period). */
  detachedTaskCount: number;
  /** Largest total first. */
  unpaidEditors: ClosePayrollPeriodUnpaidEditor[];
}

/** The period as the Salary page reads it (no counts, no `updatedAt`). */
export interface PayrollPeriodInfo {
  id: string;
  workspaceId: string;
  name: string;
  status: PayrollPeriodStatus;
  openedAt: string | null;
  openedById: string | null;
  lockedAt: string | null;
  lockedById: string | null;
  closedAt: string | null;
  closedById: string | null;
  legacyMonth: number | null;
  legacyYear: number | null;
  version: number;
  createdAt: string;
}

/** LIVE = an OPEN period read from its tasks; SNAPSHOT = a LOCKED/CLOSED one read from the Lock's snapshot. */
export type PayrollDetailSource = "LIVE" | "SNAPSHOT";

export interface PayrollPeriodTotals {
  editorCount: number;
  base: number;
  bonus: number;
  total: number;
  /** Σ totalAmount of the PAID rows. */
  paid: number;
  paidCount: number;
  /** Not PAID and total ≠ 0. */
  unpaidCount: number;
}

/** Bonus tier reached at Lock — `rank` is the tier (1..10), shown as "Rank 1". */
export interface PayrollEditorBonus {
  rank: number;
  percent: number;
  revenue: number;
  amount: number;
  calculatedAt: string;
}

/** One Brand › Project › Sub-folder line of an editor's pay. */
export interface PayrollBreakdownRow {
  brandName: string | null;
  /** null = the task hangs off the Brand itself. */
  projectName: string | null;
  /** null = the project's top level. */
  projectFolderId: string | null;
  projectFolderName: string | null;
  clientId: number | null;
  taskCount: number;
  totalVnd: number;
}

export type PayrollPaymentStatus = "PAID" | "REVERTED" | "UNPAID";

/**
 * Why an editor is not paid yet. PERIOD_OPEN: lock the period first. PAYMENT_REVERTED: the payment was undone.
 * NOTHING_TO_PAY: listed only because of a payment row, nothing in the snapshot (Record payment would be 1199).
 * NEGATIVE_BASE: record with a base ≥ 0 and a reason. CHANGED_AFTER_LOCK: see the discrepancies. NOT_A_MEMBER:
 * informational — still payable.
 */
export type PayrollUnpaidReason =
  | "PERIOD_OPEN"
  | "PAYMENT_REVERTED"
  | "NOTHING_TO_PAY"
  | "NEGATIVE_BASE"
  | "CHANGED_AFTER_LOCK"
  | "NOT_A_MEMBER";

/** One editor on the Salary page. No penalty points and no grade (removed in round A2). */
export interface PayrollPeriodEditorRow {
  userId: string;
  username: string | null;
  nickname: string | null;
  /** Still a member of the workspace (a removed editor of the snapshot stays listed, and payable). */
  member: boolean;
  /** Completed tasks counted (snapshot items, or live Completed tasks while OPEN). */
  taskCount: number;
  completedRevenue: number;
  /** Σ adjustments of this editor in the period — may be negative. */
  adjustmentTotal: number;
  /** Server-computed base = completedRevenue + adjustmentTotal — the prefill of Record payment. */
  base: number;
  /** Live: tasks of the period still in progress (Overdue left out, below). */
  pendingTaskCount: number;
  pendingRevenue: number;
  overdueExcludedCount: number;
  overdueExcludedRevenue: number;
  /** null while OPEN or outside the tiers. */
  bonus: PayrollEditorBonus | null;
  /** `bonus.amount` or 0. */
  bonusAmount: number;
  /** base + bonusAmount. */
  total: number;
  /** The editor's current payout currency (VND by default), today's rate (VND per unit) and the total in it — an estimate. */
  payoutCurrency: string;
  payoutRate: number;
  payoutAmount: number;
  paymentStatus: PayrollPaymentStatus;
  /** The active PAID row. */
  payment: PayrollResponse | null;
  /** Legacy PAID row whose base differs from this snapshot's: base − baseSalary. A note only. */
  legacyPaidBaseDelta: number | null;
  /** PAID + REVERTED rows, newest first. */
  payments: PayrollResponse[];
  /** Empty when PAID. */
  unpaidReasons: PayrollUnpaidReason[];
  /** Sorted by totalVnd desc. */
  breakdown: PayrollBreakdownRow[];
  adjustments: PayrollPeriodItem[];
}

/** A task of the workspace without a period (`version` is for the bulk "Assign period" call). */
export interface PayrollTaskWithoutPeriod {
  id: string;
  title: string;
  status: string;
  completed: boolean;
  assigneeId: string | null;
  assigneeName: string | null;
  value: number;
  clientId: number | null;
  version: number;
  completedAt: string | null;
  createdAt: string;
}

/** `GET /workspaces/{ws}/payroll/periods/{id}` — the Salary page of one period. Profile ADMIN. */
export interface PayrollPeriodDetail {
  period: PayrollPeriodInfo;
  source: PayrollDetailSource;
  /** The snapshot was rebuilt by the migration (legacy LOCKED period) — show a note. */
  reconstructed: boolean;
  /** Exactly what Close must move (same rule as the list). */
  unfinishedTaskCount: number;
  /** Snapshotted tasks changed after Lock, plus made-up changes undone since (0 while OPEN) — the "Changes after lock" badge. */
  discrepancyCount: number;
  totals: PayrollPeriodTotals;
  /** Sorted by total desc, then name. */
  editors: PayrollPeriodEditorRow[];
  tasksWithoutPeriodCount: number;
  /** Up to 200, Completed first then newest. */
  tasksWithoutPeriod: PayrollTaskWithoutPeriod[];
  /** The rate table used for the payout estimates. */
  ratesAsOf: string | null;
  ratesLive: boolean | null;
}

/** The period's bonus of one ranked editor (`MonthlyBonus`, the same row the Salary page shows). */
export interface PayrollRankingBonus {
  /** The bonus tier won (1..10). */
  rank: number;
  percent: number;
  /** Dong. */
  amount: number;
}

/** One editor of a period's Monthly rank. Amounts are dong. */
export interface PayrollRankingRow {
  /**
   * 1..n, unique — every period (old-app ones too): `rankValueVnd` desc, then tasks desc, then the bonus calculation's fixed
   * order. Can differ from `bonus.rank` when adjustments are counted or the period comes from the old app.
   */
  position: number;
  userId: string;
  username: string | null;
  nickname: string | null;
  /** Nickname, else username ("" when the user is gone). */
  displayName: string;
  avatarUrl: string | null;
  /** Completed tasks in the Lock's snapshot (0 for an editor with adjustments only). */
  totalTasks: number;
  /** Snapshot pay: the completed tasks, the figure bonus tiers use. */
  baseVnd: number;
  /** The editor's adjustments of the period (may be negative or 0) when `adjustmentsCounted`; null otherwise. */
  adjustmentsVnd: number | null;
  /** What the position is decided on: baseVnd + adjustmentsVnd (just baseVnd when adjustments aren't counted). */
  rankValueVnd: number;
  payoutCurrency: string;
  /** The bonus given at Lock (never recomputed) — its rank may differ from `position`. */
  bonus: PayrollRankingBonus | null;
  /** 0 when no bonus. */
  bonusAmount: number;
  /** rankValueVnd + bonusAmount. */
  total: number;
}

/**
 * `GET /workspaces/{ws}/payroll/periods/{id}/ranking` — the period's Monthly rank (round E, owner decision 2026-10-14:
 * the per-editor summaries written at Lock, shown in Reports). Same read rule as the Salary page (team admin; 1103).
 */
export interface PayrollPeriodRanking {
  period: PayrollPeriodInfo;
  /** False while the period is OPEN: the ranking appears at Lock ("Calculate bonuses"); `rows` is empty then. */
  rankingAvailable: boolean;
  /**
   * True when the period was locked in the old app (rows the old app wrote, or a snapshot rebuilt at the move): its figures
   * and bonuses come from the old app, and `period.lockedAt` is not a "Calculate bonuses" of this app. Ordered by money like
   * every period (round E2).
   */
  fromOldApp: boolean;
  /**
   * Round E2 — the workspace's "Count adjustments in the Monthly rank" setting as this ranking used it (sent while OPEN
   * too). Off: ranked by `baseVnd`; on: by `baseVnd + adjustmentsVnd`, and editors with adjustments only are listed.
   */
  adjustmentsCounted: boolean;
  /** `adjustments` is null when adjustments aren't counted; `total` = base + adjustments + bonus. */
  totals: { editorCount: number; base: number; adjustments: number | null; bonus: number; total: number };
  /** Ordered by position. */
  rows: PayrollRankingRow[];
}

export type PayrollPeriodItemKind = "TASK" | "ADJUSTMENT";

/** A snapshot row (TASK, written at Lock) or an adjustment (ADJUSTMENT, written by an admin into an OPEN period). */
export interface PayrollPeriodItem {
  id: string;
  payrollPeriodId: string;
  periodName: string | null;
  kind: PayrollPeriodItemKind;
  /** null for adjustments. */
  taskId: string | null;
  assigneeId: string;
  /** May be negative for an adjustment. */
  valueVnd: number;
  editorCurrency: string | null;
  editorAmount: number | null;
  title: string | null;
  clientId: number | null;
  clientName: string | null;
  brandName: string | null;
  projectName: string | null;
  projectFolderId: string | null;
  projectFolderName: string | null;
  completedAt: string | null;
  reconstructed: boolean | null;
  /** The adjustment's reason. */
  reason: string | null;
  /** The TASK item an adjustment makes up for. */
  sourceItemId: string | null;
  createdById: string | null;
  createdAt: string;
}

/** A recorded payment: PAID, or REVERTED (undone — the row stays with who, when and why). */
export type PayrollPaymentRowStatus = "PAID" | "REVERTED";

export interface PayrollResponse {
  id: string;
  userId: string;
  workspaceId: string;
  payrollPeriodId: string | null;
  periodName: string | null;
  /** Legacy cycle — null on periods made by the app. */
  month: number | null;
  year: number | null;
  /** The server's base (null on legacy rows). */
  computedBase: number | null;
  /** The recorded base (≠ computedBase only with an override and a reason). */
  baseSalary: number;
  /** Set only when baseSalary ≠ computedBase. */
  baseOverrideReason: string | null;
  bonus: number;
  /** baseSalary + bonus, dong. */
  totalAmount: number;
  status: PayrollPaymentRowStatus;
  paidAt: string | null;
  /** What was paid: the currency, the amount in it (the dong total ÷ the payment-date rate) and the rate (VND per unit). */
  payoutCurrency: string;
  payoutAmount: number | null;
  payoutRate: number | null;
  revertedAt: string | null;
  revertedById: string | null;
  revertReason: string | null;
  createdAt: string;
}

/**
 * `POST …/periods/{id}/payments` — "Record payment". The server computes the base, the bonus, the total and the payout
 * (today's rate, in the editor's payout currency). Send `baseOverride` only to record another base: then
 * `overrideReason` is required (1607). A negative `baseOverride` is refused (HTTP 400, code 400).
 */
export interface RecordPayrollPaymentRequest {
  userId: string;
  baseOverride?: number;
  /** Up to 1000 characters. */
  overrideReason?: string;
}

/** `DELETE …/periods/{id}/payments/{userId}` — the reason is required (≤ 1000 characters); the row stays as REVERTED. */
export interface RevertPayrollPaymentRequest {
  reason: string;
}

export type PayrollDiscrepancyKind =
  | "VALUE_CHANGED"
  | "NOT_COMPLETED"
  | "ASSIGNEE_CHANGED"
  | "TASK_DELETED"
  | "PERIOD_CHANGED"
  /** The task is back as snapshotted, but the adjustment made for its earlier change still counts. */
  | "CHANGE_UNDONE";

/** A snapshotted task that changed after Lock. Nothing is paid or taken back by itself: an admin adds an adjustment. */
export interface PayrollDiscrepancy {
  /** The snapshot row — the `sourceItemId` of an adjustment. */
  itemId: string;
  taskId: string;
  title: string | null;
  kinds: PayrollDiscrepancyKind[];
  /** Who the snapshot pays. */
  assigneeId: string;
  assigneeName: string | null;
  itemValueVnd: number;
  itemCompletedAt: string | null;
  brandName: string | null;
  projectName: string | null;
  projectFolderName: string | null;
  reconstructed: boolean | null;
  /** false = the task was deleted (every `live*` field is null). */
  taskExists: boolean;
  liveStatus: string | null;
  liveCompleted: boolean | null;
  liveAssigneeId: string | null;
  liveAssigneeName: string | null;
  liveValue: number | null;
  livePayrollPeriodId: string | null;
  /**
   * A hint only: (live value if still Completed with the same assignee, else 0) − itemValueVnd. For CHANGE_UNDONE: minus
   * the adjustment's amount (what taking the make-up back would be).
   */
  deltaVnd: number;
  /** The adjustment already made against this item (any period), with its `periodName`. */
  adjustment: PayrollPeriodItem | null;
}

/** `GET …/periods/{id}/discrepancies` — "Changes after lock" (empty for an OPEN period). */
export interface PayrollDiscrepanciesResponse {
  payrollPeriodId: string;
  periodName: string;
  periodStatus: PayrollPeriodStatus;
  count: number;
  /** Sorted by assignee name, then title. */
  discrepancies: PayrollDiscrepancy[];
}

/**
 * `POST …/periods/{id}/adjustments` — into an OPEN period (1604). `amountVnd` non-zero (1200), may be negative; `reason`
 * required (≤ 1000). `sourceItemId`: the snapshot row it makes up for — one adjustment per source item, ever (1594).
 */
export interface CreatePayrollAdjustmentRequest {
  userId: string;
  amountVnd: number;
  reason: string;
  sourceItemId?: string;
}

export interface PayoutCurrencyResponse {
  userId: string;
  currency: string;
}

/** One top-N bonus tier: the n-th editor of the period (by base) gets `percent`% of their base when `enabled`. */
export interface BonusTier {
  /** 1..10, each once; gaps allowed. */
  rank: number;
  enabled: boolean;
  /** 0..100, decimals allowed. */
  percent: number;
}

/** `GET /profiles/{id}/bonus-config` — the agency profile's tiers, shared by its workspaces. Profile ADMIN. */
export interface BonusConfigResponse {
  profileId: string;
  /** 10. */
  maxTiers: number;
  /** Rank order; [] = no bonus. */
  tiers: BonusTier[];
}

/** `PATCH /profiles/{id}/bonus-config` — the WHOLE list (1596 when a rule is broken); [] = no bonus. */
export interface UpdateBonusConfigRequest {
  tiers: BonusTier[];
}

/** "Approved, not yet paid" of one brand (null = no brand). */
export interface MyApprovedBrandPay {
  brandName: string | null;
  taskCount: number;
  revenue: number;
}

/**
 * `GET /workspaces/{ws}/payroll/me/pending?periodId=` — the CALLER's own pay in one period (default: the newest OPEN
 * period). Every `*Payout` figure is in `payoutCurrency`. Overdue tasks are left out of pending pay on purpose
 * (spec §4/Q4); `overdueExcluded*` say how many and what they would add.
 */
export interface MyPendingPayResponse {
  workspaceId: string;
  userId: string;
  /** null (and every figure 0) when the workspace has no OPEN period and none was asked. */
  payrollPeriodId: string | null;
  periodName: string | null;
  periodStatus: PayrollPeriodStatus | null;
  payoutCurrency: string;
  payoutRate: number;
  /** "In progress". */
  pendingTaskCount: number;
  pendingRevenue: number;
  pendingPayout: number;
  overdueExcludedCount: number;
  overdueExcludedRevenue: number;
  overdueExcludedPayout: number;
  /** "Approved, not yet paid": OPEN = live Completed tasks; LOCKED/CLOSED = the caller's snapshot while unpaid; 0 once paid. */
  approvedTaskCount: number;
  approvedRevenue: number;
  approvedBonus: number;
  approvedPayout: number;
  approvedByBrand: MyApprovedBrandPay[];
  /** The caller has a PAID payment in this period. */
  paid: boolean;
  ratesAsOf: string | null;
  ratesLive: boolean | null;
}

/**
 * The `periodId` word of the finance lists (`…/finance/unbilled-tasks`, `…/finance/invoices`): a period id, `"all"`
 * (every period — the same as sending nothing) or `"none"` (the rows without a period).
 */
export type PayrollPeriodFilter = "all" | "none" | (string & {});

/**
 * The `periodId` of the reports (analytics, leaderboard, performance, production analytics): a period id or `"all"`
 * (the whole workspace). Absent = the server's default (newest OPEN, else newest LOCKED/CLOSED, else the whole
 * workspace). The reports have no "without a period" view: `"none"` there is 1603.
 */
export type PayrollReportPeriod = "all" | (string & {});

/** Which period a report covers, as the server resolved it. */
export interface ReportPeriodScope {
  /** null = the whole workspace. */
  periodId: string | null;
  periodName: string | null;
  periodStatus: PayrollPeriodStatus | null;
  /** true = no `periodId` was sent and the server chose (with `periodId: null`: the workspace has no period yet). */
  periodDefaulted: boolean;
}

// ─── Cloud integrations (P2) — bare bodies, no envelope ─────────────────────

/** One of your connections. `provider` is "google" or "dropbox". */
export interface IntegrationResponse {
  id: string;
  provider: string;
  accountEmail: string | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface ConnectIntegrationResponse {
  authorizationUrl: string;
}

/** `tasksQueued` rows were sent to the task batch (invalid ones are skipped there). */
export interface ScanFolderResponse {
  provider: string;
  filesFound: number;
  tasksQueued: number;
}

// ─── Tags (P8 stage E) ───────────────────────────────────────────────────────

/** One tag. Tags belong to the person who made them, not to the workspace. */
export interface TagCategoryResponse {
  id: string;
  name: string;
  createdAt: string;
}

/** A named price pair for the create-task form. `priceUSD` is null for editors (and when the template has none). */
export interface PriceTemplateResponse {
  id: string;
  name: string;
  priceUSD: number | null;
  wageVND: number | null;
  sortOrder: number;
  createdAt: string;
}

export interface CreatePriceTemplateRequest {
  name: string;
  priceUSD?: number;
  wageVND?: number;
}

// ─── Availability (P1) ───────────────────────────────────────────────────────

/** BLOCK = unavailable in that window; ADD = available in that window even outside working hours. */
export type ScheduleExceptionType = "BLOCK" | "ADD";

/** Only BUSY affects assignment; the rest are informational. */
export type AvailabilitySlotValue = "EMPTY" | "FREE" | "BUSY" | "TENTATIVE";

/** Working hours for one weekday. `dayOfWeek` is ISO: 1 = Monday … 7 = Sunday. Times are `HH:mm`. */
export interface ScheduleRuleResponse {
  id: string;
  userId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  /** IANA zone the times are in, e.g. `Asia/Ho_Chi_Minh`. */
  timezone: string;
  isActive: boolean;
}

/** A dated time-off or extra-hours window. Its times are always read as Vietnam time (the backend doesn't take a zone). */
export interface ScheduleExceptionResponse {
  id: string;
  userId: string;
  /** Local midnight of the day, `YYYY-MM-DDT00:00:00`. */
  date: string;
  startTime: string;
  endTime: string;
  type: ScheduleExceptionType;
  reason: string | null;
}

/** One day's hour grid, keyed `"0"`–`"23"`. */
export interface DailyAvailabilityResponse {
  id: string;
  userId: string;
  date: string;
  schedule24slot: Record<string, AvailabilitySlotValue>;
}

export interface AvailabilityWeekResponse {
  rules: ScheduleRuleResponse[];
  exceptions: ScheduleExceptionResponse[];
  dailyRecords: DailyAvailabilityResponse[];
}

export interface UpsertScheduleRuleRequest {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  timezone: string;
  isActive: boolean;
}

export interface ScheduleExceptionRequest {
  date: string;
  startTime: string;
  endTime: string;
  type: ScheduleExceptionType;
  reason?: string;
}

export interface SaveDailyAvailabilityRequest {
  date: string;
  schedule24slot: Record<string, AvailabilitySlotValue>;
}

// ─── Analytics & leaderboard (P4, plan feature ANALYTICS) ───────────────────

/**
 * Top 10 workspace members with role USER, sorted by revenue (then tasks, then name). Round B: the figures cover one
 * payroll period scope (`periodId` of `getLeaderboard`; default = newest OPEN period, `"all"` = the whole workspace),
 * from live task values; cached ~24h server-side per workspace and period.
 */
export interface LeaderboardEntryResponse {
  userId: string;
  username: string;
  avatarUrl: string | null;
  /** SUM(value) of completed tasks — the same VND figure payroll uses. */
  revenue: number | null;
  pendingRevenue: number | null;
  /** `revenue + pendingRevenue`. */
  tentativeRevenue: number | null;
  taskCount: number;
}

/**
 * One person in team analytics — anyone with at least one Completed task in the workspace. Penalty points
 * (`totalPenalty`) were removed in round A2.
 */
export interface AnalyticsEntryResponse {
  id: string;
  /** Display name: display name, then nickname, then username. */
  username: string;
  completedTasks: number;
}

/**
 * One person's headline number: their Completed tasks in the report's period scope (no penalty points since round A2),
 * plus which period that is (round B).
 */
export interface UserPerformanceResponse extends ReportPeriodScope {
  taskCount: number;
}

// ─── Finance · invoicing (F12, /api/v1/workspaces/{id}/finance) ─────────────

/** A task on the client (or a sub-client) that isn't on any invoice yet. */
export interface UnbilledTaskResponse {
  id: string;
  title: string;
  clientId: number;
  jobPriceUSD: number | null;
  /** Round B — the task's payroll period and its current name; null = no period. */
  payrollPeriodId: string | null;
  payrollPeriodName: string | null;
}

/**
 * Invoice editor (V99) — one line of the sheet, in the order it prints. `taskId` (one of the request's `taskIds`, 1630
 * otherwise) marks a task line; null = a free line. Limits: description ≤ 500 and not blank, quantity 1..100 000 (whole),
 * unitPrice 0..1e12, discountPercent 0..100 (0/null = none), groupLabel ≤ 120.
 */
export interface InvoiceLineItemRequest {
  taskId?: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  discountPercent?: number | null;
  /** Consecutive lines with the same label print under one bold group row. */
  groupLabel?: string | null;
}

/** Invoice editor (V99) — a name / address / email block of the sheet (BILL TO, or the issuer). Blank name = the default. */
export interface InvoiceParty {
  name?: string | null;
  address?: string | null;
  email?: string | null;
}

/**
 * Body of invoice-preview, invoice-preview/pdf and create (one shape for all three). Dates are LocalDateTime strings
 * (`YYYY-MM-DDTHH:mm:ss`, no zone).
 */
export interface CreateInvoiceRequest {
  clientId: number;
  /**
   * The tasks the invoice claims (UNBILLED → INVOICED). Every id is claimed whether or not a line names it; may be empty
   * when every line is free (V99).
   */
  taskIds: string[];
  billingProfileId: string;
  /** ≥ 0, taken from the client's deposit balance. */
  requestedDepositDeduction: number;
  /** Not before the issue date's day (1631). Absent prints "On Receipt". */
  dueDate?: string;
  /** When set, the invoice is emailed here. */
  clientEmail?: string;
  /**
   * Round B — the payroll period this invoice bills: a period id of this workspace, any status (1603 otherwise); every
   * selected task must be in it (1608). A period id only: send nothing for "All periods" / "Without a period" (`all` /
   * `none` here are 1603). Absent = the one period all the tasks share, else no period.
   */
  payrollPeriodId?: string;
  // ---- Invoice editor (V99) ----
  /** The lines in print order (≤ 200). Absent = the pre-editor behaviour (one line per task at its price); [] = 1628. */
  items?: InvoiceLineItemRequest[];
  /** ≤ 40, `^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$` (1633), unique (1629). Absent = generated `INV-<year>-<8 HEX>`. */
  invoiceNumber?: string;
  /** ≤ 120; absent = "INVOICE". */
  title?: string;
  /** Within ±366 days of today (1633); absent = the server's now. */
  issueDate?: string;
  /** ≤ 120; absent = "DUE DATE" (the PDF upper-cases it). */
  dueDateLabel?: string;
  poReference?: string;
  notes?: string;
  terms?: string;
  /** ≤ 500, an absolute http(s) URL (1633). */
  paymentLink?: string;
  /** 0..100 — wins over `discountAmount` when not 0. */
  discountPercent?: number;
  /** ≥ 0 and ≤ the subtotal (1632). */
  discountAmount?: number;
  /** 0..100, on the discounted subtotal. */
  taxPercent?: number;
  /** ≤ 8, one line; absent = the billing profile's. Also sets the rounding (0 decimals for the dong). */
  currency?: string;
  billTo?: InvoiceParty;
  issuer?: InvoiceParty;
}

export interface InvoicePreviewItem {
  /** Null for a free line (V99). */
  taskId: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  /** V99 — per-line discount in percent; null = none. */
  discountPercent?: number | null;
  /** Net of the line discount, rounded to the currency's scale. */
  amount: number;
  /** V99 — 0-based position on the sheet. */
  sortOrder?: number;
  /** V99 — the group row the line prints under; null = none. */
  groupLabel?: string | null;
}

/** V99 — a field create would refuse, returned by the preview while its figures are still computed. */
export interface InvoicePreviewIssue {
  /**
   * The request path: `billingProfileId`, `taskIds`, `invoiceNumber`, `paymentLink`, `currency`, `billTo.email`,
   * `issuer.email`, `issueDate` or `dueDate` — in the order create checks them.
   */
  field: string;
  /** The code create raises for it (1209, 1212, 1629, 1631, 1633). */
  code: number;
  /** Backend text (Vietnamese) — never shown; map `code` + `field` to English. */
  message: string;
}

/**
 * The same maths `createInvoice` commits (QA VQ-01), at the deposit balance of the moment: if the balance changes
 * before the invoice is created, the server works it out again and may use less.
 */
export interface InvoicePreviewResponse {
  items: InvoicePreviewItem[];
  subtotalAmount: number;
  /** What was asked for, echoed back — not what will be used. Show `expectedDepositDeduction` instead. */
  requestedDepositDeduction: number;
  currentDepositBalance: number;
  /** The deposit this invoice will use: the request, capped at `currentDepositBalance` and at `subtotalAmount`. */
  expectedDepositDeduction: number;
  /** `subtotalAmount − expectedDepositDeduction`, never below 0. Already net of the deposit — don't subtract it again. */
  totalDue: number;
  /** Round B — the period create would stamp on the invoice ("This invoice bills: October 2026"); null = none. */
  payrollPeriodId: string | null;
  payrollPeriodName: string | null;
  // ---- Invoice editor (V99) — absent from API builds older than the editor. ----
  /** The invoice discount as a percentage when it was entered that way; null otherwise. */
  discountPercent?: number | null;
  /** The invoice discount applied (0 = none). */
  discountAmount?: number;
  /** 0 = no tax row. */
  taxPercent?: number;
  taxAmount?: number;
  /** `subtotal − discount + tax` — what the deposit is capped at. */
  amountBeforeDeposit?: number;
  /** The printed currency: the request's, else the billing profile's (raw, e.g. "$"). */
  currency?: string | null;
  /** 0 for the dong, else 2. */
  currencyScale?: number;
  /** The custom number as cleaned; null = generated at create. */
  invoiceNumber?: string | null;
  issueDate?: string;
  /** What prints when the issuer / bill-to name is left blank: the agency's name, the client's name. */
  defaultIssuerName?: string | null;
  defaultBillToName?: string | null;
  /** Selected tasks no line names — claimed all the same. */
  unlinedTaskIds?: string[];
  /** What create would refuse (create raises the first). */
  issues?: InvoicePreviewIssue[];
}

/** V99 — a name / address / email block frozen on an issued invoice; null on invoices issued before. */
export interface InvoicePartyResponse {
  name: string | null;
  address: string | null;
  email: string | null;
}

/** V99 — one stored line of an invoice, in `sortOrder`. */
export interface InvoiceItemResponse {
  id: string;
  taskId: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  discountPercent: number | null;
  amount: number;
  sortOrder: number;
  groupLabel: string | null;
}

/** An issued invoice. Since V99 it also carries every field of the sheet and its lines (absent from older API builds). */
export interface InvoiceResponse {
  id: string;
  invoiceNumber: string;
  clientId: number;
  workspaceId: string;
  createdBy: string;
  issueDate: string;
  dueDate: string | null;
  subtotalAmount: number;
  /** The deposit that was asked for. */
  depositDeducted: number;
  /** The deposit actually taken from the client's balance (refunded if the invoice is voided). */
  clientDepositDeducted: number;
  /**
   * What the client owes: `subtotalAmount − clientDepositDeducted` (QA VQ-01) — already net, never subtract the
   * deposit from it. Invoices issued before that fix kept `totalDue = subtotalAmount`.
   */
  totalDue: number;
  /** SENT until the payments recorded against it add up to `totalDue`, then PAID; VOID once voided. */
  status: string;
  /**
   * Round B — the payroll period the invoice was issued for (written once at creation; a task moved later or a void
   * does not change it) and the period's current name; null = no period.
   */
  payrollPeriodId: string | null;
  payrollPeriodName: string | null;
  // ---- Invoice editor (V99): null / 0 on invoices issued before. ----
  title?: string | null;
  dueDateLabel?: string | null;
  poReference?: string | null;
  notes?: string | null;
  terms?: string | null;
  paymentLink?: string | null;
  discountPercent?: number | null;
  discountAmount?: number;
  taxPercent?: number | null;
  taxAmount?: number;
  /** The "Less Deposit" figure as printed; 0 = no row. */
  depositApplied?: number;
  currency?: string | null;
  currencyScale?: number;
  billTo?: InvoicePartyResponse | null;
  issuer?: InvoicePartyResponse | null;
  items?: InvoiceItemResponse[];
}

/** A payment recorded against a client, optionally tied to one of its invoices. */
export interface PaymentResponse {
  id: string;
  clientId: number;
  workspaceId: string;
  /** Stored as sent — may not match a real invoice. */
  invoiceId: string | null;
  amount: number;
  paidAt: string;
  method: string | null;
  note: string | null;
  recordedById: string;
}

export interface RecordPaymentRequest {
  clientId: number;
  /** > 0. */
  amount: number;
  /**
   * One of this client's invoices (1362 otherwise). It becomes PAID once its payments add up to its `totalDue`; a
   * voided invoice is refused (1593, nothing recorded).
   */
  invoiceId?: string;
  method?: string;
  note?: string;
}

/** Everything the PDF shows — the endpoint renders exactly this and reads nothing from the database. */
export interface GenerateInvoicePdfRequest {
  workspaceId: string;
  invoiceNumber: string;
  issueDate?: string;
  dueDate?: string;
  subtotal?: number;
  totalDue: number;
  currency?: string;
  billing?: {
    beneficiaryName?: string;
    bankName?: string;
    accountNumber?: string;
    swiftCode?: string;
    address?: string;
    currency?: string;
  };
  /** At least one. */
  items: {
    description: string;
    quantity: number;
    unitPrice: number;
    amount: number;
    /** V99 — per-line discount in percent. */
    discountPercent?: number | null;
    /** V99 — the group row the line prints under. */
    groupLabel?: string | null;
  }[];
  // V99: no sheet-level editor field here — a stored invoice prints its own frozen sheet (the payload is ignored), and an
  // unissued sheet is printed only by `previewInvoicePdf` (stamped PREVIEW).
}

/** Bank details printed on invoices. */
export interface BillingProfileResponse {
  id: string;
  profileName: string;
  beneficiaryName: string;
  bankName: string;
  accountNumber: string;
  swiftCode: string | null;
  address: string | null;
  currency: string;
  isDefault: boolean;
}

export interface BillingProfileRequest {
  profileName: string;
  beneficiaryName: string;
  bankName: string;
  accountNumber: string;
  swiftCode?: string;
  address?: string;
  /** Defaults to "$" server-side. */
  currency?: string;
  isDefault?: boolean;
}

// ─── Billing · plans & subscription (F17, /api/v1/billing, /api/v1/profiles/{id}/billing) ──

export type PlanCode = "STUDIO" | "AGENCY" | "SCALE";

export type BillingInterval = "MONTH" | "YEAR";

export type SubscriptionStatus = "PENDING" | "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED" | "EXPIRED";

/** ACTIVE = full access; GRACE = payment lapsed, writes refused; LOCKED = past grace. */
export type EntitlementStatus = "ACTIVE" | "GRACE" | "LOCKED";

/** One plan in the public catalog. Prices are USD; a null limit means unlimited. `features` are feature keys. */
export interface PlanResponse {
  code: PlanCode;
  label: string;
  monthlyUsd: number;
  annualMonthlyUsd: number;
  seatsIncluded: number;
  seatCap: number | null;
  extraSeatUsd: number | null;
  storageBytes: number | null;
  trialDays: number | null;
  videoQuality: string | null;
  fairUseMinutesPerMonth: number | null;
  invoicesPerMonth: number | null;
  portalClients: number | null;
  profilesIncluded: number | null;
  retentionDays: number | null;
  features: string[];
}

/** What the organization can do today. `isOwner` = this profile owns the subscription (not a pool member). */
export interface EntitlementsResponse {
  profileId: string;
  hasSubscription: boolean;
  isOwner: boolean;
  planCode: PlanCode | null;
  status: EntitlementStatus;
  trialing: boolean;
  readOnly: boolean;
  /** False until the enforcement start date — gates let everything through, the UI only warns. */
  enforced: boolean;
  enforcementStart: string | null;
  features: string[];
  seatLimit: number | null;
  storageLimitBytes: number | null;
  invoicesPerMonth: number | null;
  portalClients: number | null;
  profilesIncluded: number | null;
  effectiveEnd: string | null;
  daysLeft: number | null;
  graceEndsAt: string | null;
}

/** A workspace's review policies (Velox agency settings, Team permissions). `updatedAt` null = still on the defaults. */
export interface WorkspaceSettingsResponse {
  workspaceId: string;
  /** The task's assigned editor may Approve & send their own cut to the client. */
  extendedEditorPermissions: boolean;
  /** Once a cut has been with the client, later rounds need an admin to send — even with extended permissions. */
  supervisorReviewEveryRound: boolean;
  /** VX-E06 — a parent goes to the client once the team approved every output; output decisions then reset. */
  advanceParentOnOutputsApproved: boolean;
  /** VX-E06 — client comments reopen the task for changes 30 minutes after their last one. */
  reopenAfterClientFeedback: boolean;
  /** VX-E06 — a revised cut goes back for review by itself once processed (what "Confirm fix done" does). */
  autoSubmitRevisedVersions: boolean;
  /** VX-R02 — when a client may download a deliverable. */
  clientDownloadPolicy: ClientDownloadPolicy;
  updatedById: string | null;
  updatedAt: string | null;
  // Status automation v2 (spec 7.1-7.4) — every switch is off until an admin turns it on.
  /** T2 actually acts: it is on AND C2 (`moveOnClientChanges`) is on. The screen greys T2 out while C2 is off. */
  reopenAfterClientFeedbackEffective: boolean;
  /** When T2 last started counting client comments (zone-less). Null while T2 is off. */
  reopenAfterClientFeedbackSince: string | null;
  /** C1 — a finished cut moves the task into review. */
  moveToReviewWhenReady: boolean;
  /** C2 — the client's "Request changes" moves the task. T2 needs it. */
  moveOnClientChanges: boolean;
  /** C3 — tasks past their deadline turn Overdue, and the 24h / 1h deadline reminders go out. */
  markOverdueAndRemind: boolean;
  /** T4 — editors can't drag or use the status menu; the guided buttons still work. */
  lockStatusForEditors: boolean;
  /**
   * Start gate (V102) — an editor opens an assigned task but sees none of its content until they press Start. Owners,
   * supervisors and the task's Manager are never gated. Absent from servers before V102: read as off.
   */
  requireStartToView?: boolean;
  /** T5 — master switch for the three idle reminders below. */
  remindWhenIdle: boolean;
  /** T5 · waiting for manager review (Submitted for review, Internal feedback fixed, Client feedback fixed). */
  idleManagerReviewEnabled: boolean;
  /** Whole days, 1-30. */
  idleManagerReviewDays: number;
  /** T5 · waiting for the editor's fix (Fixing internal feedback, Client requested changes). */
  idleEditorFixEnabled: boolean;
  idleEditorFixDays: number;
  /** T5 · waiting for the client (Sent to client) — the manager is reminded. */
  idleClientEnabled: boolean;
  idleClientDays: number;
  /**
   * Payroll round E2 (V87) — the Monthly rank adds each editor's adjustments of the period before ranking. Off by default:
   * task pay only, the order bonus tiers use. Bonuses already given never change.
   */
  monthlyRankCountsAdjustments: boolean;
}

/**
 * VX-R02 — ALWAYS: anything the client can see. AFTER_APPROVAL: only what they approved. MANUAL: nothing until the
 * team opens downloads for that task.
 */
export type ClientDownloadPolicy = "ALWAYS" | "AFTER_APPROVAL" | "MANUAL";

/** VX-R02 — a task's download grant, and the agency rule that says whether it is what decides right now. */
export interface ClientDownloadGrantResponse {
  taskId: string;
  granted: boolean;
  grantedAt: string | null;
  grantedById: string | null;
  policy: ClientDownloadPolicy;
}

/** VX-R02 — one account's own interface preferences. Null = the page's default. */
export interface UserPreferencesResponse {
  defaultProjectView: ProjectViewMode | null;
}

export type ProjectViewMode = "list" | "kanban" | "folders";

/** PATCH — an omitted field keeps its value. */
export interface UpdateWorkspaceSettingsRequest {
  extendedEditorPermissions?: boolean;
  supervisorReviewEveryRound?: boolean;
  advanceParentOnOutputsApproved?: boolean;
  reopenAfterClientFeedback?: boolean;
  autoSubmitRevisedVersions?: boolean;
  clientDownloadPolicy?: ClientDownloadPolicy;
  // Status automation v2 — C1-C3, T4, T5. Days are whole numbers 1-30 (else error 1520, nothing is saved).
  moveToReviewWhenReady?: boolean;
  moveOnClientChanges?: boolean;
  markOverdueAndRemind?: boolean;
  lockStatusForEditors?: boolean;
  /** Start gate — "Require Start before editors see a task" (Team permissions, same rules as T4). */
  requireStartToView?: boolean;
  remindWhenIdle?: boolean;
  idleManagerReviewEnabled?: boolean;
  idleManagerReviewDays?: number;
  idleEditorFixEnabled?: boolean;
  idleEditorFixDays?: number;
  idleClientEnabled?: boolean;
  idleClientDays?: number;
  /** Payroll round E2 — General › Payroll: "Count adjustments in the Monthly rank". */
  monthlyRankCountsAdjustments?: boolean;
}

/** VX-E06 — how long a client's comments must go quiet before "reopen after client feedback" acts. */
export const CLIENT_FEEDBACK_REOPEN_DELAY_MINUTES = 30;

/** Usage against each limit; a null limit means unlimited. */
export interface UsageResponse {
  seatsUsed: number;
  seatLimit: number | null;
  storageUsedBytes: number;
  storageLimitBytes: number | null;
  invoicesThisMonth: number;
  invoicesPerMonth: number | null;
  portalClients: number;
  portalClientsLimit: number | null;
  poolProfiles: number;
  profilesIncluded: number | null;
  enforced: boolean;
}

export interface SubscriptionResponse {
  id: string;
  ownerProfileId: string;
  planCode: PlanCode;
  status: SubscriptionStatus;
  billingInterval: BillingInterval;
  purchasedSeats: number | null;
  trialEndsAt: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  graceEndsAt: string | null;
  canceledAt: string | null;
  hasOverride: boolean;
  overrideSeats: number | null;
  overrideStorageBytes: number | null;
  overrideUntil: string | null;
  createdAt: string;
  /** Set during a pending downgrade: this plan stays in effect until `effectivePlanFrom`, then `planCode` applies. */
  retainedPlanCode: PlanCode | null;
  effectivePlanFrom: string | null;
}

/** One step in a subscription's history, newest first. `source` is who caused it (e.g. USER, WEBHOOK, ADMIN, SYSTEM). */
export interface SubscriptionEventResponse {
  id: string;
  type: string;
  fromStatus: SubscriptionStatus | null;
  toStatus: SubscriptionStatus | null;
  source: string | null;
  note: string | null;
  occurredAt: string;
}

/** Body of checkout and change-plan. `extraSeats` is 0–100. */
export interface CheckoutRequest {
  planCode: PlanCode;
  billingInterval: BillingInterval;
  extraSeats?: number;
}

export interface CheckoutResponse {
  subscriptionId: string;
  /** Redirect here. In billing mock mode it's a non-navigable `fake://` URL. */
  checkoutUrl: string;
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
  depositBalance: number | null;
  revenueUSD?: number | null;
  openRevenueUSD?: number | null;
  /** Whether the client can submit new task requests from their portal. */
  acceptsRequests: boolean;
  /**
   * VX-R08 — this brand's rule: a client link that shows its work must carry a password. A link without one doesn't
   * open, and an existing password can't be cleared while this is on.
   */
  requireLinkPassword?: boolean;
  /** V57 — the sidebar folder this brand is filed under; `null` = the tree's top level. Root clients only. */
  brandFolderId: string | null;
  /**
   * VX-NAV-TIMELINE — the project's own period, `yyyy-MM-dd`. Both null = automatic, where the project is
   * described by its tasks' deadlines (`firstDeadline`/`lastDeadline` on its progress) instead.
   */
  startDate?: string | null;
  endDate?: string | null;
  /** V60 — where the project stands, set by hand on the Project Level View; null = read from its tasks. */
  projectStage?: ProjectStage | null;
  /** VX-E01 — a client's brand or the agency's own; read on the root (a campaign follows its brand). */
  brandKind?: BrandKind;
  /** VX-E01 — the brand's image; null = initials. */
  logoUrl?: string | null;
  /** VX-E03 — the ready-made example brand (root only). */
  sample?: boolean;
  subsidiaries: ClientResponse[] | null;
}

/** VX-E03 — the example brand and its campaign; `created` false = it already existed and was reused. */
export interface SampleProjectResponse {
  brandId: number;
  projectId: number | null;
  created: boolean;
}

/** CLIENT: the client reviews and approves shared work. INTERNAL: the team's own — no portal, no client conversation. */
export type BrandKind = "CLIENT" | "INTERNAL";

/** `getClients(name, parentId)` — `workspaceId` is scoped by the path, not the body. */
export interface CreateClientRequest {
  name: string;
  /** Omit/null for a root client; set to create a sub-client under that parent. */
  parentId?: number | null;
  /** VX-E01 — a brand's kind (root only); omitted = CLIENT. */
  brandKind?: BrandKind;
  /** VX-NAV-TIMELINE — the project's period; give both or neither, and `endDate` may not precede `startDate`. */
  startDate?: string;
  endDate?: string;
  /**
   * Video review R1 (V07) — a new BRAND made from a brand folder's menu is filed in that folder by the create itself
   * (1412 when the folder is not this agency's; nothing is created then). Ignored for a project/campaign.
   */
  brandFolderId?: string | null;
}

/** Both null clears the period back to automatic. */
/** V60 — a project's stage on the Project Level View. */
export type ProjectStage = "IN_PROGRESS" | "IN_REVISIONS" | "CLIENT_APPROVAL" | "DONE" | "ARCHIVED";

export interface SetClientTimelineRequest {
  startDate: string | null;
  endDate: string | null;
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

/**
 * Turns portal task requests on/off for `clientId` (in the path). While off,
 * the portal rejects new requests with `PORTAL_REQUESTS_DISABLED` — for a root
 * client that covers every sub-client brand under its links too.
 */
export interface SetClientAcceptsRequestsRequest {
  acceptsRequests: boolean;
}

/**
 * V57 — one sidebar heading brands are filed under. Replaces the two fixed groups (RETAINER / ONE_OFF): an
 * agency names its own, and a folder exists before anything is in it.
 */
export interface BrandFolderResponse {
  id: string;
  name: string;
  /** Ascending; the tree shows folders in this order, then the brands with no folder. */
  position: number;
}

/** 1–60 characters, unique per agency (case-insensitive). */
export interface BrandFolderRequest {
  name: string;
}

/** A project's brief (V31) — rich-text HTML; `brief` and the stamps are null until one is written. */
export interface ClientBriefResponse {
  clientId: number;
  revision: number;
  brief: string | null;
  updatedAt: string | null;
  updatedById: string | null;
}

/** What a project link grants whoever opens it (V30 `ClientLink.access`). */
export type ClientLinkAccess = "VIEW" | "EDIT";

/** One row of a project's "Links & external resources" card. */
export interface ClientLinkResponse {
  id: string;
  clientId: number;
  url: string;
  label: string;
  access: ClientLinkAccess;
  createdAt: string;
  updatedAt: string;
}

/** Create or replace a link. The backend only accepts http(s) URLs with a host. */
export interface ClientLinkRequest {
  url: string;
  label: string;
  access: ClientLinkAccess;
}

/** `null` clears the group. Root clients only — a sub-client gets `CRM_CLIENT_GROUP_ROOT_ONLY`. */
/** `null` takes the brand out of its folder, back to the tree's top level. */
export interface SetBrandFolderRequest {
  brandFolderId: string | null;
}

// ─── CRM · Client share links (/crm/clients/{id}/share-links) ───────────────

/**
 * A share link row. `url` (`/share/{rawToken}`) is only ever populated on the
 * create response — the backend stores a hash of the token, not the token, so
 * a link that wasn't copied at creation time cannot be recovered and has to be
 * revoked and re-created.
 */
export interface ClientShareLinkResponse {
  id: string;
  clientId: number;
  url: string | null;
  createdAt: string;
  revokedAt: string | null;
  expiresAt: string | null;
  lastAccessedAt: string | null;
  accessCount: number;
  /** VX-D28 — what the link lets its holder do. Absent from API builds older than the field. */
  role?: PortalLinkRole;
  /** VX-D28 — the invited guest this link belongs to; null = the project's general link. */
  guestEmail?: string | null;
  /** VX-R08 — whether this link carries a password. Without one it stays shut while the brand requires it. */
  hasPassword?: boolean;
}

/** VX-D28 — Viewer reads; Commenter also comments; Approver also approves or asks for changes. */
export type PortalLinkRole = "VIEWER" | "COMMENTER" | "APPROVER";

/** Body of creating a link (with a guest email: that guest's own link, emailed to them) or changing one. */
export interface ShareLinkAccessRequest {
  role: PortalLinkRole;
  /** Null = never expires. Counted from now. */
  expiresInDays: number | null;
  guestEmail?: string;
  /** Update only: keep the link's current expiry (a role change alone). */
  keepExpiry?: boolean;
}

/** An empty/absent `passphrase` clears the passphrase rather than doing nothing. */
export interface SetShareLinkPassphraseRequest {
  passphrase?: string;
}

// ─── Client request inbox (F10, /api/v1/workspaces/{id}/client-requests) ────

/** Postgres enum. No code path sets `REVIEWING` yet — the inbox shows NEW in practice. */
export type ClientRequestStatus = "NEW" | "REVIEWING" | "ACCEPTED" | "REJECTED";

/**
 * One inbox row — only the triage fields, not the full intake form. Dates are
 * zone-less `LocalDateTime` strings, parsed as local time.
 */
export interface ClientRequestSummaryResponse {
  id: string;
  clientId: number | null;
  title: string;
  videoList: string | null;
  desiredType: string | null;
  /** V103 — ISO instant with `Z` (before: zone-less Vietnam wall time). Read through lib/deadline.ts. */
  desiredDeadline: string | null;
  /** V103 — the whole day in `desiredDeadlineTimeZone`. */
  desiredDeadlineAllDay?: boolean;
  desiredDeadlineTimeZone?: string | null;
  status: ClientRequestStatus;
  /** "SHARE_LINK" today. */
  submittedVia: string;
  createdAt: string;
}

/**
 * One request's full intake form, for the inbox detail sheet. Free-text fields are
 * sanitized plain text (not HTML); link-ish fields are whatever the client typed.
 */
export interface ClientRequestDetailResponse extends ClientRequestSummaryResponse {
  rawFootage: string | null;
  collectFile: string | null;
  bRoll: string | null;
  refs: string | null;
  submitFolder: string | null;
  script: string | null;
  notes: string | null;
  reviewedById: string | null;
  reviewedAt: string | null;
  rejectionNote: string | null;
  /** Set once the request has been accepted into a Task. */
  taskId: string | null;
}

export interface ClientRequestAcceptResponse {
  requestId: string;
  /** The Task created from the request — unassigned, "Đang đợi giao". */
  taskId: string;
  success: boolean;
}

export interface RejectClientRequestRequest {
  /** Optional, max 10000 characters. */
  note?: string;
}

// ─── Client portal (/api/v1/portal/share/{token}) ───────────────────────────

/**
 * Client-facing status vocabulary. Deliberately not the internal task status —
 * the backend derives this so the team's own A2…A7 pipeline stays private.
 */
export type PortalTaskStatus =
  | "IN_PROGRESS"
  | "AWAITING_REVIEW"
  | "APPROVED"
  | "CHANGES_REQUESTED"
  | "CLOSED";

export interface PortalTask {
  id: string;
  title: string;
  status: PortalTaskStatus;
  /** Drives the Action Tray — the client has something to approve or answer. */
  needsYourAction: boolean;
  /**
   * V103 — the due moment, ISO-8601 with `Z` (servers before V103: a zone-less Vietnam wall time, T00:00:00 = all day).
   * Read it through lib/deadline.ts, never `new Date(deadline)`.
   */
  deadline: string | null;
  /** V103 — the whole day `deadlineDate` in `deadlineTimeZone` (due at its last second). Absent before V103. */
  deadlineAllDay?: boolean;
  /** V103 — IANA zone of whoever set the deadline; null without one. */
  deadlineTimeZone?: string | null;
  /** V103 — the deadline's date in `deadlineTimeZone` ("yyyy-MM-dd"); for an all-day one, THE date picked. */
  deadlineDate?: string | null;
  /** Review page for the deliverable, when one has been sent to the client. */
  productLink: string | null;
  clientFeedback: string | null;
  clientReviewedAt: string | null;
  workspaceId: string;
  clientId: number;
  /** The latest output as sent to the client — absent while the work is internal or has no output yet. */
  deliverable?: PortalDeliverable | null;
  /** Round B — the task's payroll period (its name is in `PortalSnapshotResponse.periods`); null = none. */
  payrollPeriodId?: string | null;
}

/** A deliverable card's media. `playbackId`/`thumbnailToken` are both set only for a ready video. */
export interface PortalDeliverable {
  versionNumber: number;
  sizeBytes: number | null;
  mediaKind: string | null;
  durationMs: number | null;
  uploadedAt: string | null;
  playbackId: string | null;
  thumbnailToken: string | null;
}

/** The filtered bank block — six whitelisted fields, not the raw billing snapshot. */
export interface PortalBillingInfo {
  beneficiaryName: string | null;
  bankName: string | null;
  accountNumber: string | null;
  swiftCode: string | null;
  address: string | null;
  currency: string | null;
}

export interface PortalInvoiceItem {
  description: string;
  quantity: number;
  /** The invoice's RATE column. */
  unitPrice: number;
  /** The invoice's AMOUNT column (net of the line discount). */
  amount: number;
  /** V99 — per-line discount in percent; null/absent = none. */
  discountPercent?: number | null;
  /** V99 — the group row the line prints under; null/absent = none. */
  groupLabel?: string | null;
}

/** V99 — a name / address / email block frozen on an issued invoice. */
export interface PortalParty {
  name: string | null;
  address: string | null;
  email: string | null;
}

export interface PortalInvoice {
  id: string;
  invoiceNumber: string;
  issueDate: string | null;
  dueDate: string | null;
  subtotal: number;
  totalDue: number;
  currency: string | null;
  status: string;
  billing: PortalBillingInfo | null;
  items: PortalInvoiceItem[];
  downloadable: boolean;
  workspaceId: string;
  clientId: number;
  /** Round B — the payroll period the invoice bills, and that period's current name; null = none. */
  payrollPeriodId?: string | null;
  payrollPeriodName?: string | null;
  // ---- Invoice editor (V99): the sheet as frozen at issue. Null/absent on invoices issued before — render as before. ----
  title?: string | null;
  dueDateLabel?: string | null;
  poReference?: string | null;
  notes?: string | null;
  terms?: string | null;
  /** An http(s) link validated at issue. */
  paymentLink?: string | null;
  discountPercent?: number | null;
  /** 0/null = no Discount row. */
  discountAmount?: number | null;
  taxPercent?: number | null;
  /** 0/null = no Tax row. */
  taxAmount?: number | null;
  /** The "Less Deposit" figure exactly as the PDF prints it; 0 = no row. Absent from older API builds. */
  depositApplied?: number | null;
  currencyScale?: number | null;
  billTo?: PortalParty | null;
  issuer?: PortalParty | null;
}

/**
 * Round B (breaking meaning): a PAYROLL PERIOD named by this snapshot's `tasks[]` / `invoices[]` — grouped by workspace
 * (newest workspace first), each workspace's periods newest first. Labels only (no status, dates or money). It is NOT
 * the new-request wizard's list any more: that is `PortalSnapshotResponse.workspaces`.
 */
export interface PortalPeriod {
  id: string;
  name: string;
  /** The workspace the period belongs to. */
  workspaceId?: string;
}

/** Round B — one of the link's ACTIVE workspaces (newest first): what a new request is filed under (`workspaceId`). */
export interface PortalWorkspace {
  id: string;
  name: string;
}

/** A brand the link covers: its own client (`parentId` null) plus that client's sub-clients. */
export interface PortalBrand {
  id: number;
  name: string;
  parentId: number | null;
  /**
   * The team's "Receive requests" switch for this brand. Off on the link's own
   * client blocks every brand under it. Absent from API builds older than the
   * field — treat that as on.
   */
  acceptsRequests?: boolean;
}

export interface PortalSnapshotResponse {
  tasks: PortalTask[];
  invoices: PortalInvoice[];
  /** Round B: the payroll periods of the tasks and invoices shown (see PortalPeriod) — not the request wizard's list. */
  periods: PortalPeriod[];
  /** Round B: the new-request wizard's picker (what `periods` was before). Absent from older API builds. */
  workspaces?: PortalWorkspace[];
  brands: PortalBrand[];
  /** Absent from API builds older than the field — use the defaults (lib/portal-appearance). */
  appearance?: PortalAppearance;
  /** VX-D28 — what this link may do. Absent from older API builds (they allowed both). */
  access?: PortalAccess;
}

export interface PortalAccess {
  canComment: boolean;
  canApprove: boolean;
}

export type PortalTheme = "LIGHT" | "DARK";

/** How the agency set its client portal to look (Agency settings → Client portal). */
export interface PortalAppearance {
  agencyName: string | null;
  logoUrl: string | null;
  /** `#rgb` / `#rrggbb`, null = the default colour. */
  accent: string | null;
  /** What a first visit opens in; the client can switch after. */
  theme: PortalTheme;
  /** The greeting + "N pieces are ready" block on the portal home. */
  showProjectHeader: boolean;
  /** That block starts folded to one line. */
  headerCollapsed: boolean;
  /** The agency's logo and name in the top bar (off = a neutral mark). */
  showAgencyBranding: boolean;
  /** VX-R03 — white label (a plan feature): no HustlyTasker mark anywhere the client looks. */
  hideProductMark?: boolean;
}

/**
 * `submitClientRequest` body. `workspaceId` must be one of the snapshot's
 * `periods`; `clientId` one of its `brands` (omit it for the link's own
 * client). Every text field is sanitized (HTML-escaped) server-side, so send
 * plain text only.
 */
export interface SubmitClientRequestRequest {
  workspaceId: string;
  clientId?: number;
  /** Required, max 500. */
  title: string;
  /** Max 5000. */
  videoList?: string;
  /** Max 200. */
  desiredType?: string;
  /** A moment with its offset (V103), or the legacy zone-less Vietnam wall time — lib/deadline.ts `desiredDeadlinePayload`. */
  desiredDeadline?: string;
  /** V103 — an all-day date ("yyyy-MM-dd") instead of `desiredDeadline`. */
  desiredDeadlineDate?: string;
  desiredDeadlineAllDay?: boolean;
  /** V103 — IANA zone; the portal defaults to Asia/Ho_Chi_Minh without it. */
  desiredDeadlineTimeZone?: string;
  /** Max 5000. */
  rawFootage?: string;
  /** Max 2000. */
  collectFile?: string;
  /**
   * Max 5000. Exactly `bRoll` — verified against the running API (Jackson 3):
   * a lowercase `broll` key is silently ignored, not rejected.
   */
  bRoll?: string;
  /** Max 5000. */
  refs?: string;
  /** Max 20000. */
  script?: string;
  /** Max 5000. */
  notes?: string;
}

export interface PortalClientRequestResponse {
  requestId: string;
  success: boolean;
}

/** One request the client filed through the portal, as they see it again on the Requests page. */
export interface PortalRequestSummary {
  id: string;
  title: string;
  videoList: string | null;
  desiredType: string | null;
  /** V103 — ISO instant with `Z` (before: zone-less Vietnam wall time). Read through lib/deadline.ts. */
  desiredDeadline: string | null;
  /** V103 — the whole day in `desiredDeadlineTimeZone`. */
  desiredDeadlineAllDay?: boolean;
  desiredDeadlineTimeZone?: string | null;
  clientId: number | null;
  workspaceId: string;
  status: ClientRequestStatus;
  /** The team's reason when declined — written for the client to read. */
  rejectionNote: string | null;
  /** The task created from it, once accepted. */
  taskId: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

/** One READY version of a file on a task the client requested (accepted request → task). */
export interface PortalDocumentResponse {
  versionId: string;
  assetId: string;
  /** The requested task the file belongs to — the Files page groups by it. */
  taskId: string | null;
  fileName: string;
  versionNumber: number;
  currentVersion: boolean;
  mediaKind: ReviewMediaKind | null;
  sizeBytes: number | null;
  mimeType: string | null;
  uploadedAt: string | null;
  /** 15-minute presigned URL to the original image. Images on their current version only; videos are always null. */
  previewUrl: string | null;
}

/** A short-lived presigned URL for one document version. */
export interface PortalDocumentLink {
  versionId: string;
  url: string;
}

export interface PortalCommentResponse {
  id: string;
  taskId: string;
  authorType: string;
  clientId: number | null;
  body: string;
  createdAt: string | null;
  editedAt: string | null;
  parentId: string | null;
  /** Emoji → count. */
  reactions: Record<string, number>;
}

export interface UnlockPortalRequest {
  passphrase: string;
}

export interface UnlockPortalResponse {
  unlockToken: string;
}

export interface RequestChangesRequest {
  feedback: string;
}

export interface PostTaskCommentRequest {
  body: string;
  parentId?: string;
}

export interface RequestNotifyEmailRequest {
  email: string;
}

export interface VerifyNotifyEmailRequest {
  code: string;
}

export interface PortalNotifySubscriptionResponse {
  status: string;
  message: string;
}

/** Three scores from 1 to 5, plus an optional note (max 5000). */
export interface SubmitPortalRatingRequest {
  creativeQuality: number;
  responsiveness: number;
  communication: number;
  qualitativeFeedback?: string;
}

export interface PortalUnsubscribePreviewResponse {
  /** Partly masked on purpose. */
  maskedEmail: string | null;
  alreadyUnsubscribed: boolean;
}

// ─── Velox HQ (/api/v1/profiles/{profileId}/hq) — the agency's internal boards, team only ───

export interface HqPerson {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface HqBoard {
  id: string;
  name: string;
  description: string | null;
  /** null = not in a folder. */
  folderId: string | null;
  /** null when the creator's account is gone. */
  createdBy: HqPerson | null;
  createdAt: string;
  updatedAt: string;
  /** Cards on the board, across every stage. */
  itemCount: number;
  /** The caller may rename, move or delete it (its creator, or an agency admin). */
  canEdit: boolean;
  /** VX-R14 — who may open it: the whole team, or a named list (plus agency admins and its creator). */
  visibility: HqBoardVisibility;
  /** How many people are named on it; 0 while it's a TEAM board. */
  memberCount: number;
}

export type HqBoardVisibility = "TEAM" | "MEMBERS";

/**
 * VX-R14 — one board's access. `members` is the list the screen edits; `alwaysAllowed` is everyone the rule lets in
 * regardless (the agency's admins, and the board's creator), so the screen can show the real effective access.
 */
export interface HqBoardAccess {
  boardId: string;
  boardName: string;
  visibility: HqBoardVisibility;
  members: HqPerson[];
  alwaysAllowed: HqPerson[];
  /** The caller may change this — the board's creator, or an agency admin. */
  canEdit: boolean;
}

/** A column of an HQ board — named by the team, with no status meaning attached. */
export interface HqStage {
  id: string;
  name: string;
  sortOrder: number;
}

/** A card on an HQ board. `canDelete`: its creator, or an agency admin. */
export interface HqItem {
  id: string;
  stageId: string;
  title: string;
  notes: string | null;
  assignee: HqPerson | null;
  createdBy: HqPerson | null;
  sortOrder: number;
  /** `YYYY-MM-DD`, or null. */
  dueDate: string | null;
  /** "Add field" pairs; empty when none. */
  fields: HqField[];
  createdAt: string;
  updatedAt: string;
  canDelete: boolean;
}

export interface HqBoardContent {
  board: HqBoard;
  /** Left to right. */
  stages: HqStage[];
  /** Each carries its stage and position. */
  items: HqItem[];
}

export interface CreateHqItemRequest {
  stageId: string;
  /** Required — HQ boards don't collect "Untitled" rows. */
  title: string;
  notes?: string | null;
  assigneeId?: string | null;
}

/** Omit a field to keep it; `notes`/`assigneeId`/`dueDate` null clears it; `fields` replaces them all. */
export interface UpdateHqItemRequest {
  title?: string;
  notes?: string | null;
  assigneeId?: string | null;
  dueDate?: string | null;
  fields?: HqField[] | null;
}

/** One "Add field" pair on an HQ item. Label up to 40, value up to 500, at most 20 per item. */
export interface HqField {
  label: string;
  value: string;
}

/** The HQ item page: the item, its board and stages, and its document (see `saveHqDocument`). */
export interface HqItemDetail {
  item: HqItem;
  board: { id: string; name: string };
  stages: HqStage[];
  /** Rich text as stored — sanitize before showing. */
  document: string | null;
  /** Send back as `baseVersion` when saving. */
  documentVersion: number;
  documentUpdatedAt: string | null;
  documentUpdatedBy: HqPerson | null;
  announcedAt: string | null;
  announcedBy: HqPerson | null;
  /** Saved since the last "Notify team". */
  unannounced: boolean;
  commentCount: number;
  fileCount: number;
}

export interface HqDocumentSaved {
  documentVersion: number;
  documentUpdatedAt: string;
  unannounced: boolean;
}

export interface HqComment {
  id: string;
  author: HqPerson | null;
  body: string;
  createdAt: string;
  canDelete: boolean;
}

/** One history line. `kind`: CREATED, RENAMED, MOVED, ASSIGNED, DUE_DATE, FIELDS, DOCUMENT_EDITED, ANNOUNCED, FILE_ADDED, FILE_REMOVED. */
export interface HqActivity {
  id: string;
  kind: string;
  detail: string | null;
  actor: HqPerson | null;
  createdAt: string;
}

export interface HqFile {
  id: string;
  fileName: string;
  contentType: string | null;
  sizeBytes: number;
  uploadedBy: HqPerson | null;
  createdAt: string;
  canDelete: boolean;
}

/** VX-E20 — a file on the board's Files tab. Files live on items; this carries the item it's on. */
export interface HqBoardFile {
  file: HqFile;
  itemId: string;
  itemTitle: string;
}

export interface HqFolder {
  id: string;
  name: string;
  boardCount: number;
  canEdit: boolean;
}

export interface HqOverview {
  /** By name. */
  folders: HqFolder[];
  /** Most recently updated first. */
  boards: HqBoard[];
}

export interface CreateHqBoardRequest {
  /** 1–120 characters. */
  name: string;
  /** Up to 300. */
  description?: string | null;
  folderId?: string | null;
  /**
   * VX-R13 — the columns the board starts with, in order (up to 20, 60 characters each). Column names only: no cards
   * are created. Omitted or empty means the default To do / In progress / Done.
   */
  stages?: string[];
}

/** Omit a field to keep it; `description: null` clears it, `folderId: null` takes the board out of its folder. */
export interface UpdateHqBoardRequest {
  name?: string;
  description?: string | null;
  folderId?: string | null;
}

// ─── Velox Storage (/api/v1/review/storage) ───

/**
 * Where an agency's stored bytes go, across all its workspaces. `countedBytes` is what it adds to the plan's storage
 * (everything but the trash). `otherBytes` should be 0 — review bytes none of the categories explains.
 */
export interface StorageBreakdown {
  deliverablesBytes: number;
  rawSourcesBytes: number;
  oldVersionsBytes: number;
  commentImagesBytes: number;
  otherBytes: number;
  hqFilesBytes: number;
  trashBytes: number;
  countedBytes: number;
  trashRetentionDays: number;
  /** "Where your storage goes": live review bytes per brand (projects roll up into it), biggest first; null = no client. */
  byBrand: StorageBrandUsage[];
}

export interface StorageBrandUsage {
  clientId: string | null;
  name: string | null;
  bytes: number;
  files: number;
}

export type StorageCategory = "DELIVERABLE" | "RAW_SOURCE";

/** One file the Storage finder found — its current version, and what all its versions take up. */
export interface StorageFile {
  assetId: string;
  name: string;
  mediaKind: ReviewMediaKind;
  category: StorageCategory;
  versionNumber: number | null;
  versionCount: number;
  sizeBytes: number;
  /** Every live version together — what deleting the file would free. */
  totalBytes: number;
  folderId: string;
  clientId: string | null;
  clientName: string | null;
  taskId: string | null;
  taskTitle: string | null;
  updatedAt: string;
}

export interface StorageFileSearch {
  files: StorageFile[];
  /** More matched than were returned — narrow the filters. */
  truncated: boolean;
}

export interface StorageFileSearchParams {
  q?: string;
  category?: StorageCategory;
  clientId?: string;
  mediaKind?: ReviewMediaKind;
  minBytes?: number;
  /** Zone-less ISO date-time. */
  since?: string;
  sort?: "size" | "updated" | "name";
  limit?: number;
}

// ─── Velox production analytics (/api/v1/workspaces/{ws}/production-analytics) ───

export type ProductionStage = "waiting" | "assigned" | "inProgress" | "review" | "clientReview" | "overdue" | "completed";

/**
 * One workspace's pipeline in numbers, filters applied. Each task counts once (its outputs/versions are files, never
 * extra tasks); cancelled and archived tasks are left out. With a date range, a task is in it by its due date — or,
 * with none, by when it was created. Round B: only the tasks of one payroll period scope (the `ReportPeriodScope`
 * fields say which; the filters apply inside it — send `periodId: "all"` for a date range across periods).
 */
export interface ProductionAnalytics extends ReportPeriodScope {
  from: string | null;
  to: string | null;
  tasks: number;
  completed: number;
  /** Completed tasks that had a due date — the base of the on-time rate. */
  completedWithDueDate: number;
  /** …of which reached "Hoàn tất" (the last time) on or before it. */
  onTimeCompleted: number;
  awaitingInternalReview: number;
  awaitingClientReview: number;
  /** Open tasks past their due date (or marked overdue). */
  overdue: number;
  pipeline: Record<ProductionStage, number>;
  /** Busiest first. */
  team: { userId: string; name: string; avatarUrl: string | null; open: number; overdue: number; completed: number }[];
  unassignedOpen: number;
  /** VX-E17 — the zone due dates and completion times are read in (the server's). */
  timeZone?: string;
}

export interface ProductionAnalyticsParams {
  projectFolderId?: string;
  /** `yyyy-MM-dd`, inclusive. */
  from?: string;
  to?: string;
  assigneeId?: string;
  /** A brand includes its campaigns. */
  clientId?: number;
  /** Round B — a period id or `"all"`; absent = the default period (newest OPEN, else newest, else whole workspace). */
  periodId?: PayrollReportPeriod;
}

/** GET/PUT /api/v1/tasks/{id}/document — a Document task's text (raw HTML: sanitize before showing). */
export interface TaskDocumentResponse {
  taskId: string;
  html: string | null;
  /** Quote it on the next save; a stale one is refused (TASK_DOCUMENT_CONFLICT). */
  documentVersion: number;
  documentUpdatedAt: string | null;
  documentUpdatedBy: { userId: string; name: string; avatarUrl: string | null } | null;
  /** Workspace admin or the task's current assignee. */
  canEdit: boolean;
}

// ─── Velox document review (VX-E04) ───

type DocumentPerson = { userId: string; name: string; avatarUrl: string | null };

/** "Version n" of a Document task: its text frozen. `html` only when one version is fetched. */
export interface DocumentRevisionResponse {
  number: number;
  html: string | null;
  createdAt: string;
  createdBy: DocumentPerson | null;
}

export type DocumentCommentKind = "COMMENT" | "SUGGESTION";
export type DocumentCommentStatus = "OPEN" | "RESOLVED" | "ACCEPTED" | "REJECTED";

/**
 * A note anchored to the words it is about: the quote, a little text either side (to tell repeats apart), its offset
 * in the plain text, and the version on screen (0 = before the first version). Replies carry `parentId`, no anchor.
 */
export interface DocumentCommentResponse {
  id: string;
  parentId: string | null;
  kind: DocumentCommentKind;
  revision: number;
  quote: string | null;
  quotePrefix: string | null;
  quoteSuffix: string | null;
  quoteStart: number | null;
  /** SUGGESTION: the replacement for the quote ("" = delete it). */
  suggestion: string | null;
  body: string;
  status: DocumentCommentStatus;
  author: DocumentPerson | null;
  resolvedBy: DocumentPerson | null;
  resolvedAt: string | null;
  createdAt: string;
  /** Resolve / reopen a comment: its author or someone who may edit the text. */
  canResolve: boolean;
  /** Accept / reject an open suggestion: someone who may edit the text. */
  canDecide: boolean;
  canDelete: boolean;
}

export interface DocumentCommentRequest {
  kind?: DocumentCommentKind;
  parentId?: string;
  revision?: number;
  quote?: string;
  quotePrefix?: string;
  quoteSuffix?: string;
  quoteStart?: number;
  suggestion?: string;
  body?: string;
}

// ─── Velox discussions (VX-D29 dock, VX-D30 page) ───

/**
 * PROJECT: the team's talk about a project ("project:{clientId}"). CLIENT: a brand's conversation its client also
 * sees on the portal ("client:{brandId}"). DIRECT: two teammates ("dm:{otherUserId}").
 */
/** GLOBAL is the agency-wide team channel, key "global". */
export type DiscussionChannelKind = "PROJECT" | "CLIENT" | "DIRECT" | "GLOBAL";

export interface DiscussionPerson {
  userId: string;
  name: string;
  avatarUrl: string | null;
}

/** A referenced task as it is now; `available` false once it's gone or no longer in the project. */
export interface DiscussionTaskRef {
  id: string;
  title: string | null;
  status: string | null;
  available: boolean;
}

/** A referenced brand/project as it is now. */
export interface DiscussionProjectRef {
  id: number;
  name: string | null;
  available: boolean;
}

export interface DiscussionMessage {
  id: string;
  /** The teammate who wrote it; null for a message the client wrote on the portal (see `clientAuthor`). */
  author: DiscussionPerson | null;
  /** The client's signature — a guest's email, or the brand's name. */
  clientAuthor: string | null;
  /** Plain text — render as text (the app's own **bold** / _italic_ / `code` only). */
  body: string;
  createdAt: string;
  mine: boolean;
  mentions: DiscussionPerson[];
  tasks: DiscussionTaskRef[];
  projects: DiscussionProjectRef[];
}

export interface DiscussionChannel {
  key: string;
  kind: DiscussionChannelKind;
  title: string;
  /** The client reads this channel too (a brand's client conversation). */
  guestsCanSee: boolean;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  unread: number;
}

/** A page of one channel, oldest first. `unread`: messages by others since the last read, before this read. */
export interface DiscussionThread {
  /** The channel's project/brand — null for a direct message. */
  projectId: number | null;
  projectName: string | null;
  channel: DiscussionChannel;
  messages: DiscussionMessage[];
  hasMore: boolean;
  lastReadAt: string | null;
  unread: number;
}

export interface DiscussionFeed {
  items: { channel: DiscussionChannel; message: DiscussionMessage }[];
  hasMore: boolean;
}

export interface PostDiscussionMessageRequest {
  body: string;
  mentionIds?: string[];
  taskIds?: string[];
  /** Brands/projects referenced with '#'. */
  projectIds?: number[];
}

/** The portal's view of the brand's conversation with the team (VX-D30). */
export interface PortalConversationMessage {
  id: string;
  body: string;
  createdAt: string;
  /** Written on the portal; otherwise by the team. */
  fromClient: boolean;
  authorName: string;
}

export interface PortalConversationPage {
  messages: PortalConversationMessage[];
  hasMore: boolean;
}

/** GET /api/v1/profiles/{id}/onboarding (VX-E02) — the four first steps, each true once it really happened. */
export interface OnboardingProgress {
  brand: boolean;
  /** A cut was uploaded on a task. */
  deliverable: boolean;
  /** A portal link or a review link was ever issued. */
  clientAccess: boolean;
  /** The client approved, asked for changes, or commented. */
  clientFeedback: boolean;
  /** A client brand to continue with. */
  brandId: number | null;
  /** The newest task, to upload a cut to. */
  taskId: string | null;
}

// ─── Agency notification defaults (VX-E18) ───

export type AgencyNotificationEvent =
  | "TASK_ASSIGNED"
  | "INTERNAL_REVIEW_REQUESTED"
  | "INTERNAL_CHANGES_REQUESTED"
  | "CLIENT_APPROVAL_REQUESTED"
  | "CLIENT_FEEDBACK_RECEIVED"
  | "TASK_COMPLETED"
  // Status automation v2 (W5-A): two switchable rows, then the always-on (locked) rows.
  | "TASK_STARTED"
  | "VERSION_READY"
  | "VERSION_FAILED"
  | "CLIENT_LINK_REVOKED"
  | "SUBMITTED_WITHOUT_START"
  | "TASK_OVERDUE"
  | "DEADLINE_REMINDER"
  | "TASK_IDLE_REMINDER";

export type AgencyNotificationChannel = "EMAIL" | "IN_APP" | "SLACK" | "WHATSAPP";

/** One cell of the matrix. `available`: a send exists for it (else greyed, can't change). No saved row = on. */
export interface AgencyNotificationCell {
  event: AgencyNotificationEvent;
  channel: AgencyNotificationChannel;
  available: boolean;
  enabled: boolean;
  /** The row always sends (required by the workflow): shown on, never switched — a PUT for it is refused (400). */
  locked: boolean;
}

// ─── Status automation v2 — task detail (spec §4, §9.6, §10, §14) ───────────

/** `POST /api/v1/tasks/{taskId}/submit` — the guided "Submit for review". `productLink` null keeps the current link. */
export interface SubmitTaskRequest {
  version: number;
  productLink?: string;
  notes?: string;
}

export type TaskStatusHistoryOutcome = "CHANGED" | "SKIPPED";
export type TaskStatusHistorySkipReason =
  | "TASK_CLOSED"
  | "NOT_A_VALID_PREDECESSOR"
  | "LOST_OPTIMISTIC_LOCK"
  | "VERSION_TRASHED"
  | "SWITCH_OFF"
  | "NOT_PERMITTED"
  | "ALREADY_IN_STATE"
  | "OTHER";
export type TaskStatusHistoryTrigger =
  | "VIDEO_READY"
  | "CLIENT_REQUEST_CHANGES"
  | "CLIENT_APPROVE"
  | "CLIENT_SILENCE"
  | "CRON_DEADLINE"
  | "CRON_IDLE"
  | "TIMER"
  | "MANUAL"
  | "DRAG"
  | "BULK"
  | "AI"
  | "PORTAL"
  | "ROLLOVER"
  | "ASSIGNMENT"
  | "MARKETPLACE"
  | "GUIDED_BUTTON"
  | "OTHER";
export type TaskStatusHistorySwitchCode = "C1" | "C2" | "C3" | "T1" | "T2" | "T3" | "T4" | "T5" | "ALWAYS_ON";
export type TaskStatusHistoryActorType = "USER" | "CLIENT" | "SYSTEM" | "AI";

/**
 * `GET /api/v1/tasks/{taskId}/status-history` — one line of a task's status history (spec §14), oldest first. Staff only:
 * never render it on a client page. Codes are machine values (new ones may appear — treat unknown codes gracefully).
 * On a SKIPPED row `toStatus` is where the automation WOULD have moved the task. `actorEmail` reaches admins only.
 */
export interface TaskStatusHistoryResponse {
  id: string;
  taskId: string;
  /** Null on the task's first row (creation). */
  fromStatus: string | null;
  toStatus: string;
  outcome: TaskStatusHistoryOutcome | string;
  skipReason: TaskStatusHistorySkipReason | string | null;
  trigger: TaskStatusHistoryTrigger | string | null;
  /** Null for a manual move. */
  switchCode: TaskStatusHistorySwitchCode | string | null;
  actorType: TaskStatusHistoryActorType | string | null;
  actorUserId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  assetId: string | null;
  versionId: string | null;
  versionNumber: number | null;
  reason: string | null;
  /** Server clock (UTC) without a zone; the API client adds the `Z` (it ends in `At`). Show it in Vietnam time. */
  createdAt: string;
}

// `MyPendingPayResponse` (GET …/payroll/me/pending) moved to the payroll periods section above: it is per period now.

// ─── Status automation v2 — board and list (spec §9.6, §10, §13, §14) ───────

/** Spec v2 §14 — which control made a manual status change; only the history row differs. Omitted = MENU. */
export type TaskStatusChangeVia = "DRAG" | "MENU";

// ─── Client contacts & personal invites (status automation v2, W5-C) ───

/** A channel a client contact can hear from the agency on. WhatsApp is simulated until the agency connects it. */
export type ClientContactChannel = "EMAIL" | "WHATSAPP" | "SLACK";

/**
 * GET/POST/PUT /api/v1/workspaces/{workspaceId}/crm/clients/{clientId}/contacts — OWNER/ADMIN only (PII). The Slack
 * webhook is a secret: only whether it is set and its last 4 characters ever come back.
 */
export interface ClientContactResponse {
  id: string;
  /** The brand (root client). */
  clientId: number;
  /** A project (sub-client) of the brand; null = the whole brand. */
  projectId: number | null;
  name: string;
  email: string | null;
  /** E.164, e.g. "+84901234567". */
  phoneE164: string | null;
  slackWebhookConfigured: boolean;
  slackWebhookLast4: string | null;
  emailEnabled: boolean;
  whatsappEnabled: boolean;
  slackEnabled: boolean;
  /** The person used the unsubscribe link of a client email: nothing is emailed to that address. */
  emailUnsubscribed: boolean;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

/**
 * Create (POST) or replace (PUT) a contact. Every field is written as sent, except `slackWebhookUrl`: on PUT `null`
 * keeps the stored webhook, `""` removes it and a value replaces it. A toggle needs its address (else 1584).
 */
export interface ClientContactRequest {
  name: string;
  email?: string | null;
  /** E.164 after removing spaces, dots, dashes and brackets: "+84 90 123 4567" is fine. */
  phone?: string | null;
  /** https://hooks.slack.com/services/... only. */
  slackWebhookUrl?: string | null;
  projectId?: number | null;
  emailEnabled?: boolean;
  whatsappEnabled?: boolean;
  slackEnabled?: boolean;
  note?: string | null;
}

/** ACTIVE = never opened. */
export type ClientInviteStatus = "ACTIVE" | "OPENED" | "REVOKED" | "CONTACT_ARCHIVED";

/** GET/POST /api/v1/tasks/{taskId}/client-invites — never the token or the personal link. */
export interface ClientInviteResponse {
  id: string;
  taskId: string;
  contactId: string;
  contactName: string;
  contactProjectId: number | null;
  /** Enabled, with an address, email not unsubscribed. */
  channels: ClientContactChannel[];
  status: ClientInviteStatus;
  /** POST only: the contact already had a live invite on this task (no second link was made). */
  reused: boolean | null;
  createdById: string | null;
  createdAt: string;
  lastOpenedAt: string | null;
  revokedAt: string | null;
}

/** POST /api/v1/tasks/{taskId}/client-invites — 1 to 20 contacts. */
export interface CreateClientInvitesRequest {
  contactIds: string[];
}

// ─── Status automation v2 — the sending flow and the client pages (FE-C) ───

/** POST /api/v1/client-invites/open — what a personal link (`/r/i/{token}`) opens. */
export type ClientInviteLandingStatus = "READY" | "NOTHING_TO_REVIEW";

export interface ClientInviteLandingResponse {
  status: ClientInviteLandingStatus;
  /** READY only: the client link to land on. */
  slug: string | null;
  /** READY only: the new guest session (`X-Guest-Token`), shown this once. */
  guestToken: string | null;
  /** READY on a password link only (`X-Share-Unlock-Token`). */
  unlockToken: string | null;
  /** The contact's own name, both states. */
  name: string | null;
  /** READY only; null when the contact has no email. */
  email: string | null;
  agencyName: string | null;
  agencyLogoUrl: string | null;
}

/** GET (preview) / POST (opt out) /api/v1/client-contacts/unsubscribe. */
export interface ClientContactUnsubscribeResponse {
  /** Partly masked on purpose. */
  maskedEmail: string | null;
  unsubscribed: boolean;
}

// ---- Video review 2026-10-14, round R0 — member access (D1, D6; SPEC.md §2.1 / §3.1) ----

/** The seven per-person keys. The three VIEW_* views take OWN; money and the edits never do. */
export type AccessPermission =
  | "VIEW_WORKLOAD"
  | "VIEW_CALENDAR"
  | "VIEW_ANALYTICS"
  | "VIEW_MONEY"
  | "EDIT_BRIEF"
  | "EDIT_LINKS"
  | "EDIT_CONTACTS";

/** OFF / own tasks only / listed projects (each with its sub-projects) / the whole workspace. */
export type AccessMode = "OFF" | "OWN" | "PROJECTS" | "WORKSPACE";

/** Where an effective permission comes from: the role's default, the Owner, a Supervisor's delegation, or the V89 seed. */
export type AccessSource = "ROLE_DEFAULT" | "OWNER" | "DELEGATED" | "MIGRATION";

/** Owner → Owner, ADMIN → Supervisor, MEMBER → Editor. */
export type BusinessRole = "OWNER" | "SUPERVISOR" | "EDITOR";

/** One key's effective scope. `clientIds` is expanded (sub-projects included) for PROJECTS; empty otherwise. */
export interface AccessPermissionView {
  mode: AccessMode;
  clientIds: number[];
  source: AccessSource;
}

/** A Supervisor's active delegation: the keys they may grant again, the ceiling, and the Editors it covers. */
export interface AccessDelegation {
  id: string;
  allowedPermissions: AccessPermission[];
  /** Never OFF. */
  maxMode: AccessMode;
  /** Only with maxMode PROJECTS. */
  clientIds: number[];
  allEditors: boolean;
  editorUserIds: string[];
  grantedById: string | null;
  updatedAt: string | null;
}

/** GET /api/v1/workspaces/{ws}/me/access — resolved on every call. */
export interface MyAccessResponse {
  role: WorkspaceRole;
  businessRole: BusinessRole;
  permissions: Record<AccessPermission, AccessPermissionView>;
  /** Raw managed projects (Supervisors). */
  managedProjectIds: number[];
  delegation: AccessDelegation | null;
}

/** A stored grant row as written: the Owner's slot or the delegated slot. */
export interface AccessGrantRow {
  mode: AccessMode;
  /** The stored list (not expanded). */
  clientIds: number[];
  source: "OWNER_DIRECT" | "DELEGATED" | "MIGRATION";
  grantedById: string | null;
  delegationId: string | null;
  /** Delegated rows: whether the row currently applies. Null for the Owner's row. */
  active: boolean | null;
  updatedAt: string | null;
}

export interface MemberPermissionView extends AccessPermissionView {
  /** null = "Use role default". */
  ownerRow: AccessGrantRow | null;
  delegatedRow: AccessGrantRow | null;
}

/** One person in the Access panel. A Supervisor caller gets only their delegated Editors and keys. */
export interface MemberAccessResponse {
  userId: string;
  name: string | null;
  username: string | null;
  avatarUrl: string | null;
  role: WorkspaceRole;
  businessRole: BusinessRole;
  permissions: Partial<Record<AccessPermission, MemberPermissionView>>;
  managedProjectIds: number[];
  delegation: AccessDelegation | null;
}

/** PUT .../members/{userId}/access/{permission}. `clientIds` only (and required) with PROJECTS. */
export interface SetMemberAccessRequest {
  mode: AccessMode;
  clientIds?: number[];
}

/** PUT .../members/{userId}/delegation. */
export interface SetDelegationRequest {
  allowedPermissions: AccessPermission[];
  maxMode: Exclude<AccessMode, "OFF">;
  clientIds?: number[];
  allEditors: boolean;
  editorUserIds?: string[];
}
