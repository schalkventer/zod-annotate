import { objectOf, type Field } from "./fields";
import { fail, isRecord, type Example, type Internals, type MetaRecord } from "./internals";
import { printJson, printSchema } from "./print";

interface Text {
  readonly title: string;
  readonly description: readonly string[];
}

export interface MarkdownOptions {
  readonly mapping: (meta: MetaRecord) => unknown;
  readonly frontmatter?: Readonly<Record<string, unknown>> | undefined;
  readonly toc?: boolean | undefined;
  /** The mocks to show above the structure, if there are any. */
  readonly examples?: readonly Example[] | undefined;
}

const DEEPEST_HEADING = 6;

/** An annotation as a markdown file: its examples, its structure, then its variants. */
export function renderMarkdown(
  { namespace, base, variants }: Internals,
  { mapping, frontmatter, toc = false, examples = [] }: MarkdownOptions,
): string {
  const blocks: string[] = [];
  const links: string[] = [];
  const anchorOf = createAnchors();

  const textOf = (meta: MetaRecord): Text => readText(mapping({ ...meta }), meta.id);

  /** Adds a heading, or bold text for a level that markdown has no heading for. `depth` is how deep its link goes. */
  function addHeading(level: number, title: string, depth?: number): void {
    if (level > DEEPEST_HEADING) {
      blocks.push(`**${title}**`);

      return;
    }

    const anchor = anchorOf(title);

    blocks.push(`${"#".repeat(level)} ${title}`);
    if (depth !== undefined) links.push(`${"  ".repeat(depth)}- [${title.replace(/[[\]]/g, "\\$&")}](#${anchor})`);
  }

  function addField(field: Field, level: number, meta: MetaRecord, depth?: number): void {
    const { title, description } = textOf(meta);

    addHeading(level, title, depth);
    blocks.push(`\`${field.id}\``, ...description);
    // a field that holds an enum shows its schema although it is a parent, and its options are in there already;
    // an excluded one shows none, since that would show what is below it
    if (!field.option && !field.excluded && objectOf(field.schema) === undefined) blocks.push(codeBlock(printSchema(field.schema), "ts"));
  }

  const root = textOf(base.metaOf(namespace));

  addHeading(1, root.title);

  if (examples.length > 0) addHeading(2, "Examples", 0);

  for (const example of examples) {
    addHeading(3, oneLine(example.name), 1);
    blocks.push(...exampleBlocks(example));
  }

  addHeading(2, "Structure", 0);
  blocks.push(`\`${namespace}\``, ...root.description);

  for (const field of base.fields.values()) {
    const depth = field.path.length;

    if (depth > 0) addField(field, depth + 2, base.metaOf(field.id), depth);
  }

  if (variants.size > 0) addHeading(2, "Variants", 0);

  for (const { fields, metaOf, overridden } of variants.values()) {
    const { title, description } = textOf(metaOf(namespace));

    addHeading(3, title, 1);
    blocks.push(...description);
    if (overridden.length > 0) blocks.push("Overrides:");

    for (const id of overridden) {
      const field = fields.get(id);

      if (field) addField(field, 4, metaOf(id));
    }
  }

  const [heading = "", ...rest] = blocks;
  const top = frontmatter ? [`---\n${toYaml(frontmatter)}---`, heading] : [heading];

  return `${[...top, ...(toc ? [links.join("\n")] : []), ...rest].join("\n\n")}\n`;
}

/** Mocks as a markdown file of their own, for an annotation that has none. */
export function renderExamples(namespace: string, examples: readonly Example[]): string {
  const blocks = examples.flatMap((example) => [`## ${oneLine(example.name)}`, ...exampleBlocks(example)]);

  return `${["# Examples", `\`${namespace}\``, ...blocks].join("\n\n")}\n`;
}

/** What goes under the name of a mock. */
function exampleBlocks({ variant, value }: Example): string[] {
  const code = codeBlock(printJson(value), "json");

  return variant === undefined ? [code] : [`Variant: \`${variant}\``, code];
}

/** What a mapping returned, checked, since a JavaScript file has no types to check it. */
function readText(text: unknown, id: string): Text {
  if (!isRecord(text) || typeof text["title"] !== "string") return fail(`the mapping gives no title for "${id}"`);

  const { title, description } = text;

  if (!Array.isArray(description) || !description.every((paragraph) => typeof paragraph === "string")) {
    return fail(`the mapping gives a description for "${id}" that is not an array of strings`);
  }

  return { title: oneLine(title), description };
}

/** Text that fits in a heading. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Anchors as GitHub makes them: a title that comes back gets a number. */
function createAnchors(): (title: string) => string {
  const used = new Map<string, number>();

  return (title) => {
    const anchor = title
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, "")
      .replaceAll(" ", "-");
    let unique = anchor;

    while (used.has(unique)) {
      const count = (used.get(anchor) ?? 0) + 1;

      used.set(anchor, count);
      unique = `${anchor}-${count}`;
    }

    used.set(unique, 0);

    return unique;
  };
}

function codeBlock(code: string, language: string): string {
  const longest = Math.max(2, ...[...code.matchAll(/`+/g)].map(([ticks]) => ticks.length));
  const fence = "`".repeat(longest + 1);

  return `${fence}${language}\n${code}\n${fence}`;
}

/** An object as block YAML, one line per value, each ending in a line break. */
function toYaml(value: Readonly<Record<string, unknown>>, indent = ""): string {
  return Object.entries(value)
    .filter(([, child]) => child !== undefined)
    .map(([key, child]) => `${indent}${yamlString(key)}:${yamlChild(child, indent)}`)
    .join("");
}

function yamlChild(value: unknown, indent: string): string {
  if (Array.isArray(value) && value.length > 0) {
    return `\n${value.map((item) => `${indent}  - ${yamlInline(item)}\n`).join("")}`;
  }

  if (isPlainObject(value)) {
    const lines = toYaml(value, `${indent}  `);

    return lines === "" ? " {}\n" : `\n${lines}`;
  }

  return ` ${yamlInline(value)}\n`;
}

/** A value on one line. JSON is valid YAML, so it also covers objects and arrays inside an array. */
function yamlInline(value: unknown): string {
  if (typeof value === "string") return yamlString(value);
  if (value instanceof Date) return value.toISOString();

  return JSON.stringify(value) ?? "null";
}

function yamlString(value: string): string {
  const isPlain = /^[a-z_][\w ./-]*$/i.test(value) && !value.endsWith(" ");
  const isKeyword = /^(true|false|null|yes|no|on|off|y|n)$/i.test(value);

  return isPlain && !isKeyword ? value : JSON.stringify(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && !Array.isArray(value) && !(value instanceof Date);
}
