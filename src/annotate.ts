import {
  discriminatedUnion,
  exactOptional,
  literal,
  null as nullSchema,
  nullable,
  object,
  optional,
  safeParse,
  ZodExactOptional,
  ZodNullable,
  ZodObject,
  ZodOptional,
  type z,
} from "zod";
import { collectFields, isParent, objectOf, trimObject, type Field, type Fields } from "./fields";
import { fail, handToCli, INTERNALS, isRecord, type Internals, type MetaRecord, type VariantView, type View } from "./internals";
import type { AnnotateOptions, Annotation, FieldsOf, MetaInput, ParentId } from "./types";

type Values = Readonly<Record<string, unknown>>;

/** What `defineValues` was given, as the schema parsed it: one record per id, in the order of its list. */
type Records = ReadonlyMap<string, Record<string, unknown>>;

interface Query {
  readonly id?: string;
  readonly depth?: number;
  readonly parents?: boolean;
}

/**
 * The key that `getSchema()` adds to the root of the schema: on a variant, its name as a
 * `z.literal()`; on the annotation itself, `z.null().optional()`, so its data never has to carry
 * it. `getUnion()` tells them apart by it.
 */
const VARIANT_KEY = "variant";

interface VariantOptions {
  readonly variant: string;
  readonly pick: readonly string[];
  readonly meta: Values;
  readonly overrides?: Values;
}

/**
 * Attaches the text people see for each field, and notes for developers, to a Zod object schema.
 *
 * @example
 * const annotation = annotate({
 *   schema: z.object({ id: z.string() }),
 *   meta: z.object({ title: z.string(), description: z.string().nullable() }),
 *   namespace: 'user',
 *   fallback: { description: null },
 * });
 *
 * annotation.defineMeta({ title: { 'user': 'User', 'user.id': 'ID' } });
 * annotation.getMeta('user.id'); // { id: 'user.id', title: 'ID', description: null }
 */
export function annotate<
  Schema extends z.ZodObject,
  Meta extends z.ZodObject,
  const Namespace extends string,
  const Separator extends string = ".",
  const Fallback extends Partial<MetaInput<Meta>> = {},
  const Enums extends boolean = true,
  const Excluded extends ParentId<FieldsOf<Schema, Namespace, Separator, Enums>> = never,
