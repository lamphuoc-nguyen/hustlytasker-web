import { LayoutGrid } from "lucide-react"

import { Button } from "@/components/ui/button"

interface DashboardOverviewHeaderProps {
  workspaceName: string
  userFirstName: string
}

export default function DashboardOverviewHeader({
  workspaceName,
  userFirstName,
}: DashboardOverviewHeaderProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="font-heading text-3xl font-bold text-foreground">
          {workspaceName}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Welcome back, {userFirstName}. Here&apos;s what&apos;s happening
          today.
        </p>
      </div>
      <div className="flex items-center gap-3">
        <select
          defaultValue="This month"
          className="h-9 rounded-full border border-border bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <option>This week</option>
          <option>This month</option>
          <option>This year</option>
        </select>
        <Button variant="outline" className="gap-1.5">
          <LayoutGrid className="size-4" />
          Manage widgets
        </Button>
      </div>
    </div>
  )
}
