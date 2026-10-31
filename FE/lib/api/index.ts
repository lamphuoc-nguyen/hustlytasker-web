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
  impersonate,
  revertImpersonation,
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
  changePassword,
  updateMyProfile,
  updateMyTimeZone,
  uploadAvatar,
  uploadPaymentQr,
} from "./auth";

export {
  // Presence (/api/v1/presence)
  sendPresenceHeartbeat,
} from "./presence";

export {
  // Dashboard widget layout (/api/v1/users/me/dashboard-layout)
  getDashboardLayout,
  saveDashboardLayout,
} from "./dashboard-layout";
// VX-R02 — personal interface preferences (/api/v1/users/me/preferences)
export { getUserPreferences, saveUserPreferences } from "./user-preferences";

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
  inviteToAgency,
  getAgencyInvitations,
  revokeAgencyInvitation,
  getProfileMembers,
  requestCrossTeamAccess,
  getPendingCrossTeamRequests,
  removeCrossTeamAccess,
  // Bonus tiers (payroll periods, Profile-scoped)
  getBonusConfig,
  updateBonusConfig,
  // Team settings & trash
  getProfileSettings,
  updateProfileSettings,
  uploadProfileBanner,
  uploadProfileLogo,
  getTrashedProfiles,
  deleteProfile,
  restoreProfile,
} from "./profiles";

export {
  // Workspaces (/api/v1/workspaces)
  getLanding,
  getWorkspaceMembers,
  getAssignableOutsiders,
  deleteWorkspace,
  renameWorkspace,
  restoreWorkspace,
  inviteToWorkspace,
  revokeInvitation,
  changeMemberRole,
  removeMember,
  getMemberUnpaidPay,
  leaveWorkspace,
  getMarketplaceStatus,
  toggleMarketplace,
  getWorkspaceSettings,
  getNotificationDefaults,
  saveNotificationDefaults,
  updateWorkspaceSettings,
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
  // Team audit log (/api/v1/profiles/{id}/audit-logs)
  getTeamAuditLogs,
  getTeamAuditActionTypes,
  getTeamAuditActors,
  getWorkspaceAuditLogs,
  getWorkspaceAuditActionTypes,
  getWorkspaceAuditActors,
} from "./audit-logs";

export {
  // Tasks (/api/v1/workspaces/{id}/tasks, /api/v1/tasks)
  createTask,
  createTaskBatch,
  duplicateTask,
  getTasks,
  getCancelledTasks,
  getTask,
  updateTask,
  setTaskPayrollPeriod,
  updateTaskPricing,
  getExchangeRates,
  assignTask,
  unassignTask,
  updateTaskStatus,
  bulkUpdateTaskStatus,
  bulkAssignTasks,
  bulkUpdateTasks,
  bulkSetTaskFolder,
  bulkSetTaskPeriod,
  getProjectFolders,
  createProjectFolder,
  renameProjectFolder,
  deleteProjectFolder,
  getTaskMediaSummary,
  restoreCancelledTask,
  // Task marketplace (F05)
  getMarketplaceTasks,
  claimTask,
  returnTask,
} from "./tasks";

export {
  // Tags (P8 stage E) — personal tag libraries and task tags
  getMyTags,
  createTag,
  renameTag,
  deleteTag,
  getTaskTags,
  setTaskTags,
} from "./tags";

export {
  // Price templates — named USD/VND pairs for the create-task price fields
  getPriceTemplates,
  createPriceTemplate,
  deletePriceTemplate,
} from "./price-templates";

export {
  // Staff availability (P1, /api/v1/workspaces/{id}/availability)
  getMyAvailability,
  getTeamAvailability,
  upsertScheduleRule,
  deleteScheduleRule,
  createScheduleExceptions,
  deleteScheduleException,
  saveDailyAvailability,
} from "./availability";