>(
  options: AnnotateOptions<Schema, Meta, Namespace, Separator, Fallback, Enums, Excluded>,
): Annotation<{
  schema: Schema;
  meta: Meta;
  namespace: Namespace;
  separator: Separator;
  enums: Enums;
  exclude: Excluded;
  fallback: keyof Fallback;
  variants: {};
  field: FieldsOf<Schema, Namespace, Separator, Enums, Excluded>;
}>;
export function annotate(options: {
  readonly schema: ZodObject;
  readonly meta: ZodObject;
  readonly namespace: string;
  readonly separator?: string;
  readonly enums?: boolean;
  readonly exclude?: readonly string[];
  readonly fallback?: Values;
}): unknown {
  const { schema, meta, namespace, separator = ".", enums = true, exclude = [], fallback = {} } = options;

  if (!(schema instanceof ZodObject)) fail("schema must be a z.object()");
  if (!(meta instanceof ZodObject)) fail("meta must be a z.object() that describes the meta of every id");
  if (Object.hasOwn(meta.shape, "id")) fail('meta can\'t have a property called "id", since every meta gets its own id');
  if (namespace === "") fail("namespace can't be empty");
  if (separator === "") fail("separator can't be empty");
  if (namespace.includes(separator)) fail(`the separator "${separator}" can't appear in the namespace "${namespace}"`);

  if (Object.hasOwn(schema.shape, VARIANT_KEY)) {
    fail(
      `the schema of "${namespace}" can't have a field called "${VARIANT_KEY}" at its root, since getSchema() adds one there, ` +
        "to tell it apart from its variants",
    );
  }

  // the key that tells it apart from its variants is no id, so it is only in the schema of the root
  const fields = withRootSchema(
    collectFields(schema, namespace, separator, enums, exclude),
    namespace,
    schema.safeExtend({ [VARIANT_KEY]: nullSchema().optional() }),
  );

  for (const id of exclude) {
    // what is below another excluded id is gone already, so there is nothing left to check
    if (exclude.some((other) => id.startsWith(other + separator))) continue;

    const field = fields.get(id) ?? fail(`exclude names "${id}", which is not an id of "${namespace}"`);

    if (!isParent(field.schema, enums)) fail(`exclude names "${id}", which has no ids below it to exclude`);
  }

  const properties = Object.keys(meta.shape);

  checkProperties(fallback, "fallback");
  for (const [property, value] of Object.entries(fallback)) checkValue(property, value, "fallback");

  let definition: Values = {};
  // undefined until defineValues is called, since an empty list still counts as defined values
  let records: Records | undefined;
  let variants: ReadonlyMap<string, ReturnType<typeof createVariant>> | undefined;

  function checkProperties(values: Values, where: string): void {
    const unknown = Object.keys(values).find((property) => !properties.includes(property));

    if (unknown !== undefined) fail(`${where} sets "${unknown}", which is not a property of meta`);
  }

  function checkValue(property: string, value: unknown, where: string): void {
    const schemaOfProperty = meta.shape[property];
    const result = schemaOfProperty ? safeParse(schemaOfProperty, value) : undefined;

    if (result?.error) fail(`${where} has an invalid "${property}": ${describeIssues(result.error)}`);
  }

  /** One meta, checked against the meta schema. `valueOf` gives undefined for what it leaves to the fallback. */
  function createMeta(id: string, where: string, valueOf: (property: string) => unknown): MetaRecord {
    const values: Record<string, unknown> = {};

    for (const property of properties) {
      const value = valueOf(property);

      values[property] = value === undefined ? fallback[property] : value;
    }

    const result = meta.safeParse(values);

    if (!result.success) fail(`${where} is incomplete or invalid: ${describeIssues(result.error)}`);

    return { id, ...result.data };
  }

  function metaFrom(id: string, ...layers: readonly Values[]): MetaRecord {
    return createMeta(id, `the meta of "${id}"`, (property) => {
      for (const layer of layers) {
        const value = valueIn(layer[property], id);

        if (value !== undefined) return value;
      }
    });
  }

  const base: View = { fields, metaOf: (id) => metaFrom(id, definition) };

  function createVariant({ variant: name, pick, meta: own, overrides = {} }: VariantOptions) {
    const where = `the variant "${name}"`;

    for (const id of pick) {
      if (fieldAt(fields, id).option) fail(`${where} picks "${id}", which is one option of an enum; pick the field that holds the enum instead`);
    }

    checkProperties(own, `the meta of ${where}`);
    checkProperties(overrides, `overrides of ${where}`);

    const kept = new Set<string>([namespace]);

    for (const { id } of fields.values()) {
      const isKept = pick.some(
        (picked) => id === picked || id.startsWith(picked + separator) || picked.startsWith(id + separator),
      );

      if (isKept) kept.add(id);
    }

    const overridden = new Set<string>();

    for (const [property, values] of Object.entries(overrides)) {
      for (const [id, value] of entriesOf(values)) {
        if (id === namespace) fail(`overrides of ${where} can't name "${id}": its meta comes from the variant itself`);
        if (!kept.has(id)) fail(`overrides of ${where} name "${id}", which it does not pick`);
        if (value === undefined) continue;

        checkValue(property, value, `the override of "${id}" in ${where}`);
        overridden.add(id);
      }
    }

    const keptSchema = trim(schema, namespace);
    // the name is no id, so it has no meta: it is only in the schema of the root, and in its values
    const keptFields = withRootSchema(
      collectFields(keptSchema, namespace, separator, enums, exclude),
      namespace,
      keptSchema.safeExtend({ [VARIANT_KEY]: literal(name) }),
    );
    const variantMeta = createMeta(name, `the meta of ${where}`, (property) => own[property]);

    /** The schema with only the kept ids; whatever is kept whole stays the schema it was. */
    function trim(whole: ZodObject, id: string): ZodObject {
      if (isWhole(id)) return whole;

      const shape: Record<string, z.core.$ZodType> = {};

      for (const [key, child] of Object.entries(whole.shape)) {
        const childId = id + separator + key;

        if (kept.has(childId)) shape[key] = trimChild(child, childId);
      }

      const trimmed: ZodObject = object(shape);
      const { catchall } = whole.def;

      return catchall ? trimmed.catchall(catchall) : trimmed;
    }

    function isWhole(id: string): boolean {
      return [...fields.keys()].every((other) => !other.startsWith(id + separator) || kept.has(other));
    }

    function trimChild(child: z.core.$ZodType, id: string): z.core.$ZodType {
      if (objectOf(child) === undefined || isWhole(id)) return child;
      if (child instanceof ZodObject) return trim(child, id);
      if (child instanceof ZodNullable) return nullable(trimChild(child.unwrap(), id));
      if (child instanceof ZodExactOptional) return exactOptional(trimChild(child.unwrap(), id));
      if (child instanceof ZodOptional) return optional(trimChild(child.unwrap(), id));

      return child;
    }

    /** A value of the base, with only the kept fields, and the name of the variant. */
    function fromBase(value: Record<string, unknown>): Record<string, unknown> {
      return { ...trimObject(value, keptSchema), [VARIANT_KEY]: name };
    }

    let trimmedFrom: Records | undefined;
    let trimmed: Records | undefined;

    /** The records with only the kept fields, trimmed once for every call to defineValues. */
    function recordsOf(): Records | undefined {
      if (trimmedFrom !== records) {
        trimmed = records && new Map([...records].map(([id, record]) => [id, fromBase(record)]));
        trimmedFrom = records;
      }

      return trimmed;
    }

    return {
      meta: variantMeta,
      fields: keptFields,
      overridden: [...keptFields.keys()].filter((id) => overridden.has(id)),
      metaOf: (id: string) => (id === namespace ? { ...variantMeta, id: namespace } : metaFrom(id, overrides, definition)),
      fromBase,
      recordsOf,
    };
  }

  function variantAt(name: string) {
    const variant = variants?.get(name);

    return variant ?? fail(`"${name}" is not a variant of "${namespace}"`);
  }

  /**
   * What `getSchema()` gives for every variant, under its name, in the order they were given, after
   * that of the annotation itself, under its namespace, if `withBase` is true.
   */
  function schemasByName(withBase: boolean): [string, ZodObject][] {
    const views: [string, View][] = [...(withBase ? [[namespace, base] as [string, View]] : []), ...(variants ?? [])];

    // the root of every view is a z.object(), with the key that tells it apart from the others
    return views.map(([name, view]) => [name, fieldAt(view.fields, namespace).schema as ZodObject]);
  }

  const internals: Internals = {
    namespace,
    schema,
    base,
    get variants() {
      return variants ?? new Map<string, VariantView>();
    },
  };

  const annotation = {
    ...createReader(base, namespace, separator, () => records),
    [INTERNALS]: internals,

    defineMeta(next: Values): void {
      checkProperties(next, "defineMeta");

      for (const [property, values] of Object.entries(next)) {
        const unknown = entriesOf(values).find(([id]) => !fields.has(id));

        if (unknown) fail(`defineMeta sets "${property}" for "${unknown[0]}", which is not an id of "${namespace}"`);
      }

      for (const id of fields.keys()) metaFrom(id, next);

      definition = next;
    },

    defineValues(next: Values): void {
      if (!Object.hasOwn(schema.shape, "id")) {
        fail(`defineValues needs a field called "id" at the root of the schema of "${namespace}", to tell its records apart`);
      }

      if (!Array.isArray(next.id)) fail('defineValues needs "id" as a list, with the id of every record');

      const ids: readonly unknown[] = next.id;
      const others = Object.entries(next).filter(([field]) => field !== "id");
      const listed = new Set<string>();

      for (const id of ids) {
        if (typeof id !== "string") fail(`defineValues takes only strings as ids, and ${String(id)} is not one`);
        if (listed.has(id)) fail(`defineValues lists the id "${id}" twice`);

        listed.add(id);
      }

      for (const [field, values] of others) {
        if (!Object.hasOwn(schema.shape, field)) fail(`defineValues sets "${field}", which is not a field of "${namespace}"`);
        if (values !== undefined && !isRecord(values)) fail(`defineValues needs "${field}" as an object, with a value per id`);

        const unlisted = entriesOf(values).find(([id]) => !listed.has(id));

        if (unlisted) fail(`defineValues sets "${field}" for "${unlisted[0]}", which is not in its list of ids`);
      }

      const defined = new Map<string, Record<string, unknown>>();

      for (const id of listed) {
        const record: Record<string, unknown> = { id };

        for (const [field, values] of others) {
          const value = valueIn(values, id);

          // a field with no value for this record is left out, so the schema decides whether it may be missing
          if (value !== undefined) record[field] = value;
        }

        const result = schema.safeParse(record);

        if (!result.success) fail(`the values of "${id}" don't fit the schema of "${namespace}": ${describeIssues(result.error)}`);

        defined.set(id, result.data);
      }

      records = defined;
    },

    defineAllVariants(definitions: readonly VariantOptions[]): unknown {
      if (variants) fail(`the variants of "${namespace}" are already defined; pass all of them in one call`);

      const defined = new Map<string, ReturnType<typeof createVariant>>();

      for (const options of definitions) {
        if (defined.has(options.variant)) fail(`"${namespace}" has two variants called "${options.variant}"`);

        defined.set(options.variant, createVariant(options));
      }

      variants = defined;

      return annotation;
    },

    variant(name?: string) {
      const readerOf = (variant: ReturnType<typeof createVariant>) =>
        createReader(variant, namespace, separator, variant.recordsOf);

      return name === undefined
        ? Object.fromEntries([...(variants ?? [])].map(([variantName, variant]) => [variantName, readerOf(variant)]))
        : readerOf(variantAt(name));
    },

    getVariant: (name?: string) =>
      name === undefined
        ? [...(variants?.values() ?? [])].map((variant) => ({ ...variant.meta }))
        : { ...variantAt(name).meta },

    getUnion({ base: withBase = false }: { readonly base?: boolean } = {}): unknown {
      const [first, ...rest] = schemasByName(withBase).map(([, schemaOfView]) => schemaOfView);

      if (!first) fail(`getUnion() needs at least one variant, and "${namespace}" has none; pass base: true to include the annotation itself`);

      return discriminatedUnion(VARIANT_KEY, [first, ...rest]);
    },

    getRecord({ base: withBase = false }: { readonly base?: boolean } = {}): unknown {
      if (withBase && variants?.has(namespace)) {
        fail(`getRecord({ base: true }) can't key a variant called "${namespace}" by its name, since the annotation itself has that key`);
      }

      return object(Object.fromEntries(schemasByName(withBase)));
    },

    __generate_md__(options: unknown): void {
      handToCli({ format: "md", annotation: internals, options, method: annotation.__generate_md__ });
    },

    __generate_json__(options: unknown): void {
      handToCli({ format: "json", annotation: internals, options, method: annotation.__generate_json__ });
    },
  };

  return annotation;
}

