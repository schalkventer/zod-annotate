#!/usr/bin/env node
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import Module, { createRequire, registerHooks, syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { createFilesMatcher, createPathsMatcher, getTsconfig, parseTsconfig, type TsConfigResult } from "get-tsconfig";
import { createJiti } from "jiti";
import { fail, GENERATE_HOOK, isRecord, type Example, type GenerateCall, type MetaRecord } from "./internals";
import { renderExamples, renderMarkdown } from "./markdown";
import { printJson } from "./print";

const USAGE = `Usage: zod-annotate <folder> [--glob <pattern>]...

Writes one file for each __generate_md__ and __generate_json__ call in the script files of a folder.

  --glob <pattern>  scan only the files that match, relative to the folder; can be passed more than once
  --help            show this message`;

const SCRIPT = /\.[cm]?[jt]s$|\.[jt]sx$/;
const TEST = /\.(test|spec)\.[^.]+$/;
const SKIPPED_FOLDERS = new Set(["node_modules", ".git", "dist", "build", "coverage"]);
const CALL = /__generate_(md|json)__\(/;
const ASSET =
  /\.(css|scss|sass|less|styl|stylus|pcss|postcss|svg|png|jpe?g|gif|webp|avif|ico|bmp|woff2?|ttf|otf|eot|mp[34]|webm|ogg|wav|pdf|txt|mdx?|html?|glsl|graphql|gql)(\?.*)?$/i;

/** One call to write a file for, and the file it was made in. */
interface Registered extends GenerateCall {
  readonly file: string;
}

/** The absolute path of every script file to import, in a fixed order. */
async function findFiles(folder: string, globs: readonly string[]): Promise<string[]> {
  const found: string[] = [];

  async function visit(directory: string): Promise<void> {
    const entries = await readdir(directory, { withFileTypes: true });

    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const file = path.join(directory, entry.name);

      if (entry.isDirectory()) {
        if (!SKIPPED_FOLDERS.has(entry.name)) await visit(file);
      } else if (entry.isFile() && SCRIPT.test(entry.name) && !TEST.test(entry.name) && matches(file)) {
        if (CALL.test(await readFile(file, "utf8"))) found.push(file);
      }
    }
  }

  function matches(file: string): boolean {
    const relative = path.relative(folder, file).replaceAll(path.sep, "/");

    return globs.length === 0 || globs.some((glob) => path.posix.matchesGlob(relative, glob.replace(/^\.\//, "")));
  }

  await visit(folder);

  return found;
}

/** Imports each file, and returns the `__generate_*__` calls that were made along the way. */
async function collectCalls(files: readonly string[], folder: string): Promise<Registered[]> {
  const calls: Registered[] = [];
  const failures: string[] = [];
  let importing = "";

  const hook = (call: GenerateCall): void => {
    const file = callerOf(call.method) ?? importing;

    // a package that marks annotations of its own has written its files already
    if (!file.split(/[\\/]/).includes("node_modules")) calls.push({ ...call, file });
  };

  Reflect.set(globalThis, GENERATE_HOOK, hook);
  stubPackageAssets();

  const referenced = findReferencedTsconfig(folder, files);

  const jiti = createLoader(path.join(folder, "zod-annotate.js"), {
    tsconfigPaths: true,
    // jiti would take a tsconfig path, but reads it only as a folder to search up from for tsconfig.json
    ...(referenced && { alias: aliasesOf(referenced) }),
    virtualModules: ASSET_STUBS,
    // the default, and .jsx
    extensions: [".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx", ".mts", ".cts", ".json"],
    jsx: canResolve("react/jsx-runtime", folder) ? { runtime: "automatic" } : true,
  });

  for (const file of files) {
    importing = file;

    try {
      await jiti.import(file);
    } catch (error) {
      failures.push(describeFailure(file, error));
    }
  }

  if (failures.length > 0) throw new Error(failures.join("\n\n"));

  return calls;
}

/**
 * The tsconfig that holds the paths of the files, when jiti can't find it. jiti reads only the nearest
 * tsconfig.json, which in a setup like Vite's has no paths, just references to the configs that do.
 * This takes the first referenced config with paths that includes any of the files, as `tsc -b` would.
 */
function findReferencedTsconfig(folder: string, files: readonly string[]): TsConfigResult | undefined {
  const nearest = getTsconfig(folder);

  if (!nearest || nearest.config.compilerOptions?.paths) return undefined;

  for (const reference of nearest.config.references ?? []) {
    const resolved = path.resolve(path.dirname(nearest.path), reference.path);
    const file = resolved.endsWith(".json") ? resolved : path.join(resolved, "tsconfig.json");
    let config: TsConfigResult["config"];

    try {
      config = parseTsconfig(file);
    } catch {
      // a reference that can't be read doesn't stop the files from being imported
      continue;
    }

    const tsconfig = { path: file, config };

    if (config.compilerOptions?.paths && files.some(createFilesMatcher(tsconfig))) return tsconfig;
  }

  return undefined;
}

/**
 * The paths of a tsconfig as jiti aliases, which match by prefix. That covers `"@/*": ["./src/*"]` and
 * `"name": ["./file.ts"]`, though the latter then also takes `name/sub`. A pattern with text after its
 * `*`, or whose first target has, is left out, as are fallback targets.
 */
function aliasesOf(tsconfig: TsConfigResult): Record<string, string> {
  const match = createPathsMatcher(tsconfig);
  const alias: Record<string, string> = {};
  // get-tsconfig works out where a pattern leads, so baseUrl and ${configDir} count as they do for tsc
  const rest = "zod-annotate-rest";

  for (const pattern of Object.keys(tsconfig.config.compilerOptions?.paths ?? {})) {
    const star = pattern.indexOf("*");

    if (star === -1) {
      const target = match?.(pattern)[0];

      if (target) alias[pattern] = target;
    } else if (star === pattern.length - 1 && pattern.endsWith("/*")) {
      const prefix = pattern.slice(0, -1);
      const target = match?.(prefix + rest)[0];

      if (target?.endsWith(rest)) alias[prefix] = target.slice(0, -rest.length);
    }
  }

  return alias;
}

/** Makes CSS, images and the like empty modules, whether they exist or not, so components can be imported. */
const ASSET_STUBS: Record<string, unknown> = new Proxy<Record<string, unknown>>(
  {},
  {
    has: (_, specifier) => typeof specifier === "string" && ASSET.test(specifier),
    get: () => ({}),
  },
);

/** Does the same for packages that import assets of their own, which Node loads without jiti. */
function stubPackageAssets(): void {
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (!ASSET.test(specifier)) return nextResolve(specifier, context);

      const asset = specifier.replace(/\?.*$/, "");
      const url = path.isAbsolute(asset) ? pathToFileURL(asset) : new URL(asset, context.parentURL?.startsWith("file:") ? context.parentURL : import.meta.url);

      return { url: url.href, shortCircuit: true };
    },
    load: (url, context, nextLoad) =>
      ASSET.test(url)
        ? { format: "commonjs", source: "module.exports = {};", shortCircuit: true }
        : nextLoad(url, context),
  });
}

/**
 * Creates a jiti that never runs a file twice on Windows. It names files with forward slashes, except
 * for those it leaves to Node to find, such as a tsconfig path with no extension. Its cache would then
 * hold one file under two names, so it gets a `createRequire` that finds files by the same names.
 */
function createLoader(...options: Parameters<typeof createJiti>): ReturnType<typeof createJiti> {
  if (process.platform !== "win32") return createJiti(...options);

  const original = Module.createRequire;

  Module.createRequire = (from) => {
    const require = original(from);
    const { resolve } = require;
    const resolveWithSlashes: typeof resolve = Object.assign((id: string, lookup?: { paths?: string[] }) => {
      const file = resolve(id, lookup);

      return path.isAbsolute(file) ? file.replaceAll("\\", "/") : file;
    }, resolve);

    return Object.assign(require, { resolve: resolveWithSlashes });
  };
  syncBuiltinESMExports();

  try {
    return createJiti(...options);
  } finally {
    // jiti keeps the one it was created with, so nothing else has to see it
    Module.createRequire = original;
    syncBuiltinESMExports();
  }
}

function canResolve(name: string, folder: string): boolean {
  try {
    createRequire(path.join(folder, "zod-annotate.js")).resolve(name);

    return true;
  } catch {
    return false;
  }
}

/** The file that called a method, from the stack. */
function callerOf(method: GenerateCall["method"]): string | undefined {
  const prepareStackTrace = Error.prepareStackTrace;
  let file: string | null | undefined;

  try {
    const trace: { stack?: unknown } = {};

    Error.prepareStackTrace = (_error, sites) => {
      file = sites[0]?.getFileName();
    };
    Error.captureStackTrace(trace, method);
    void trace.stack;
  } finally {
    Error.prepareStackTrace = prepareStackTrace;
  }

  if (!file) return undefined;
  if (file.startsWith("file:")) return fileURLToPath(file);

  return path.isAbsolute(file) ? path.normalize(file) : undefined;
}

function describeFailure(file: string, error: unknown): string {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const hint = /\b(window|document|navigator|localStorage|self)\b.* not defined/.test(message)
    ? "\nThis file, or one it imports, uses the browser as soon as it is loaded. Keep that out of the files that hold annotations."
    : "";

  return `Could not import ${display(file)}\n${message}${hint}`;
}

/** A file to write. */
interface Output {
  readonly target: string;
  readonly content: string;
}

/** The calls that add mocks to the markdown an annotation already has, by that annotation. */
function findAddedMocks(calls: readonly Registered[]): ReadonlyMap<Registered["annotation"], Registered> {
  const documented = new Set(calls.filter((call) => call.format === "md" && !call.examples).map((call) => call.annotation));
  const added = new Map<Registered["annotation"], Registered>();

  for (const call of calls) {
    if (call.format !== "md" || !call.examples || !documented.has(call.annotation)) continue;

    const first = added.get(call.annotation);

    if (first) {
      fail(
        `Two calls add mocks to the markdown of "${call.annotation.namespace}", in ${display(first.file)} and ${display(call.file)}. ` +
          "Define all of them on what one config() returns, and call __generate_md__ on it once.",
      );
    }

    added.set(call.annotation, call);
  }

  return added;
}

/** The file a call writes and what goes in it, as the annotation stands once every file has been imported. */
function renderCall({ format, annotation, options, file, examples }: Registered, addedMocks: Registered | undefined): Output {
  const method = `__generate_${format}__`;

  if (!isRecord(options) || typeof options["path"] !== "string" || options["path"] === "") {
    return fail(
      examples && format === "md"
        ? `${method} in ${display(file)} needs a path, since "${annotation.namespace}" has no markdown to add its mocks to`
        : `${method} in ${display(file)} needs a path`,
    );
  }

  const { path: to, mapping, frontmatter, toc, variant } = options;
  const target = path.join(/^\.\.?[\\/]/.test(to) ? path.dirname(file) : process.cwd(), to);

  if (examples) {
    const made = createExamples({ examples, file }, target);

    return { target, content: format === "md" ? renderExamples(annotation.namespace, made) : `${printJson(made[0]?.value)}\n` };
  }

  const added = format === "md" && addedMocks ? createExamples(addedMocks, target) : [];

  try {
    if (mapping !== undefined && typeof mapping !== "function") fail("mapping must be a function");

    if (format === "json") {
      if (variant !== undefined && typeof variant !== "string") fail("variant must be the name of a variant");

      return { target, content: renderJson(annotation, mapping && ((meta) => mapping(meta)), variant) };
    }

    if (!mapping) return fail("mapping is required for markdown");
    if (frontmatter !== undefined && !isRecord(frontmatter)) return fail("frontmatter must be an object");

    return {
      target,
      content: renderMarkdown(annotation, { mapping: (meta) => mapping(meta), frontmatter, toc: toc === true, examples: added }),
    };
  } catch (error) {
    throw failedToGenerate(target, file, error);
  }
}

/** The mocks of a call. An error in one names the file the mocks are in, also when they go in the markdown of another. */
function createExamples({ examples, file }: Pick<Registered, "examples" | "file">, target: string): readonly Example[] {
  try {
    return examples?.() ?? [];
  } catch (error) {
    throw failedToGenerate(target, file, error);
  }
}

function failedToGenerate(target: string, file: string, error: unknown): Error {
  return new Error(`Could not generate ${display(target)}, from ${display(file)}\n${messageOf(error)}`, { cause: error });
}

/** Every meta of an annotation or of one of its variants, as a JSON array with one meta per line. */
function renderJson(
  { namespace, base, variants }: GenerateCall["annotation"],
  mapping: ((meta: MetaRecord) => unknown) | undefined,
  variant: string | undefined,
): string {
  const view = variant === undefined ? base : (variants.get(variant) ?? fail(`"${variant}" is not a variant of "${namespace}"`));
  const metas = [...view.fields.keys()].map((id) => view.metaOf(id));
  const lines = metas.map((meta) => `  ${inlineJson(toJson(mapping ? mapping(meta) : meta))}`);

  return `[\n${lines.join(",\n")}\n]\n`;
}

/** What JSON keeps of a value: no undefined, dates as strings and so on. */
function toJson(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value) ?? "null");
}

