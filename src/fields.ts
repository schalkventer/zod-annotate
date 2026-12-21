import { ZodExactOptional, ZodNullable, ZodObject, ZodOptional, type z } from "zod";
import { fail, isRecord } from "./internals";

/** One id of an annotation, and where it sits in the schema. */
export interface Field {
  readonly id: string;
  /** The keys that lead from the root to this field; its length is the depth. */
  readonly path: readonly string[];
  /** The schema as it was written, `.nullable()` and `.optional()` included. */
  readonly schema: z.core.$ZodType;
  /** Whether it holds a `z.object()`, so its keys have ids of their own. */
  readonly parent: boolean;
}

export type Fields = ReadonlyMap<string, Field>;

export function isOptionalOrNullable(schema: unknown): schema is ZodOptional | ZodExactOptional | ZodNullable {
  return schema instanceof ZodOptional || schema instanceof ZodExactOptional || schema instanceof ZodNullable;
}

/** The `z.object()` a parent holds, inside any `.nullable()` and `.optional()`; undefined for a leaf. */
export function objectOf(schema: z.core.$ZodType): ZodObject | undefined {
  if (schema instanceof ZodObject) return schema;

  return isOptionalOrNullable(schema) ? objectOf(schema.unwrap()) : undefined;
}

/** Every field of a schema by id, parents before their children, in schema order. */
export function collectFields(root: ZodObject, namespace: string, separator: string): Fields {
  const fields = new Map<string, Field>();

  const visit = (schema: z.core.$ZodType, id: string, path: readonly string[], ancestors: readonly ZodObject[]): void => {
    const object = objectOf(schema);
    const key = path.at(-1);

    // a longer separator can also form where two keys meet, as '--' does in 'a-' + '--' + 'b'
    if (key !== undefined && id.split(separator).at(-1) !== key) {
      fail(`the separator "${separator}" can't appear in a key of the schema, or overlap with one, as in "${id}"`);
    }

    if (object && ancestors.includes(object)) {
      fail(
        `"${id}" holds one of its own parents, so its ids would never end. Wrap it in z.lazy() or z.array() to make it a leaf.`,
      );
    }

    fields.set(id, { id, path, schema, parent: object !== undefined });

    if (!object) return;

    for (const [key, child] of Object.entries(object.shape)) {
      visit(child, `${id}${separator}${key}`, [...path, key], [...ancestors, object]);
    }
  };

  visit(root, namespace, [], []);

  return fields;
}

/** Keeps only the fields a variant holds; a parent that is null stays null. */
export function trimObject(value: Record<string, unknown>, { shape }: ZodObject): Record<string, unknown> {
  const trimmed: Record<string, unknown> = {};

  for (const [key, schema] of Object.entries(shape)) {
    if (!Object.hasOwn(value, key)) continue;

    const child = value[key];
    const object = objectOf(schema);

    trimmed[key] = object && isRecord(child) ? trimObject(child, object) : child;
  }

  return trimmed;
}