/**
 * The methods an annotation and its variants share, over the ids in `view`. `recordsOf` gives what
 * `defineValues` set, as it is now, so a reader made before that call sees its values too.
 */
function createReader(view: View, namespace: string, separator: string, recordsOf: () => Records | undefined) {
  const { fields, metaOf } = view;

  function below(id: string, depth: number, parents: boolean): Field[] {
    const from = fieldAt(fields, id);

    if (!Number.isInteger(depth) || depth < 0) fail(`depth must be 0 or a positive whole number, not ${depth}`);

    return [...fields.values()].filter(
      (field) =>
        field.id.startsWith(id + separator) &&
        field.path.length === from.path.length + depth &&
        (parents || !field.parent),
    );
  }

  return {
    getMeta(query: string | Query = {}): MetaRecord | MetaRecord[] {
      const { id, depth, parents = false } = typeof query === "string" ? { id: query } : query;

      if (id === undefined && depth === undefined) {
        return [...fields.values()].filter((field) => parents || !field.parent).map((field) => metaOf(field.id));
      }

      const from = id ?? namespace;

      return depth === undefined || depth === 0
        ? metaOf(fieldAt(fields, from).id)
        : below(from, depth, parents).map((field) => metaOf(field.id));
    },

    getSchema(query: string | Query = {}): z.core.$ZodType | z.core.$ZodType[] {
      const { id = namespace, depth, parents = false } = typeof query === "string" ? { id: query } : query;

      return depth === undefined || depth === 0
        ? fieldAt(fields, id).schema
        : below(id, depth, parents).map((field) => field.schema);
    },

    getValue(query?: string | { readonly data: unknown; readonly id?: string; readonly strict?: boolean }): unknown {
      const records = recordsOf();

      if (query === undefined) {
        return records
          ? [...records.values()]
          : fail(`getValue() with no arguments needs the values of "${namespace}"; call defineValues first`);
      }

      const { data, id = namespace, strict = true } = typeof query === "string" ? { data: query } : query;
      const path = pathOf(fields, id);

      let value = startOf(records, data, namespace);

      for (const key of path) {
        if (!isRecord(value)) return strict ? failMissing(id) : null;

        value = value[key];
      }

      return value;
    },

    setValue({ data, id, value, strict = true }: { data: unknown; id: string; value: unknown; strict?: boolean }): unknown {
      if (recordsOf()) fail(`setValue can't be called on "${namespace}", since its values come from defineValues`);

      const replace = (current: unknown, [key, ...rest]: readonly string[], exists: boolean): unknown => {
        if (key === undefined) return typeof value === "function" ? value(exists ? current : null) : value;
        if (isRecord(current)) return { ...current, [key]: replace(current[key], rest, exists) };

        return strict ? failMissing(id) : { [key]: replace(undefined, rest, false) };
      };

      return replace(data, pathOf(fields, id), true);
    },
  };
}