/** JSON on one line, with a space after each brace, comma and colon. */
function inlineJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(inlineJson).join(", ")}]`;
  if (!isRecord(value)) return JSON.stringify(value);

  const fields = Object.entries(value).map(([key, child]) => `${JSON.stringify(key)}: ${inlineJson(child)}`);

  return fields.length > 0 ? `{ ${fields.join(", ")} }` : "{}";
}

function messageOf(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);

  return message.replace(/^\[zod-annotate\] /, "");
}

function display(file: string): string {
  return path.relative(process.cwd(), file).replaceAll(path.sep, "/") || ".";
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      glob: { type: "string", multiple: true, default: [] },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values.help) {
    console.log(USAGE);

    return;
  }

  const [folderArgument, ...extra] = positionals;

  if (folderArgument === undefined || extra.length > 0) throw new Error(`Pass one folder to scan.\n\n${USAGE}`);

  // some Windows terminals run in 'c:', while jiti follows tsconfig paths to 'C:', as if that were another file
  const folder = path.resolve(folderArgument).replace(/^[a-z]:/, (drive) => drive.toUpperCase());
  const isFolder = await stat(folder).then((stats) => stats.isDirectory(), () => false);

  if (!isFolder) throw new Error(`${folderArgument} is not a folder`);

  const calls = await collectCalls(await findFiles(folder, values.glob), folder);
  const addedMocks = findAddedMocks(calls);
  const outputs = new Map<string, Output>();

  // every file is rendered before any is written, so an error leaves nothing half done
  for (const call of calls) {
    const mocks = addedMocks.get(call.annotation);

    if (mocks === call) continue;

    const output = renderCall(call, mocks);
    const key = process.platform === "win32" || process.platform === "darwin" ? output.target.toLowerCase() : output.target;

    if (outputs.has(key)) throw new Error(`Two calls write ${display(output.target)}, the second one in ${display(call.file)}`);

    outputs.set(key, output);
  }

  for (const { target, content } of outputs.values()) {
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
    console.log(`Wrote ${display(target)}`);
  }

  if (outputs.size === 0) console.log(`No __generate_md__ or __generate_json__ calls found in ${display(folder)}`);
}

let exitCode = 0;

try {
  await main();
} catch (error) {
  exitCode = 1;
  console.error(`zod-annotate: ${messageOf(error)}`);
}

// what was imported may hold a timer or a connection open, so this doesn't wait for the process to end by itself
process.stdout.write("", () => process.stderr.write("", () => process.exit(exitCode)));
