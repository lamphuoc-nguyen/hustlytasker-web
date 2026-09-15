import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Vendored from reui's component registry (components/reui/data-grid/*.tsx
    // is a verbatim copy, not hand-authored app code) — its manual ref-writes
    // and JSON.stringify deps are deliberate library internals, documented
    // inline by the vendor, not app code to rewrite for our stricter rules.
    "components/reui/data-grid/**",
    // Same story: a verbatim `shadcn add @reui/stepper` pull, not hand-authored
    // — its trigger-registration ref reads are the vendor's own internals.
    "components/reui/stepper.tsx",
  ]),
]);

export default eslintConfig;