export {
  // Cloud integrations (P2) — bare response bodies
  getIntegrations,
  connectIntegration,
  disconnectIntegration,
  scanCloudFolder,
} from "./integrations";
export type { IntegrationProvider } from "./integrations";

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
  getReviewClientComments,
  // B2 — the client's portal notes per version, with their date (staff only)
  getTaskClientNotes,
  createReviewComment,
  approveAndSendToClient,
  confirmReviewFixDone,
  markReviewFeedbackDone,
  confirmReviewTaskComplete,
  getReviewClientLink,
  listReviewShares,
  setTaskClientDownload,
  createReviewShare,
  setReviewSharePassword,
  revokeReviewShare,
  initiateReviewUpload,
  getReviewImageViewUrl,
  // Review file explorer + trash
  getReviewTree,
  createReviewFolder,
  ensureProjectFolder,
  getReviewFolder,
  renameReviewFolder,
  getReviewFolderChildren,
  ungroupReviewFolder,
  moveReviewItems,
  groupReviewItems,
  deleteReviewItems,
  restoreReviewItems,
  listReviewTrash,
  // Review comments: edit, delete, resolve, reactions, attachments
  editReviewComment,
  deleteReviewComment,
  resolveReviewComment,
  reopenReviewComment,
  addReviewReaction,
  removeReviewReaction,
  initiateReviewCommentAttachment,
  reviewAttachmentSrc,
  // Cut status and history
  getReviewStatusOptions,
  setReviewAssetStatus,
  getReviewAssetStatusHistory,
  // Explorer: batch folders, versions, stack/split, copy, folder download
  createReviewFolderBatch,
  getReviewAssetVersions,
  getReviewVersionDownloadUrl,
  detachReviewVersion,
  stackReviewAssets,
  copyReviewItems,
  getReviewFolderManifest,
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
  // Payroll periods (/api/v1/workspaces/{id}/payroll/periods/**) — contract ka-api-contract.md §1-§2
  PAYROLL_CYCLE_LOCKED,
  PAYROLL_NO_COMPLETED_TASKS,
  PAYROLL_AMOUNT_INVALID,
  PAYROLL_PAYMENT_NOT_FOUND,
  PAYROLL_CYCLE_NOT_LOCKED,
  PAYROLL_HAS_PAYMENTS,
  PAYROLL_ALREADY_PAID,
  BONUS_TIER_INVALID,
  PAYROLL_PERIOD_NOT_FOUND,
  PAYROLL_PERIOD_NOT_OPEN,
  PAYROLL_PERIOD_HAS_UNFINISHED_TASKS,
  PAYROLL_PERIOD_NAME_TAKEN,
  PAYROLL_BASE_OVERRIDE_NEEDS_REASON,
  PAYROLL_PERIOD_NOT_EMPTY,
  PAYROLL_PERIOD_ALL,
  PAYROLL_PERIOD_NONE,
  listPayrollPeriods,
  createPayrollPeriod,
  renamePayrollPeriod,
  deletePayrollPeriod,
  lockPayrollPeriod,
  unlockPayrollPeriod,
  closePayrollPeriod,
  getPayrollPeriodDetail,
  recordPayrollPayment,
  revertPayrollPayment,
  getPayrollDiscrepancies,
  getPayrollPeriodRanking,
  createPayrollAdjustment,
  deletePayrollAdjustment,
  setPayoutCurrency,
  getMyPayrollHistory,
} from "./payroll";

export {
  // Analytics & leaderboard (P4) — plan-gated by the ANALYTICS feature
  getLeaderboard,
  refreshLeaderboard,
  getTeamAnalytics,
  getUserPerformance,
} from "./analytics";

