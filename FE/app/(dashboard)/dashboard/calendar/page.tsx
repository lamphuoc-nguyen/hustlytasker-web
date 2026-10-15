import CalendarView from "@/components/dashboard/calendar-view"
import ScopedViewGate from "@/components/dashboard/scoped-view-gate"

export default function CalendarPage() {
  return <ScopedViewGate view="CALENDAR"><CalendarView /></ScopedViewGate>
}
