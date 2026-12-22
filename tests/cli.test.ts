import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixture = (name: string) => readFileSync(path.join(root, "tests/fixtures", name), "utf8").replaceAll("\r\n", "\n");

/** A file that annotates one field and marks it for the CLI. */
const annotated = (namespace: string, call = `__generate_json__({ path: './${namespace}.json' })`, top = "") => `
  ${top}
  import { z } from 'zod';
  import { annotate } from 'zod-annotate';

  const annotation = annotate({ schema: z.object({ id: z.string() }), meta: z.object({ title: z.string() }), namespace: '${namespace}' });
  annotation.defineMeta({ title: { '${namespace}': 'Root', '${namespace}.id': 'ID' } });
  annotation.${call};
`;

describe("zod-annotate CLI", () => {
  let project: string;

  // the project is outside this repository, so it finds both packages through path aliases
  const paths = {
    "zod-annotate": [path.join(root, "src/index.ts")],
    "zod-annotate/mock": [path.join(root, "src/mock.ts")],
    "zod": [path.join(root, "node_modules/zod/index.js")],
    "@faker-js/faker": [path.join(root, "node_modules/@faker-js/faker/dist/index.js")],
    "@/*": ["./src/*"],
  };

  beforeEach(() => {
    project = mkdtempSync(path.join(tmpdir(), "zod-annotate-"));
    write("tsconfig.json", JSON.stringify({ compilerOptions: { paths } }));
  });

  afterEach(() => rmSync(project, { recursive: true, force: true }));

  function write(file: string, content: string): void {
    mkdirSync(path.dirname(path.join(project, file)), { recursive: true });
    writeFileSync(path.join(project, file), content);
  }

  const read = (file: string) => readFileSync(path.join(project, file), "utf8");
  const has = (file: string) => existsSync(path.join(project, file));

  /** Runs the CLI from its source, so no build is needed first. */
  function run(...args: string[]) {
    return runIn(project, ...args);
  }

  function runIn(cwd: string, ...args: string[]) {
    const jiti = path.join(root, "node_modules/jiti/lib/jiti-cli.mjs");
    const { status, stdout, stderr } = spawnSync(process.execPath, [jiti, path.join(root, "src/cli.ts"), ...args], {
      cwd,
      encoding: "utf8",
    });

    return { status, stdout, stderr };
  }

  it("writes the files of the example exactly as documented", () => {
    cpSync(path.join(root, "tests/fixtures/user.ts"), path.join(project, "src/user.ts"), { recursive: true });

    expect(run("src")).toMatchObject({ status: 0, stderr: "" });
    expect(read("src/user.md")).toBe(fixture("user.md"));
    expect(read("docs/user.json")).toBe(fixture("user.json"));
    expect(read("docs/user-email-only.json")).toBe(fixture("user-email-only.json"));
  });

  it("adds the mocks of the example to its markdown, above the structure, and writes single ones as JSON", () => {
    for (const file of ["user.ts", "user.mock.ts"]) {
      cpSync(path.join(root, "tests/fixtures", file), path.join(project, "src", file), { recursive: true });
    }

    expect(run("src")).toMatchObject({ status: 0, stderr: "" });

    const markdown = read("src/user.md");

    expect(markdown).toContain(`\n\n${fixture("user-examples.md")}\n## Structure\n`);
    // all the rest is as it is without the mocks, apart from the links in the table of contents
    expect(markdown.slice(markdown.indexOf("## Structure"))).toBe(fixture("user.md").slice(fixture("user.md").indexOf("## Structure")));
    expect(read("docs/user-mock.json")).toBe(fixture("user-mock.json"));
    expect(read("docs/user-gmail-mock.json")).toBe(fixture("user-gmail-mock.json"));
  });

  /** A file with the mocks of the annotation in `./a`. */
  const mocked = (rest: string) => `
    import { config } from 'zod-annotate/mock';
    import { annotation } from './a';
    const mocks = config(annotation).defineMock({ id: 'other', mock: () => ({ id: 'other-id' }) });
    ${rest}
  `;
  const exported = (call: string) => annotated("a", call).replace("const annotation", "export const annotation");
  const markdownTo = (file: string) => `__generate_md__({ path: '${file}', mapping: ({ title }) => ({ title, description: [] }) })`;

  it("adds mocks to every markdown file of their annotation, and to no other", () => {
    write("src/a.ts", exported(`${markdownTo("./one.md")}; annotation.${markdownTo("./two.md")}`));
    write("src/b.ts", annotated("b", markdownTo("./b.md")));
    write("src/a.mock.ts", mocked("mocks.__generate_md__({ path: './unused.md' });"));

    expect(run("src")).toMatchObject({ status: 0, stderr: "" });
    expect(["one", "two", "b"].map((name) => read(`src/${name}.md`).includes("### other"))).toEqual([true, true, false]);
    expect(has("src/unused.md")).toBe(false);
  });

  it("writes mocks to a file of their own when their annotation has no markdown, which needs a path", () => {
    write("src/a.ts", exported("getSchema()"));
    write("src/a.mock.ts", mocked("mocks.__generate_md__({ path: './a-mocks.md' });"));

    expect(run("src")).toMatchObject({ status: 0, stderr: "" });
    expect(read("src/a-mocks.md")).toMatch(/^# Examples\n\n`a`\n\n## default\n[^]+\n## other\n\n```json\n\{\n  "id": "other-id"\n\}\n```\n$/);

    write("src/a.mock.ts", mocked("mocks.__generate_md__();"));

    expect(run("src")).toMatchObject({ status: 1, stderr: expect.stringContaining('src/a.mock.ts needs a path, since "a" has no markdown') });
  });

  it("fails for a mock that breaks the schema, naming its file, and for two calls that add mocks to one markdown", () => {
    write("src/a.ts", exported(markdownTo("./a.md")));
    write("src/a.mock.ts", mocked("mocks.defineMock({ id: 'broken', mock: () => ({ id: 1 }) as any }).__generate_md__();"));

    const broken = run("src");

    expect(broken.status).toBe(1);
    expect(broken.stderr).toContain('Could not generate src/a.md, from src/a.mock.ts\nthe mock "broken" of "a"');

    write("src/a.mock.ts", mocked("mocks.__generate_md__(); config(annotation).__generate_md__();"));

    expect(run("src")).toMatchObject({ status: 1, stderr: expect.stringContaining('Two calls add mocks to the markdown of "a"') });
    expect(has("src/a.md")).toBe(false);
  });

  it("scans every kind of script file, and skips node_modules, build output and test files", () => {
    const scanned = ["a.ts", "b.tsx", "c.mts", "d.cts", "e.js", "f.jsx", "g.mjs", "deep/er/h.ts"];
    const skipped = ["node_modules/p/i.ts", "dist/j.js", "build/k.js", "deep/coverage/l.js", ".git/m.js", "n.test.ts", "o.spec.tsx"];

    for (const file of [...scanned, ...skipped]) write(`src/${file}`, annotated(path.basename(file)[0]!));
    write("src/p.cjs", `
      const { z } = require('zod');
      const { annotate } = require('zod-annotate');
      const annotation = annotate({ schema: z.object({}), meta: z.object({ title: z.string() }), namespace: 'p' });
      annotation.defineMeta({ title: { p: 'Root' } });
      annotation.__generate_json__({ path: './p.json' });
    `);

    expect(run("src")).toMatchObject({ status: 0, stderr: "" });
    for (const file of [...scanned, "p.cjs"]) expect(has(`src/${file.replace(/\.\w+$/, ".json")}`), file).toBe(true);
    for (const file of skipped) expect(has(`src/${file.replace(/(\.test|\.spec)?\.\w+$/, ".json")}`), file).toBe(false);
  });

  it("scans only the files that match any --glob, relative to the folder, with the same skips", () => {
    for (const file of ["a.schema.ts", "b.ts", "deep/c.schema.ts", "deep/d.model.ts", "dist/e.schema.ts"]) {
      write(`src/${file}`, annotated(path.basename(file)[0]!));
    }

    expect(run("src", "--glob", "**/*.schema.ts", "--glob", "deep/*.model.ts")).toMatchObject({ status: 0, stderr: "" });
    expect(["a", "b", "deep/c", "deep/d", "dist/e"].map((name) => has(`src/${name}.json`))).toEqual([true, false, true, true, false]);
  });

  it("writes './' and '../' next to the file that makes the call, and any other path from where it runs", () => {
    write("src/deep/a.ts", annotated("a", "__generate_json__({ path: '../up.json' })"));
    write("src/deep/b.ts", annotated("b", "__generate_json__({ path: '/docs/b.json' })"));
    write("src/deep/c.ts", annotated("c", "__generate_json__({ path: 'docs/c.json' })"));
    // the call is in the helper, not in the file that imports it
    write("src/helper/generate.ts", "export const generate = (annotation: any) => annotation.__generate_json__({ path: './from-helper.json' });");
    write("src/deep/d.ts", annotated("d", "getMeta(); generate(annotation)", "import { generate } from '../helper/generate'; // __generate_json__("));

    expect(run("src")).toMatchObject({ status: 0, stderr: "" });
    expect(["src/up.json", "docs/b.json", "docs/c.json", "src/helper/from-helper.json"].map(has)).toEqual([true, true, true, true]);
  });

  it("writes an annotation as it stands at the end, wherever in the file the call sits", () => {
    write("src/a.ts", `
      import { z } from 'zod';
      import { annotate } from 'zod-annotate';

      const annotation = annotate({ schema: z.object({ id: z.string() }), meta: z.object({ title: z.string() }), namespace: 'a' });
      annotation.__generate_md__({ path: './a.md', mapping: (meta) => ({ title: meta.title, description: [] }) });
      annotation.defineMeta({ title: { 'a': 'Late', 'a.id': 'ID' } });
      annotation.defineAllVariants([{ variant: 'v', pick: ['a.id'], meta: { title: 'Also late' } }]);
    `);

    expect(run("src")).toMatchObject({ status: 0, stderr: "" });
    expect(read("src/a.md")).toContain("# Late\n");
    expect(read("src/a.md")).toContain("### Also late\n");
  });

  it("registers a file once when another scanned file imports it too", () => {
    write("src/a.ts", annotated("a"));
    write("src/b.ts", annotated("b", undefined, "import './a';"));

    expect(run("src")).toMatchObject({ status: 0, stderr: "" });
  });

  it("registers it once through a tsconfig path too, with what other files set on it", () => {
    write("src/a.ts", annotated("a", undefined, "import '@/b';").replace("const annotation", "export const annotation"));
    write("src/b.ts", annotated("b", undefined, "import '@/c';"));
    write("src/c.ts", annotated("c").replace("const annotation", "export const annotation"));
    write("src/d.ts", "import { annotation } from '@/c'; // __generate_json__(\nannotation.defineMeta({ title: { 'c': 'From d', 'c.id': 'ID' } });");

    expect(run("src")).toMatchObject({ status: 0, stderr: "" });
    expect(read("src/c.json")).toContain("From d");
  });

  it("follows the paths of the referenced tsconfig that includes the files, when the nearest one has only references", () => {
    // as Vite sets it up; the first reference has paths too, but for other files
    write("tsconfig.json", JSON.stringify({ files: [], references: [{ path: "./tsconfig.node.json" }, { path: "./tsconfig.app.json" }] }));
    write("tsconfig.node.json", JSON.stringify({ compilerOptions: { paths: { "@/*": ["./elsewhere/*"] } }, include: ["vite.config.ts"] }));
    write("tsconfig.app.json", JSON.stringify({ compilerOptions: { paths }, include: ["src"] }));
    cpSync(path.join(root, "tests/fixtures/user.ts"), path.join(project, "src/user.ts"));
    write("src/user.mock.ts", readFileSync(path.join(root, "tests/fixtures/user.mock.ts"), "utf8").replace(/(["'])\.\/user\1/, "'@/user'"));
    // registered once, as through tsconfig.json itself
    write("src/a.ts", annotated("a", undefined, "import '@/b';").replace("const annotation", "export const annotation"));
    write("src/b.ts", annotated("b").replace("const annotation", "export const annotation"));
    write("src/c.ts", "import { annotation } from '@/b'; // __generate_json__(\nannotation.defineMeta({ title: { 'b': 'From c', 'b.id': 'ID' } });");

    expect(run("src")).toMatchObject({ status: 0, stderr: "" });
    expect(read("src/user.md")).toContain(fixture("user-examples.md"));
    expect(read("src/b.json")).toContain("From c");
  });

  it.runIf(process.platform === "win32")("registers it once when the terminal runs in a folder with a lowercase drive letter", () => {
    write("src/a.ts", annotated("a"));
    write("src/b.ts", annotated("b", undefined, "import '@/a';"));

    expect(runIn(project.replace(/^[A-Z]:/, (drive) => drive.toLowerCase()), "src")).toMatchObject({ status: 0, stderr: "" });
  });

  it("imports files that load CSS, images and components, and follows tsconfig paths", () => {
    write("node_modules/ui-kit/package.json", JSON.stringify({ name: "ui-kit", type: "module", exports: "./index.js" }));
    write("node_modules/ui-kit/index.js", "import './kit.css'; export const kit = true;");
    write("node_modules/ui-kit/kit.css", ".kit { color: red }");
    write("src/ui/button.module.css", ".button { color: red }");
    write("src/ui/Button.tsx", `
      import styles from './button.module.css';
      import './missing.css';
      import { kit } from 'ui-kit';
      import logo from './logo.svg?raw';
      import icon from '@/ui/icon.svg';

      export const classes = [styles.button, logo, icon, kit];
      export const Button = () => <button className={styles.button} />;
    `);
    write("src/a.tsx", annotated("a", undefined, "import { classes } from '@/ui/Button'; void classes;"));

    expect(run("src")).toMatchObject({ status: 0, stderr: "" });
    expect(has("src/a.json")).toBe(true);
  });

  it("fails for two calls that write the same file, and writes nothing", () => {
    write("src/a.ts", annotated("a", "__generate_json__({ path: 'docs/same.json' })"));
    write("src/b.ts", annotated("b", "__generate_json__({ path: './../docs/same.json' })"));

    const { status, stderr } = run("src");

    expect(status).toBe(1);
    expect(stderr).toContain("docs/same.json");
    expect(has("docs/same.json")).toBe(false);
  });

  it("fails for a file that can't be imported, names it, and writes nothing", () => {
    write("src/a.ts", annotated("a"));
    write("src/broken.ts", annotated("broken", undefined, "window.alert('hi');"));

    const { status, stderr } = run("src");

    expect(status).toBe(1);
    expect(stderr).toContain("src/broken.ts");
    expect(stderr).toContain("uses the browser");
    expect(has("src/a.json")).toBe(false);
  });

  it("fails for missing meta, a wrong mapping or an unknown variant, naming the file", () => {
    const calls = {
      "__generate_md__({ path: './a.md' })": "mapping is required",
      "__generate_md__({ path: './a.md', mapping: () => ({ title: 'A', description: 'text' }) })": "not an array of strings",
      "__generate_json__({ path: './a.json', variant: 'missing' })": "not a variant",
      "__generate_json__({})": "needs a path",
      "defineAllVariants([]).defineMeta({}); annotation.__generate_json__({ path: './a.json' })": "title",
    };

    for (const [call, message] of Object.entries(calls)) {
      write("src/a.ts", annotated("a", call));

      const { status, stderr } = run("src");

      expect(status, call).toBe(1);
      expect(stderr).toContain("src/a.ts");
      expect(stderr).toContain(message);
    }
  });

  it("exits even when an imported file keeps a timer running", () => {
    write("src/a.ts", annotated("a", undefined, "setInterval(() => {}, 1000);"));

    expect(run("src")).toMatchObject({ status: 0, stderr: "" });
  });

  it("explains itself for --help, and fails for a missing folder or none at all", () => {
    expect(run("--help")).toMatchObject({ status: 0, stdout: expect.stringContaining("Usage: zod-annotate <folder>") });
    expect(run()).toMatchObject({ status: 1, stderr: expect.stringContaining("Usage") });
    expect(run("nowhere")).toMatchObject({ status: 1, stderr: expect.stringContaining("nowhere is not a folder") });
    expect(run(".")).toMatchObject({ status: 0, stdout: expect.stringContaining("No __generate_md__") });
  });
});