export {
  // Billing (F17) — error codes shared by every plan-gated feature, plus plans & subscription
  BILLING_READ_ONLY,
  BILLING_LOCKED,
  BILLING_FEATURE_NOT_IN_PLAN,
  getPlans,
  getEntitlements,
  getUsage,
  getSubscription,
  startTrial,
  createCheckout,
  changePlan,
  cancelSubscription,
  resumeSubscription,
  redeemCode,
  getBillingPortalUrl,
  getSubscriptionEvents,
  addPlanPoolMember,
  removePlanPoolMember,
} from "./billing";

export {
  // Finance · invoicing (F12, /api/v1/workspaces/{id}/finance)
  FINANCE_INVOICE_VOID_NO_PAYMENT,
  FINANCE_PAYMENT_KEY_REUSED,
  FINANCE_TASK_NOT_BILLABLE,
  FINANCE_TASK_PERIOD_MISMATCH,
  FINANCE_INVOICE_NO_LINES,
  FINANCE_INVOICE_NUMBER_TAKEN,
  FINANCE_INVOICE_LINE_INVALID,
  FINANCE_INVOICE_DUE_BEFORE_ISSUE,
  FINANCE_INVOICE_DISCOUNT_TOO_LARGE,
  FINANCE_INVOICE_FIELD_INVALID,
  FINANCE_INVOICE_KEY_REUSED,
  getUnbilledTasks,
  previewInvoice,
  previewInvoicePdf,
  createInvoice,
  getClientInvoices,
  voidInvoice,
  getBillingProfiles,
  createBillingProfile,
  updateBillingProfile,
  deleteBillingProfile,
  getClientPayments,
  recordPayment,
  deletePayment,
  generateInvoicePdf,
} from "./finance";

export {
  // CRM · Clients (F15, /api/v1/workspaces/{id}/crm/clients)
  getClients,
  createClient,
  createSampleProject,
  getTrashedClients,
  deleteClient,
  restoreClient,
  permanentlyDeleteClient,
  moveClient,
  reorderClients,
  swapClientWithParent,
  renameClient,
  setClientAcceptsRequests,
  setClientRequireLinkPassword,
  setBrandFolder,
  getBrandFolders,
  createBrandFolder,
  renameBrandFolder,
  deleteBrandFolder,
  setClientTimeline,
  setClientStage,
  getClientBrief,
  setClientBrief,
  getClientLinks,
  createClientLink,
  updateClientLink,
  deleteClientLink,
  createClientShareLink,
  getClientShareLinks,
  setClientShareLinkPassphrase,
  revokeClientShareLink,
} from "./clients";

export {
  // Client request inbox (F10, /api/v1/workspaces/{id}/client-requests)
  getClientRequests,
  getClientRequest,
  getClientRequestUnreadCount,
  acceptClientRequest,
  rejectClientRequest,
} from "./client-requests";

export {
  // Client portal (/api/v1/portal/share/{token}) — public, token-scoped
  unlockPortal,
  getPortalSnapshot,
  approveDeliverable,
  requestChanges,
  submitClientRequest,
  getPortalRequests,
  getPortalComments,
  postPortalComment,
  getPortalConversation,
  postPortalConversation,
  togglePortalReaction,
  requestNotifyPin,
  verifyNotifyPin,
  getPortalDocuments,
  getPortalDownloadLinks,
  portalZipUrl,
  portalInvoicePdfUrl,
  downloadPortalFile,
  submitPortalRating,
  previewPortalNotifyUnsubscribe,
  confirmPortalNotifyUnsubscribe,
  PORTAL_RATING_NOT_ELIGIBLE,
  PORTAL_RATING_ALREADY_SUBMITTED,
  readUnlockToken,
  storeUnlockToken,
  isPassphraseError,
  PORTAL_PASSPHRASE_REQUIRED,
  PORTAL_PASSPHRASE_INCORRECT,
  PORTAL_REQUESTS_DISABLED,
} from "./portal";

