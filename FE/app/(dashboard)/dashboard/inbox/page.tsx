import ActionItemsView, { type ActionItemsSection } from "@/components/dashboard/action-items-view"

const SECTIONS: ActionItemsSection[] = ["requests", "invitations", "notifications", "billing"]

/** The top bar's "Action Items": what's waiting on you, in one place. */
export default async function ActionItemsPage({ searchParams }: { searchParams: Promise<{ section?: string }> }) {
  const { section } = await searchParams
  const known = SECTIONS.find((s) => s === section) ?? null
  return <ActionItemsView section={known} />
}
