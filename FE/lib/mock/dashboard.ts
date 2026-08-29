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