export {
  // Guest review link (/api/v1/review/share/{slug}) — public, slug-scoped
  getShareGate,
  unlockShare,
  getShareContent,
  getGuestPlaybackTicket,
  getGuestImageViewUrl,
  getGuestDownloadUrl,
  getGuestComments,
  createGuestIdentity,
  createGuestComment,
  submitGuestDecision,
  previewGuestUnsubscribe,
  confirmGuestUnsubscribe,
  editGuestComment,
  setGuestThreadResolved,
  deleteGuestComment,
  addGuestReaction,
  removeGuestReaction,
  initiateGuestCommentAttachment,
  guestAttachmentSrc,
  requestGuestPin,
  verifyGuestPin,
  getGuestNotificationStatus,
  readShareUnlockToken,
  readGuestIdentity,
  storeGuestIdentity,
  SHARE_UNAVAILABLE,
  SHARE_EXPIRED,
  SHARE_PASSWORD_REQUIRED,
  SHARE_PASSWORD_INCORRECT,
  GUEST_IDENTITY_REQUIRED,
} from "./guest-review";
export type { StoredGuestIdentity } from "./guest-review";

// Error class — needed for `instanceof ApiError` checks in components
export { ApiError, SESSION_EXPIRED_EVENT } from "./client";

// TypeScript types
export type {
  ApiResponse,
  UserRole,
  UserResponse,
  UpdateMyProfileRequest,
  UpdateMyTimeZoneRequest,
  PresenceStatus,
  ImpersonatorInfo,
  UserPublicResponse,
  TagCategoryResponse,
  PriceTemplateResponse,
  CreatePriceTemplateRequest,
  ScheduleExceptionType,
  AvailabilitySlotValue,
  ScheduleRuleResponse,
  ScheduleExceptionResponse,
  DailyAvailabilityResponse,
  AvailabilityWeekResponse,
  UpsertScheduleRuleRequest,
  ScheduleExceptionRequest,
  SaveDailyAvailabilityRequest,
  IntegrationResponse,
  ConnectIntegrationResponse,
  ScanFolderResponse,
  LeaderboardEntryResponse,
  AnalyticsEntryResponse,
  UserPerformanceResponse,
  UnbilledTaskResponse,
  CreateInvoiceRequest,
  InvoiceLineItemRequest,
  InvoiceParty,
  InvoicePreviewItem,
  InvoicePreviewIssue,
  InvoicePreviewResponse,
  InvoicePartyResponse,
  InvoiceItemResponse,
  InvoiceResponse,
  BillingProfileResponse,
  BillingProfileRequest,
  PaymentResponse,
  RecordPaymentRequest,
  GenerateInvoicePdfRequest,
  PlanCode,
  BillingInterval,
  SubscriptionStatus,
  EntitlementStatus,
  PlanResponse,
  EntitlementsResponse,
  UsageResponse,
  SubscriptionResponse,
  SubscriptionEventResponse,
  CheckoutRequest,
  CheckoutResponse,
  DashboardLayoutResponse,
  SaveDashboardLayoutRequest,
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
  ProfileSettingsResponse,
  UpdateProfileSettingsRequest,
  ProfileTrashResponse,
  // Workspaces
  WorkspaceResponse,
  WorkspaceSettingsResponse,
  UpdateWorkspaceSettingsRequest,
  CreateWorkspaceRequest,
  WorkspaceMemberResponse,
  LandingResponse,
  ChangeMemberRoleRequest,
  MemberUnpaidPayPeriod,
  MemberUnpaidPayResponse,
  RemoveMemberResponse,
  // Invitations
  InvitationScope,
  InviteToAgencyRequest,
  InviteToAgencyResponse,
  InviteToWorkspaceRequest,
  InviteToWorkspaceResponse,
  WorkspaceInvitationResponse,
  AcceptInvitationResponse,
  AssignableOutsiderResponse,
  // Marketplace
  MarketplaceStatusResponse,
  ToggleMarketplaceRequest,
  // Pagination
  PageResponse,
  AuditLogActorResponse,
  AuditLogResponse,
  AuditLogQuery,
  // Tasks
  InvoiceTaskStatus,
  ClaimSource,
  TaskStatusValue,
  TaskResponse,
  ProductLinkSource,
  TaskListItemResponse,
  CreateTaskRequest,
  DuplicateTaskInclude,
  DuplicateTaskRequest,
  CreateTaskBatchRow,
  CreateTaskBatchRequest,
  TaskBatchResultResponse,
  UpdateTaskRequest,
  UpdateTaskStatusRequest,
  BulkTaskItem,
  BulkTaskStatusRequest,
  BulkTaskAssignRequest,
  BulkTaskUpdateRequest,
  BulkTaskLinks,
  TaskMediaSummaryResponse,
  TaskMediaOutput,
  BulkTaskFolderRequest,
  BulkTaskPeriodRequest,
  ProjectFolderResponse,
  TaskBulkResultResponse,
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
  ReviewUploadIntent,
  PresignedPart,
  InitiateUploadResponse,
  CompleteUploadRequestPart,
  CompleteUploadRequest,
  UploadStatusResponse,
  PlaybackTicketResponse,
  SignedUrlResponse,
  CreateReviewCommentRequest,
  ReviewCommentResponse,
  TaskClientNoteResponse,
  ReviewCommentAttachment,
  ReviewCommentReaction,
  ReviewCommentAttachmentInput,
  InitiateReviewCommentAttachmentRequest,
  InitiateReviewCommentAttachmentResponse,
  ReviewCommentDeleteResponse,
  ReviewAssetStatusResponse,
  ReviewStatusHistoryEntry,
  CreateReviewFolderBatchRequest,
  CreateReviewFolderBatchResponse,
  ReviewAssetVersionItem,
  ReviewAssetVersionsResponse,
  DetachReviewVersionResponse,
  StackReviewAssetsResponse,
  CopyReviewItemsRequest,
  CopyReviewItemsResponse,
  ReviewFolderManifestFile,
  ReviewFolderManifestResponse,
  TaskStatusFlipResponse,
  ReviewShareLinkResponse,
  ReviewShareLinkItem,
  ReviewShareState,
  ReviewShareLinkListResponse,
  CreateReviewShareRequest,
  // Guest review link
  ShareGateStatus,
  ShareGateResponse,
  UnlockShareResponse,
  ShareContentVersion,
  ShareContentAsset,
  ShareContentResponse,
  GuestIdentityResponse,
  CreateGuestCommentRequest,
  GuestDecision,
  SubmitGuestDecisionRequest,
  GuestDecisionResponse,
  UnsubscribePreviewResponse,
  GuestSubscriptionResponse,
  GuestNotificationStatusResponse,
  // Review file explorer + trash
  ReviewItemType,
  ReviewTreeNode,
  ReviewTreeResponse,
  ReviewFolderPreviewTile,
  ReviewFolderResponse,
  ReviewFolderCrumb,
  ReviewFolderDetailResponse,
  ReviewExplorerAssetVersion,
  ReviewExplorerAssetResponse,
  ReviewChildrenSort,
  GetReviewFolderChildrenParams,
  ReviewFolderChildrenResponse,
  CreateReviewFolderRequest,
  RenameReviewFolderRequest,
  ReviewItemRefInput,
  MoveReviewItemsRequest,
  MoveReviewItemsResponse,
  GroupReviewItemsRequest,
  GroupReviewItemsResponse,
  UngroupReviewFolderResponse,
  DeleteReviewItemsRequest,
  DeleteReviewItemsResponse,
  RestoreReviewItemsRequest,
  ReviewItemRef,
  RestoreReviewItemsResponse,
  ReviewTrashItemResponse,
  ReviewTrashListResponse,
  // Notifications
  NotificationType,
  NotificationResponse,
  NotificationListResponse,
  GetNotificationsParams,
  EmailDigestMode,
  NotificationPreferenceResponse,
  UpdateNotificationPreferenceRequest,
  NotificationUnsubscribePreviewResponse,
  // Payroll periods
  PayrollPeriodStatus,
  PayrollPeriod,
  PayrollPeriodListResponse,
  CreatePayrollPeriodRequest,
  RenamePayrollPeriodRequest,
  MonthlyBonusResponse,
  PayrollPeriodLockEditor,
  PayrollPeriodLockResponse,
  ClosePayrollPeriodRequest,
  ClosePayrollPeriodUnpaidEditor,
  ClosePayrollPeriodResponse,
  PayrollPeriodInfo,
  PayrollDetailSource,
  PayrollPeriodTotals,
  PayrollEditorBonus,
  PayrollBreakdownRow,
  PayrollPaymentStatus,
  PayrollUnpaidReason,
  PayrollPeriodEditorRow,
  PayrollTaskWithoutPeriod,
  PayrollPeriodDetail,
  PayrollPeriodItemKind,
  PayrollPeriodItem,
  PayrollPaymentRowStatus,
  PayrollResponse,
  RecordPayrollPaymentRequest,
  RevertPayrollPaymentRequest,
  PayrollDiscrepancyKind,
  PayrollDiscrepancy,
  PayrollDiscrepanciesResponse,
  PayrollRankingBonus,
  PayrollRankingRow,
  PayrollPeriodRanking,
  CreatePayrollAdjustmentRequest,
  PayoutCurrencyResponse,
  BonusTier,
  BonusConfigResponse,
  UpdateBonusConfigRequest,
  MyApprovedBrandPay,
  PayrollPeriodFilter,
  PayrollReportPeriod,
  ReportPeriodScope,
  // CRM · Clients
  ClientTier,
  ClientStatus,
  ClientResponse,
  SampleProjectResponse,
  CreateClientRequest,
  ClientTrashResponse,
  RestoreClientResponse,
  SkippedClient,
  MoveClientRequest,
  ReorderClientsRequest,
  RenameClientRequest,
  SetClientAcceptsRequestsRequest,
  BrandFolderRequest,
  BrandFolderResponse,
  SetBrandFolderRequest,
  SetClientTimelineRequest,
  ClientBriefResponse,
  ClientLinkAccess,
  ClientLinkRequest,
  ClientLinkResponse,
  ClientShareLinkResponse,
  SetShareLinkPassphraseRequest,
  // Client request inbox
  ClientRequestStatus,
  ClientRequestSummaryResponse,
  ClientRequestDetailResponse,
  ClientRequestAcceptResponse,
  RejectClientRequestRequest,
  // Client portal
  PortalTaskStatus,
  PortalTask,
  PortalDeliverable,
  PortalBillingInfo,
  PortalInvoiceItem,
  PortalParty,
  PortalInvoice,
  PortalPeriod,
  PortalWorkspace,
  PortalBrand,
  PortalSnapshotResponse,
  PortalAppearance,
  PortalTheme,
  PortalDocumentResponse,
  PortalDocumentLink,
  PortalCommentResponse,
  UnlockPortalRequest,
  UnlockPortalResponse,
  RequestChangesRequest,
  SubmitClientRequestRequest,
  PortalClientRequestResponse,
  PortalRequestSummary,
  PostTaskCommentRequest,
  RequestNotifyEmailRequest,
  VerifyNotifyEmailRequest,
  PortalNotifySubscriptionResponse,
  SubmitPortalRatingRequest,
  PortalUnsubscribePreviewResponse,
  ExchangeRates,
  UpdateTaskPricingRequest,
} from "./types";

