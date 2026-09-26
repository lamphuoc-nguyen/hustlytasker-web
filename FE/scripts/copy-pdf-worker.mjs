// VX-E07 — pdf.js renders PDF pages on a web worker, which the browser loads as a separate file. Serve the one that ships
// with the installed pdfjs-dist, so the page and the worker are always the same version (pdf.js refuses a mismatch).
import { copyFileSync, mkdirSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const source = require.resolve("pdfjs-dist/build/pdf.worker.min.mjs")
const target = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "pdf.worker.min.mjs")
mkdirSync(dirname(target), { recursive: true })
copyFileSync(source, target)
