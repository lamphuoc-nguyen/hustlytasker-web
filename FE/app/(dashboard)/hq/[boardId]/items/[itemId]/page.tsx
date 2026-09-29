import HqItemView from "@/components/dashboard/hq/hq-item-view"

export default async function HqItemPage({ params }: { params: Promise<{ boardId: string; itemId: string }> }) {
  const { boardId, itemId } = await params
  return <HqItemView boardId={boardId} itemId={itemId} />
}