export { TASK_STATUSES, NOTIFICATION_TYPES } from "./types";

export {
  HQ_DOCUMENT_CONFLICT,
  HQ_NOTHING_TO_ANNOUNCE,
  addHqComment,
  announceHqItem,
  deleteHqComment,
  deleteHqFile,
  getHqComments,
  getHqFileDownloadUrl,
  getHqFiles,
  getHqBoardFiles,
  getHqHistory,
  getHqItem,
  saveHqDocument,
  uploadHqFile,
  HQ_ASSIGNEE_NOT_ON_TEAM,
  HQ_BOARD_NOT_FOUND,
  HQ_BOARD_NO_ACCESS,
  HQ_FOLDER_NAME_TAKEN,
  HQ_LAST_STAGE,
  HQ_NOT_EDITOR,
  addHqStage,
  createHqBoard,
  createHqFolder,
  createHqItem,
  deleteHqItem,
  deleteHqStage,
  getHqBoardContent,
  getHqBoardAccess,
  setHqBoardAccess,
  moveHqItem,
  renameHqStage,
  updateHqItem,
  deleteHqBoard,
  deleteHqFolder,
  getHq,
  getHqBoard,
  renameHqFolder,
  updateHqBoard,
} from "./hq";
export type {
  HqActivity,
  HqComment,
  HqDocumentSaved,
  HqField,
  HqFile,
  HqBoardFile,
  HqItemDetail,
  CreateHqBoardRequest,
  CreateHqItemRequest,
  HqBoard,
  HqBoardContent,
  HqBoardAccess,
  HqBoardVisibility,
  HqFolder,
  HqItem,
  HqOverview,
  HqPerson,
  HqStage,
  UpdateHqBoardRequest,
  UpdateHqItemRequest,
} from "./types";

