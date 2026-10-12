import HqBoardView from "@/components/dashboard/hq/hq-board-view"

export default async function HqBoardPage({ params }: { params: Promise<{ boardId: string }> }) {
  const { boardId } = await params
  return <HqBoardView boardId={boardId} />
}
