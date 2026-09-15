import type { CalendarEvent } from "@/components/ui/full-calendar"

export type CalendarScope = "personal" | "group"

export interface AppCalendarEvent extends CalendarEvent {
  /** "personal" = only on the current user's calendar, "group" = shared with the team. */
  scope: CalendarScope
}

// Local Date() constructors (not ISO strings) so events land on the intended
// day/time regardless of the viewer's timezone.
export const calendarEvents: AppCalendarEvent[] = [
  {
    id: "ev1",
    title: "Standup — editing team",
    start: new Date(2026, 7, 21, 9, 0),
    end: new Date(2026, 7, 21, 9, 30),
    color: "blue",
    scope: "group",
  },
  {
    id: "ev2",
    title: "Client call — Acme Corp",
    start: new Date(2026, 7, 21, 14, 0),
    end: new Date(2026, 7, 21, 14, 45),
    color: "pink",
    scope: "group",
  },
  {
    id: "ev3",
    title: "Deliverable due: Reel batch",
    start: new Date(2026, 7, 21, 18, 0),
    end: new Date(2026, 7, 21, 18, 30),
    color: "green",
    scope: "personal",
  },
  {
    id: "ev4",
    title: "Team offsite planning",
    start: new Date(2026, 7, 19, 13, 0),
    end: new Date(2026, 7, 19, 14, 0),
    scope: "group",
  },
  {
    id: "ev5",
    title: "1:1 with Julia Tran",
    start: new Date(2026, 7, 24, 10, 0),
    end: new Date(2026, 7, 24, 10, 30),
    color: "blue",
    scope: "personal",
  },
  {
    id: "ev6",
    title: "Client call — Bright Studio",
    start: new Date(2026, 7, 25, 11, 0),
    end: new Date(2026, 7, 25, 12, 0),
    color: "pink",
    scope: "group",
  },
  {
    id: "ev7",
    title: "Sprint review",
    start: new Date(2026, 7, 26, 15, 0),
    end: new Date(2026, 7, 26, 16, 0),
    color: "purple",
    scope: "group",
  },
  {
    id: "ev8",
    title: "Invoice due — Nova Media",
    start: new Date(2026, 7, 28, 9, 0),
    end: new Date(2026, 7, 28, 9, 15),
    color: "green",
    scope: "personal",
  },
  {
    id: "ev9",
    title: "Quarterly planning",
    start: new Date(2026, 7, 31, 10, 0),
    end: new Date(2026, 7, 31, 12, 0),
    color: "purple",
    scope: "group",
  },
  {
    id: "ev10",
    title: "Deliverable due: Long form batch",
    start: new Date(2026, 8, 2, 17, 0),
    end: new Date(2026, 8, 2, 17, 30),
    color: "green",
    scope: "personal",
  },
  {
    id: "ev11",
    title: "Focus block: script writing",
    start: new Date(2026, 7, 22, 10, 0),
    end: new Date(2026, 7, 22, 12, 0),
    scope: "personal",
  },
  {
    id: "ev12",
    title: "Review assigned tasks",
    start: new Date(2026, 7, 27, 9, 0),
    end: new Date(2026, 7, 27, 9, 30),
    scope: "personal",
  },
]
