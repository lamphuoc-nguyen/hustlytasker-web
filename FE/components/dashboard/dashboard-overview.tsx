import DashboardOverviewHeader from "@/components/dashboard/dashboard-overview-header"
import RankingsCard from "@/components/dashboard/widgets/rankings-card"
import DeadlinesCalendarCard from "@/components/dashboard/widgets/deadlines-calendar-card"
import NetSalaryCard from "@/components/dashboard/widgets/net-salary-card"
import TotalTasksCard from "@/components/dashboard/widgets/total-tasks-card"
import InvitationsCard from "@/components/dashboard/widgets/invitations-card"
import TasksTable from "@/components/dashboard/widgets/tasks-table"

interface DashboardOverviewProps {
  workspaceName: string
  userFirstName: string
}

export default function DashboardOverview({
  workspaceName,
  userFirstName,
}: DashboardOverviewProps) {
  return (
    <div className="flex flex-col gap-6">
      <DashboardOverviewHeader
        workspaceName={workspaceName}
        userFirstName={userFirstName}
      />

      <div className="grid items-start gap-4 lg:grid-cols-[0.9fr_1.4fr_0.9fr]">
        <RankingsCard />
        <DeadlinesCalendarCard />
        <div className="flex flex-col gap-4">
          <NetSalaryCard />
          <TotalTasksCard />
          <InvitationsCard />
        </div>
      </div>

      <TasksTable />
    </div>
  )
}
