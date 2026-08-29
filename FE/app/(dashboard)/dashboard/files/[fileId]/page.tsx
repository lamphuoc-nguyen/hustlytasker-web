import VideoReviewView from "@/components/dashboard/video-review-view"

// The Files page above this route is still a mock-data preview (no backend
// exists for a generic file browser — see lib/mock/files.ts), so `fileId`
// here isn't a real Task id. VideoReviewView is now wired to the real,
// task-scoped review pipeline; the actual entry point is
// /dashboard/tasks/[taskId]/review. This route is left in place only so
// existing links from the Files mock don't 404 — it'll show "task not found"
// until Files gets a real backend and a real id to pass through.
export default async function VideoDetailPage({
  params,
}: {
  params: Promise<{ fileId: string }>
}) {
  const { fileId } = await params
  return <VideoReviewView taskId={fileId} />
}
