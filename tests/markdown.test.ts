import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { annotate } from "zod-annotate";
import { INTERNALS } from "../src/internals";
import { renderExamples, renderMarkdown, type MarkdownOptions } from "../src/markdown";
import { printJson, printSchema } from "../src/print";

describe("printSchema", () => {
  it.each([
    ["z.string()", z.string()],
    ["z.string().min(2).max(4)", z.string().min(2).max(4)],
    ["z.string().length(6)", z.string().length(6)],
    ["z.string().regex(/^a\\/b$/)", z.string().regex(/^a\/b$/)],
    ["z.email().max(50)", z.email().max(50)],
    ["z.string().email()", z.string().email()],
    ["z.string().datetime()", z.string().datetime()],
    ["z.string().date().max(10)", z.string().date().max(10)],
    ["z.string().regex(/[\\p{L}--[a-z]]/)", z.string().regex(new RegExp("[\\p{L}--[a-z]]", "v"))],
    ["z.stringFormat('cool-id', /* ... */)", z.stringFormat("cool-id", /^cool-/)],
    ["z.hostname()", z.hostname()],
    ["z.hash('sha256')", z.hash("sha256")],
    ["z.hash('sha256', { enc: 'base64' })", z.hash("sha256", { enc: "base64" })],
    ["z.enum({\n  A: 1,\n  B: 'A',\n})", z.enum({ A: 1, B: "A" })],
    ["z.enum({\n  Off: 0,\n  On: 1,\n})", z.enum({ 0: "Off", 1: "On", Off: 0, On: 1 })],
    ["z.uuidv4()", z.uuidv4()],
    ["z.iso.datetime()", z.iso.datetime()],
    ["z.number().int().min(1).max(5)", z.number().int().min(1).max(5)],
    ["z.int32()", z.int32()],
    ["z.number().positive().lt(1)", z.number().positive().lt(1)],
    ["z.number().multipleOf(0.5)", z.number().multipleOf(0.5)],
    ["z.coerce.number()", z.coerce.number()],
    ["z.date().min(new Date('2026-01-01T00:00:00.000Z'))", z.date().min(new Date("2026-01-01"))],
    ["z.boolean().optional()", z.boolean().optional()],
    ["z.string().default('it\\'s').nullable()", z.string().default("it's").nullable()],
    ["z.array(z.string()).min(1)", z.array(z.string()).min(1)],
    ["z.record(z.string(), z.number())", z.record(z.string(), z.number())],
    ["z.partialRecord(z.string(), z.number())", z.partialRecord(z.string(), z.number())],
    ["z.looseRecord(z.string(), z.number())", z.looseRecord(z.string(), z.number())],
    ["z.literal('a')", z.literal("a")],
    ["z.string().transform(/* ... */)", z.string().transform((text) => text.length)],
    ["z.array(z.object({\n  city: z.string(),\n  'post-code': z.string().optional(),\n}))", z.array(z.object({ city: z.string(), "post-code": z.string().optional() }))],
    ["z.union([\n  z.string(),\n  z.number(),\n])", z.union([z.string(), z.number()])],
    ["z.discriminatedUnion('t', [\n  z.object({\n    t: z.literal('a'),\n  }),\n])", z.discriminatedUnion("t", [z.object({ t: z.literal("a") })])],
  ])("prints %s", (code, schema) => {
    expect(printSchema(schema)).toBe(code);
  });

  it("writes up to 7 options of an enum or a union, and only the first 6 of more", () => {
    const options = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

    expect(printSchema(z.enum(options.slice(0, 7))).split("\n")).toHaveLength(9);
    expect(printSchema(z.enum(options))).toBe("z.enum([\n  'a',\n  'b',\n  'c',\n  'd',\n  'e',\n  'f',\n  // +2 more...\n])");
    expect(printSchema(z.union(options.map((option) => z.literal(option))))).toContain("  z.literal('f'),\n  // +2 more...\n");
  });

  it("stops at a schema that holds itself", () => {
    const Node: z.ZodObject = z.object({
      get children() {
        return z.array(Node);
      },
    });

    expect(printSchema(Node)).toBe("z.object({\n  children: z.array(/* recursive */),\n})");
  });
});

