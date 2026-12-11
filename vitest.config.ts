import { resolve } from "node:path";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Configuration for Vitest with Vite 4.x
export default defineConfig({
  // For Vite 4.x, the plugins are defined as an array
  plugins: [react({ fastRefresh: false })],
  css: {
    postcss: {
      plugins: [],
    },
  },
  test: {
    environment: "happy-dom",
    include: ["**/*.test.{ts,tsx}"],
  },
  resolve: {
    alias: {
      // Mirror tsconfig: "@/*" -> "./src/*".
      "@": resolve(__dirname, "./src"),
      // Mirror the tsconfig "#lib/*" -> "./lib/*" subpath so component tests can
      // resolve imports like "#lib/utils/cn".
      "#lib": resolve(__dirname, "./lib"),
    },
  },
});
