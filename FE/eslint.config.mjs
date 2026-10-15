import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    "**/.next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Not source: `public/` holds the pdf.js worker that scripts/copy-pdf-worker.mjs
    // copies out of node_modules on every predev/prebuild (and .gitignore excludes).
    // Linting a minified vendor bundle produced 1584 warnings and 7 errors — 98% of
    // everything this config reported — about code nobody here can edit.
    "public/**",
    // Vendored from reui's component registry (components/reui/data-grid/*.tsx
    // is a verbatim copy, not hand-authored app code) — its manual ref-writes
    // and JSON.stringify deps are deliberate library internals, documented
    // inline by the vendor, not app code to rewrite for our stricter rules.
    "components/reui/data-grid/**",
    // Same story: a verbatim `shadcn add @reui/stepper` pull, not hand-authored
    // — its trigger-registration ref reads are the vendor's own internals.
    "components/reui/stepper.tsx",
    // Same again: a verbatim `shadcn add @reui/tree` pull — its `any`-typed
    // tree context mirrors @headless-tree's loosely typed instance API.
    "components/reui/tree.tsx",
    // The rest of the vendored reui registry, for the same reason as the three
    // above: render-phase ref writes, setState-in-effect and `Date.now()` in a
    // render are this library's own internals. `filters` is the only one the app
    // imports directly; it pulls in `cascader`, and `event-calendar` is the
    // calendar page's widget. Ours to use and to upgrade, not to rewrite — a
    // hand-fix here is lost on the next `shadcn add`.
    "components/reui/cascader/**",
    "components/reui/filters/**",
    "components/reui/event-calendar/**",
    // Vendored the same way from fancycomponents.dev (pixel-trail, typewriter,
    // breathing-text) — note the semicolons, which no hand-authored file here uses.
    "components/fancy/**",
  ]),
]);

export default eslintConfig;
