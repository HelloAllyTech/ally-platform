/// <reference types="vitest" />
import { defineConfig } from "vitest/config";

import { testResourceLimits } from "../../vitest.resource-limits";

export default defineConfig({
  test: {
    ...testResourceLimits,
    globals: true,
    environment: "jsdom",
    include: ["src/**/*.{test,spec}.{ts,tsx,mjs}"],
    exclude: ["node_modules", "dist"],
  },
});