export { getStorageBreakdown, searchStorageFiles } from "./storage";
export type {
  StorageBreakdown,
  StorageCategory,
  StorageFile,
  StorageFileSearch,
  StorageFileSearchParams,
} from "./types";

export { getProductionAnalytics } from "./production-analytics";
export type { ProductionAnalytics, ProductionAnalyticsParams, ProductionStage } from "./types";

export { TASK_DOCUMENT_CONFLICT, getTaskDocument, saveTaskDocument } from "./tasks";
export type { TaskDocumentResponse, TaskKind } from "./types";
export { getProjectProgress } from "./tasks";
export type { ProjectProgressResponse } from "./types";
export { getProjectAccess } from "./tasks";
export {
  getTaskColumns,
  createTaskColumn,
  updateTaskColumn,
  deleteTaskColumn,
  setTaskColumnValue,
} from "./tasks";
export type {
  TaskColumnsResponse,
  TaskColumnView,
  TaskColumnValueView,
  TaskColumnType,
  CreateTaskColumnRequest,
} from "./types";
export type { ProjectAccessResponse, ProjectAccessCapability, ProjectAccessVerdict } from "./types";
export {
  getDocumentVersions,
  getDocumentVersion,
  createDocumentVersion,
  getDocumentComments,
  addDocumentComment,
  setDocumentCommentStatus,
  deleteDocumentComment,
} from "./tasks";
export type {
  DocumentRevisionResponse,
  DocumentCommentKind,
  DocumentCommentStatus,
  DocumentCommentResponse,
  DocumentCommentRequest,
} from "./types";