/** The same fields, with `schema` as the schema of the root. */
function withRootSchema(fields: Fields, namespace: string, schema: ZodObject): Fields {
  return new Map([...fields].map(([id, field]) => [id, id === namespace ? { ...field, schema } : field]));
}

function fieldAt(fields: Fields, id: string): Field {
  return fields.get(id) ?? fail(`"${id}" is not one of these ids: ${[...fields.keys()].join(", ")}`);
}

/** Where in the data the value of a field is; an option of an enum has none, unless it is a key of a record. */
function pathOf(fields: Fields, id: string): readonly string[] {
  const { path, place } = fieldAt(fields, id);

  return place ? path : fail(`"${id}" is one option of an enum, so it has no value of its own; use the id of the field that holds the enum instead`);
}

/** Where `getValue` starts: the record with the id in `data` if `defineValues` set any, or else `data` itself. */
function startOf(records: Records | undefined, data: unknown, namespace: string): unknown {
  if (!records) {
    if (typeof data !== "string") return data;

    fail(`getValue can't look up "${data}", since "${namespace}" has no values; call defineValues first, or pass the whole value as data`);
  }

  if (typeof data !== "string") {
    fail(`getValue needs the id of a record as data, not the record itself, since the values of "${namespace}" come from defineValues`);
  }

  return records.get(data) ?? fail(`"${data}" is not one of the ids that defineValues was given for "${namespace}"`);
}

function entriesOf(values: unknown): [string, unknown][] {
  return isRecord(values) ? Object.entries(values) : [];
}

function valueIn(values: unknown, id: string): unknown {
  return isRecord(values) && Object.hasOwn(values, id) ? values[id] : undefined;
}

function describeIssues(error: z.core.$ZodError): string {
  return error.issues.map(({ path, message }) => (path.length > 0 ? `${path.join(".")}: ${message}` : message)).join("; ");
}

function failMissing(id: string): never {
  return fail(`"${id}" has no value here, since one of its parents is missing; pass strict: false to allow that`);
}
