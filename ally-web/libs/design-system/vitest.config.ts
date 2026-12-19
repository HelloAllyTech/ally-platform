/// <reference types="vitest" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

import { testResourceLimits } from "../../vitest.resource-limits";

export default defineConfig({
  plugins: [react()] as any,
  test: {
    ...testResourceLimits,
    globals: true,
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}", "tokens/**/*.{test,spec}.{ts,tsx,mjs}"],
    exclude: ["node_modules", "dist", ".nx"],
  },
});