export { updateClientShareLinkAccess } from "./clients";
export type { PortalAccess, PortalLinkRole, ShareLinkAccessRequest } from "./types";

export {
  deleteDiscussionMessage,
  getDiscussionActivity,
  getDiscussionChannels,
  getDiscussionMentions,
  getDiscussionThread,
  getProjectDiscussionUnread,
  getFolderDiscussionUnread,
  markDiscussionRead,
  postDiscussionMessage,
  searchDiscussions,
} from "./discussion";
export type {
  DiscussionChannel,
  DiscussionChannelKind,
  DiscussionFeed,
  DiscussionMessage,
  DiscussionPerson,
  DiscussionProjectRef,
  DiscussionTaskRef,
  DiscussionThread,
  PortalConversationMessage,
  PortalConversationPage,
  PostDiscussionMessageRequest,
} from "./types";

export { removeClientLogo, setClientBrandKind, uploadClientLogo } from "./clients";
export type { BrandKind, ProjectStage } from "./types";

export {
  CLIENT_PAGE_LIMIT,
  CLIENT_PAGE_NOT_FOUND,
  createClientPage,
  deleteClientPage,
  getClientPages,
  updateClientPage,
} from "./client-pages";
export type {
  ClientPageKind,
  ClientPageLink,
  ClientPageRequest,
  ClientPageResponse,
  ClientPageSection,
} from "./client-pages";

