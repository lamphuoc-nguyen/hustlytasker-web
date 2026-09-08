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
  getGoogleOAuthUrl,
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
  // Bonus config (F13, Profile-scoped)
  getBonusConfig,
  updateBonusConfig,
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
  getMarketplaceStatus,
  toggleMarketplace,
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

export {
  // Tasks (/api/v1/workspaces/{id}/tasks, /api/v1/tasks)
  createTask,
  createTaskBatch,
  getTasks,
  getCancelledTasks,
  getTask,
  updateTask,
  assignTask,
  unassignTask,
  updateTaskStatus,
  restoreCancelledTask,
  // Task marketplace (F05)
  getMarketplaceTasks,
  claimTask,
  returnTask,
} from "./tasks";

export {
  // Task Comments (F11)
  getTaskActivityFeed,
  createTaskComment,
  editTaskComment,
  deleteTaskComment,
  toggleCommentReaction,
  assignTaskComment,
  resolveTaskComment,
  reopenTaskComment,
  markTaskCommentsRead,
  getMentionTargets,
  getCommentUnreadCounts,
} from "./task-comments";

export {
  // Internal video review (/api/v1/review/**, /api/v1/tasks/{id}/review-asset)
  getReviewAssetForTask,
  initiateTaskUpload,
  completeReviewUpload,
  abortReviewUpload,
  getReviewUploadStatus,
  getReviewPlaybackTicket,
  getReviewComments,
  createReviewComment,
  approveAndSendToClient,
  confirmReviewFixDone,
} from "./review";

export {
  // Notifications (F12, /api/v1/notifications)
  getNotifications,
  getUnreadNotificationCount,
  markNotificationRead,
  markAllNotificationsRead,
  archiveNotification,
  clearArchivedNotifications,
  getNotificationPreferences,
  updateNotificationPreferences,
  previewNotificationUnsubscribe,
  confirmNotificationUnsubscribe,
} from "./notifications";

export {
  // Payroll (F13, /api/v1/workspaces/{id}/payroll)
  getPayrollData,
  getPayrollLockStatus,
  calculateMonthlyBonus,
  revertMonthlyBonus,
  confirmPayrollPayment,
  revertPayrollPayment,
} from "./payroll";

export {
  // CRM · Clients (F15, /api/v1/workspaces/{id}/crm/clients)
  getClients,
  createClient,
  getTrashedClients,
  deleteClient,
  restoreClient,
  permanentlyDeleteClient,
  moveClient,
  reorderClients,
  swapClientWithParent,
  renameClient,
} from "./clients";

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
  // Marketplace
  MarketplaceStatusResponse,
  ToggleMarketplaceRequest,
  // Pagination
  PageResponse,
  // Tasks
  InvoiceTaskStatus,
  ClaimSource,
  TaskStatusValue,
  TaskResponse,
  TaskListItemResponse,
  CreateTaskRequest,
  CreateTaskBatchRow,
  CreateTaskBatchRequest,
  TaskBatchResultResponse,
  UpdateTaskRequest,
  UpdateTaskStatusRequest,
  AssignTaskRequest,
  GetTasksParams,
  // Task Comments
  CommentVisibility,
  StaffCommentResponse,
  TaskActivityEventResponse,
  TaskFeedItemType,
  TaskFeedItemResponse,
  MentionTargetResponse,
  CreateTaskCommentRequest,
  EditTaskCommentRequest,
  AssignTaskCommentRequest,
  ToggleReactionRequest,
  // Internal video review
  ReviewMediaKind,
  ReviewPipelineStatus,
  ReviewState,
  TaskReviewAssetResponse,
  InitiateUploadRequest,
  PresignedPart,
  InitiateUploadResponse,
  CompleteUploadRequestPart,
  CompleteUploadRequest,
  UploadStatusResponse,
  PlaybackTicketResponse,
  CreateReviewCommentRequest,
  ReviewCommentResponse,
  TaskStatusFlipResponse,
  // Notifications
  NotificationType,
  NotificationResponse,
  NotificationListResponse,
  GetNotificationsParams,
  EmailDigestMode,
  NotificationPreferenceResponse,
  UpdateNotificationPreferenceRequest,
  NotificationUnsubscribePreviewResponse,
  // Payroll
  PayrollLockStatusResponse,
  MonthlyBonusResponse,
  PayrollEditorRow,
  PayrollDataResponse,
  PayrollResponse,
  ConfirmPaymentRequest,
  BonusConfigResponse,
  UpdateBonusConfigRequest,
  // CRM · Clients
  ClientTier,
  ClientStatus,
  ClientResponse,
  CreateClientRequest,
  ClientTrashResponse,
  RestoreClientResponse,
  SkippedClient,
  MoveClientRequest,
  ReorderClientsRequest,
  RenameClientRequest,
} from "./types";

export { TASK_STATUSES, NOTIFICATION_TYPES } from "./types";
