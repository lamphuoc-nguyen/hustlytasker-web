import TaskReviewView from "@/components/dashboard/task-review-view"

export default async function TaskReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ taskId: string }>
  /** VX-OUTPUTS-001 — `?asset=` opens one named output of a task that has several. */
  searchParams: Promise<{ asset?: string }>
}) {
  const { taskId } = await params
  const { asset } = await searchParams
  return <TaskReviewView key={asset ?? taskId} taskId={taskId} assetId={asset ?? null} />
}
