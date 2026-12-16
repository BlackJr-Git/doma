import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
  resolve: {
    alias: {
      // Les règles ne dépendent pas du runtime Expo : on remplace expo-crypto en test.
      "expo-crypto": path.resolve(__dirname, "tests/stubs/expo-crypto.ts"),
    },
  },
});
