import { defineConfig } from "vitest/config"
import { fileURLToPath } from "node:url"

// No @vitejs/plugin-react: it pulls @babel/core@8, which conflicts with the @babel/core@7
// shadcn already brings in. Vitest transforms TSX with esbuild on its own, and the React
// Fast Refresh the plugin exists for is a dev-server concern tests do not have.
export default defineConfig({
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    // Only our own tests — not the ones inside node_modules, .next or the vendored registries.
    include: ["{app,components,lib,hooks}/**/*.{test,spec}.{ts,tsx}"],
    css: false,
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
})