export {
  TASK_PROJECT_FILE_LIMIT,
  TASK_PROJECT_FILE_MAX_BYTES,
  TASK_PROJECT_FILE_TOO_LARGE,
  deleteTaskProjectFile,
  downloadTaskHandoffPackage,
  getTaskProjectFileDownloadUrl,
  getTaskProjectFiles,
  saveTaskHandoff,
  uploadTaskProjectFile,
} from "./task-project-files";
export type { TaskHandoffLink, TaskProjectFile, TaskProjectFiles } from "./task-project-files";

export { getNotificationLog } from "./notification-log";
export type { NotificationLog, NotificationLogEntry } from "./notification-log";

export { getOnboarding } from "./onboarding";
export type { OnboardingProgress } from "./types";
export type { AgencyNotificationCell, AgencyNotificationChannel, AgencyNotificationEvent } from "./types";
export type {
  ShareContentBrand,
  ClientDownloadGrantResponse,
  ClientDownloadPolicy,
  GuestDownloadRule,
  ProjectViewMode,
  UserPreferencesResponse,
} from "./types";

// Status automation v2 — guided buttons, status history, own pending pay (FE-B)
export { startTask, submitTask, getTaskStatusHistory } from "./tasks";
export { getMyPendingPay } from "./payroll";
export type {
  SubmitTaskRequest,
  TaskStatusHistoryResponse,
  TaskStatusHistoryOutcome,
  TaskStatusHistorySkipReason,
  TaskStatusHistoryTrigger,
  TaskStatusHistorySwitchCode,
  TaskStatusHistoryActorType,
  MyPendingPayResponse,
} from "./types";

// Status automation v2 — board and list moves (FE-E)
export type { TaskStatusChangeVia } from "./types";

export {
  archiveClientContact,
  createClientContact,
  createClientInvites,
  getClientContacts,
  getClientInvites,
  revokeClientInvite,
  updateClientContact,
} from "./client-contacts";
export type {
  ClientContactChannel,
  ClientContactRequest,
  ClientContactResponse,
  ClientInviteResponse,
  ClientInviteStatus,
  CreateClientInvitesRequest,
} from "./types";

// Status automation v2 — sending flow, personal links and the contact opt-out (FE-C)
export { confirmDocumentFixDone } from "./review";
export {
  openClientInvite,
  previewContactUnsubscribe,
  confirmContactUnsubscribe,
  CLIENT_INVITE_UNAVAILABLE,
  CLIENT_CONTACT_UNSUBSCRIBE_INVALID,
} from "./guest-review";
export type {
  ClientInviteLandingResponse,
  ClientInviteLandingStatus,
  ClientContactUnsubscribeResponse,
} from "./types";

// Video review 2026-10-14, round R0 — member access (D1, D6)
export {
  getMyAccess,
  getMembersAccess,
  setMemberAccess,
  resetMemberAccess,
  setManagedProjects,
  setDelegation,
  revokeDelegation,
} from "./access";
export type {
  AccessDelegation,
  AccessGrantRow,
  AccessMode,
  AccessPermission,
  AccessPermissionView,
  AccessSource,
  BusinessRole,
  MemberAccessResponse,
  MemberPermissionView,
  MyAccessResponse,
  SetDelegationRequest,
  SetMemberAccessRequest,
} from "./types";

export * from "./project-folder-resources"
