export interface RankingEntry {
  id: string
  name: string
  place: 1 | 2 | 3
}

// Display order left-to-right matches the podium layout (2nd, 1st, 3rd).
export const rankingEntries: RankingEntry[] = [
  { id: "p2", name: "Person 2", place: 2 },
  { id: "p1", name: "Person 1", place: 1 },
  { id: "p3", name: "Person 3", place: 3 },
]

export interface CalendarDay {
  date: number
  muted: boolean
  hasDeadline?: boolean
  isToday?: boolean
}

// May 2026 — May 1st falls on a Friday.
export const mayCalendarWeeks: CalendarDay[][] = [
  [
    { date: 26, muted: true },
    { date: 27, muted: true },
    { date: 28, muted: true },
    { date: 29, muted: true },
    { date: 30, muted: true },
    { date: 1, muted: false },
    { date: 2, muted: false, hasDeadline: true },
  ],
  [
    { date: 3, muted: false },
    { date: 4, muted: false },
    { date: 5, muted: false },
    { date: 6, muted: false, hasDeadline: true },
    { date: 7, muted: false },
    { date: 8, muted: false },
    { date: 9, muted: false, hasDeadline: true },
  ],
  [
    { date: 10, muted: false },
    { date: 11, muted: false },
    { date: 12, muted: false },
    { date: 13, muted: false },
    { date: 14, muted: false, hasDeadline: true },
    { date: 15, muted: false },
    { date: 16, muted: false },
  ],
  [
    { date: 17, muted: false },
    { date: 18, muted: false },
    { date: 19, muted: false, isToday: true },
    { date: 20, muted: false },
    { date: 21, muted: false },
    { date: 22, muted: false, hasDeadline: true },
    { date: 23, muted: false },
  ],
  [
    { date: 24, muted: false },
    { date: 25, muted: false },
    { date: 26, muted: false },
    { date: 27, muted: false },
    { date: 28, muted: false, hasDeadline: true },
    { date: 29, muted: false },
    { date: 30, muted: false },
  ],
  [
    { date: 31, muted: false },
    { date: 1, muted: true },
    { date: 2, muted: true },
    { date: 3, muted: true },
    { date: 4, muted: true },
    { date: 5, muted: true },
    { date: 6, muted: true },
  ],
]

export interface NetSalaryPoint {
  date: string
  netSalary: number
}

// First-of-month snapshots for the trailing 12 months.
export const netSalaryTrend: NetSalaryPoint[] = [
  { date: "2025-09-01", netSalary: 620 },
  { date: "2025-10-01", netSalary: 680 },
  { date: "2025-11-01", netSalary: 640 },
  { date: "2025-12-01", netSalary: 760 },
  { date: "2026-01-01", netSalary: 710 },
  { date: "2026-02-01", netSalary: 820 },
  { date: "2026-03-01", netSalary: 790 },
  { date: "2026-04-01", netSalary: 860 },
  { date: "2026-05-01", netSalary: 830 },
  { date: "2026-06-01", netSalary: 900 },
  { date: "2026-07-01", netSalary: 860 },
  { date: "2026-08-01", netSalary: 1000 },
]

export type TaskStatus = "To Do" | "In Progress" | "In Review" | "Done"

export interface TaskRow {
  id: string
  name: string
  subtitle?: string
  type: string
  assignee: string
  deadline: string
  status: TaskStatus
}

export const mockTasks: TaskRow[] = [
  { id: "t1", name: "Jack Gibb", subtitle: "Follower Advert 01", type: "Short form", assignee: "Bao Phuc", deadline: "27/04", status: "In Review" },
  { id: "t2", name: "Summer Sale Promo", subtitle: "Instagram carousel", type: "Carousel", assignee: "Fordes01", deadline: "29/04", status: "In Progress" },
  { id: "t3", name: "Product Launch Teaser", subtitle: "Reels script", type: "Reel", assignee: "Minh Anh", deadline: "30/04", status: "To Do" },
  { id: "t4", name: "Client Testimonial Edit", subtitle: "Long form YouTube", type: "Long form", assignee: "Julia Tran", deadline: "02/05", status: "Done" },
  { id: "t5", name: "Weekly Recap Story", subtitle: "Instagram story set", type: "Story", assignee: "Kevin Ng", deadline: "03/05", status: "In Progress" },
  { id: "t6", name: "Influencer Collab Brief", subtitle: "Follower Advert 02", type: "Short form", assignee: "Bao Phuc", deadline: "05/05", status: "To Do" },
  { id: "t7", name: "Behind the Scenes Reel", subtitle: "Studio walkthrough", type: "Reel", assignee: "Fordes01", deadline: "06/05", status: "In Review" },
  { id: "t8", name: "Newsletter Feature", subtitle: "Long form blog post", type: "Long form", assignee: "Minh Anh", deadline: "08/05", status: "Done" },
  { id: "t9", name: "Flash Sale Countdown", subtitle: "Story sticker set", type: "Story", assignee: "Julia Tran", deadline: "09/05", status: "In Progress" },
  { id: "t10", name: "Customer Spotlight", subtitle: "Carousel case study", type: "Carousel", assignee: "Kevin Ng", deadline: "11/05", status: "To Do" },
  { id: "t11", name: "Brand Anthem Cutdown", subtitle: "Short form teaser", type: "Short form", assignee: "Bao Phuc", deadline: "12/05", status: "In Review" },
  { id: "t12", name: "Q2 Recap Deck", subtitle: "Long form report", type: "Long form", assignee: "Fordes01", deadline: "13/05", status: "Done" },
  { id: "t13", name: "Giveaway Announcement", subtitle: "Story countdown", type: "Story", assignee: "Minh Anh", deadline: "15/05", status: "To Do" },
  { id: "t14", name: "Feature Walkthrough", subtitle: "Reel demo", type: "Reel", assignee: "Julia Tran", deadline: "16/05", status: "In Progress" },
  { id: "t15", name: "Partner Spotlight Post", subtitle: "Carousel intro", type: "Carousel", assignee: "Kevin Ng", deadline: "18/05", status: "In Review" },
  { id: "t16", name: "Onboarding Explainer", subtitle: "Short form clip", type: "Short form", assignee: "Bao Phuc", deadline: "19/05", status: "Done" },
  { id: "t17", name: "Team AMA Recap", subtitle: "Long form video", type: "Long form", assignee: "Fordes01", deadline: "20/05", status: "To Do" },
  { id: "t18", name: "Milestone Celebration", subtitle: "Story highlight", type: "Story", assignee: "Minh Anh", deadline: "22/05", status: "In Progress" },
  { id: "t19", name: "Seasonal Lookbook", subtitle: "Carousel gallery", type: "Carousel", assignee: "Julia Tran", deadline: "23/05", status: "In Review" },
  { id: "t20", name: "Trend Reaction Clip", subtitle: "Reel commentary", type: "Reel", assignee: "Kevin Ng", deadline: "25/05", status: "To Do" },
  { id: "t21", name: "Case Study Feature", subtitle: "Long form writeup", type: "Long form", assignee: "Bao Phuc", deadline: "27/05", status: "Done" },
  { id: "t22", name: "Poll & Q&A Round", subtitle: "Story engagement", type: "Story", assignee: "Fordes01", deadline: "28/05", status: "In Progress" },
]