describe("printJson", () => {
  it("writes what JSON has no form for as the closest thing it has", () => {
    const value = { on: new Date("2026-01-01"), size: 10n, tags: new Set(["a"]), byId: new Map([["b", 1n]]), left: undefined };

    expect(JSON.parse(printJson(value))).toEqual({ on: "2026-01-01T00:00:00.000Z", size: "10", tags: ["a"], byId: [["b", "1"]] });
  });
});

describe("renderMarkdown", () => {
  const annotation = annotate({
    namespace: "a",
    meta: z.object({ title: z.string() }),
    schema: z.object({ b: z.object({ c: z.object({ d: z.object({ e: z.object({ f: z.string() }), same: z.string() }) }) }), same: z.string() }),
  });

  annotation.defineMeta({
    title: { "a": "A", "a.b": "B", "a.b.c": "C", "a.b.c.d": "D", "a.b.c.d.e": "E", "a.b.c.d.e.f": "F", "a.b.c.d.same": "Deep", "a.same": "B" },
  });

  const render = (options: Partial<MarkdownOptions> = {}) =>
    renderMarkdown(annotation[INTERNALS], { mapping: ({ title }) => ({ title, description: [] }), ...options });

  it("writes ids deeper than H6 as bold text, and leaves them out of the table of contents", () => {
    const markdown = render({ toc: true });

    expect(markdown).toContain("\n###### E\n");
    expect(markdown).toContain("\n**F**\n\n`a.b.c.d.e.f`\n");
    expect(markdown).toContain("        - [E](#e)\n        - [Deep](#deep)\n  - [B](#b-1)\n");
    expect(markdown).not.toContain("[F]");
  });

  it("leaves out the front matter, the table of contents and the variants when there are none", () => {
    expect(render()).toMatch(/^# A\n\n## Structure\n\n`a`\n\n### B\n/);
    expect(render()).not.toContain("## Variants");
  });

  it("writes examples above the structure, with links to them, and counts their anchors first", () => {
    const examples = [{ name: "b", value: { same: "```" } }, { name: "b", variant: "v", value: {} }];
    const markdown = render({ examples, toc: true });

    expect(markdown).toContain("- [Examples](#examples)\n  - [b](#b)\n  - [b](#b-1)\n- [Structure](#structure)\n  - [B](#b-2)\n");
    expect(markdown).toContain(
      '\n\n## Examples\n\n### b\n\n````json\n{\n  "same": "```"\n}\n````\n\n### b\n\nVariant: `v`\n\n```json\n{}\n```\n\n## Structure\n',
    );
    expect(render({ examples: [] })).not.toContain("## Examples");
  });

  it("writes examples as a file of their own", () => {
    expect(renderExamples("a", [{ name: "default", value: { b: 1 } }])).toBe('# Examples\n\n`a`\n\n## default\n\n```json\n{\n  "b": 1\n}\n```\n');
  });

  it("writes front matter as YAML, with quotes only where a value needs them", () => {
    const frontmatter = { title: "Users: all", plain: "two words", off: "no", order: 2, draft: false, none: null, left: undefined, tags: ["a", "#b"], nested: { deep: { er: "x" } }, empty: [] };

    expect(render({ frontmatter })).toMatch(
      /^---\ntitle: "Users: all"\nplain: two words\n"off": "no"\norder: 2\ndraft: false\nnone: null\ntags:\n  - a\n  - "#b"\nnested:\n  deep:\n    er: x\nempty: \[\]\n---\n\n# A\n/,
    );
  });

  it("writes a front matter object with nothing but undefined in it as an empty object, not as null", () => {
    expect(render({ frontmatter: { nested: { left: undefined }, last: 1 } })).toMatch(/^---\nnested: \{\}\nlast: 1\n---\n/);
  });
});

describe("README.md", () => {
  it.each(["user.ts", "user.mock.ts", "user.md", "user.json", "user-email-only.json", "user-examples.md", "user-mock.json", "user-gmail-mock.json"])("shows tests/fixtures/%s as it is", (name) => {
    const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8").replaceAll("\r\n", "\n");

    expect(read("../README.md")).toContain(read(`./fixtures/${name}`));
  });
});
