import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const source = (file: string) => fileURLToPath(new URL(`./src/${file}`, import.meta.url));

export default defineConfig({
  resolve: {
    // exact matches, so 'zod-annotate' never catches 'zod-annotate/mock'
    alias: [
      { find: /^zod-annotate$/, replacement: source("index.ts") },
      { find: /^zod-annotate\/mock$/, replacement: source("mock.ts") },
    ],
  },
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
