import VideoReviewView from "@/components/dashboard/video-review-view"

export default async function TaskReviewPage({
  params,
}: {
  params: Promise<{ taskId: string }>
}) {
  const { taskId } = await params
  return <VideoReviewView taskId={taskId} />
}
