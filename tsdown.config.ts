import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts", "src/mock.ts", "src/cli.ts"],
  format: "esm",
  // the main and mock entries run in the browser and in Node alike
  platform: "neutral",
  // only the CLI imports Node built-ins; the neutral platform cannot resolve them, so keep them as written
  deps: { neverBundle: [/^node:/] },
  target: "es2023",
  dts: true,
  // printed on every build that emits types with TypeScript 7; it says nothing about this package
  suppressWarnings: ["TypeScript Go is experimental"],
  sourcemap: true,
  clean: true,
  // keeps `exports` and `bin` in package.json in step with the entries
  exports: {
    exclude: ["cli"],
    bin: { "zod-annotate": "./src/cli.ts" },
    customExports: (exports) =>
      Object.fromEntries(
        Object.entries(exports).map(([name, file]) => [
          name,
          typeof file === "string" && file.endsWith(".js") ? { types: file.replace(/\.js$/, ".d.ts"), default: file } : file,
        ]),
      ),
  },
});
