import path from "path";
import { fileURLToPath } from "url";
import { defineConfig } from "vitest/config";

// مسارات @/ نفسها في tsconfig.json، لتستطيع الاختبارات استيراد الكود بها.
const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "src");

export default defineConfig({
  resolve: {
    alias: {
      "@": srcDir,
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
