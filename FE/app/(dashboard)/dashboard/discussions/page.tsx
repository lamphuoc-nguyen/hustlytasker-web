import DiscussionsView from "@/components/dashboard/discussion/discussions-view"

/** Velox Discussions — project channels, client conversations and direct messages (team only). */
export default async function DiscussionsPage({
  searchParams,
}: {
  searchParams: Promise<{ channel?: string; view?: string; q?: string }>
}) {
  const { channel, view, q } = await searchParams
  return <DiscussionsView initialChannel={channel ?? null} initialView={view ?? null} initialQuery={q ?? ""} />
}
