import { ZodExactOptional, ZodNullable, ZodObject, ZodOptional, type z } from "zod";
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
export declare function isOptionalOrNullable(schema: unknown): schema is ZodOptional | ZodExactOptional | ZodNullable;
/** The `z.object()` a parent holds, inside any `.nullable()` and `.optional()`; undefined for a leaf. */
export declare function objectOf(schema: z.core.$ZodType): ZodObject | undefined;
/** Every field of a schema by id, parents before their children, in schema order. */
export declare function collectFields(root: ZodObject, namespace: string, separator: string): Fields;
