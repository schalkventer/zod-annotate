import { type z } from "zod";
import type { AnnotateOptions, Annotation, FieldsOf, MetaInput } from "./types";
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
export declare function annotate<Schema extends z.ZodObject, Meta extends z.ZodObject, const Namespace extends string, const Separator extends string = ".", const Fallback extends Partial<MetaInput<Meta>> = {}>(options: AnnotateOptions<Schema, Meta, Namespace, Separator, Fallback>): Annotation<{
    schema: Schema;
    meta: Meta;
    namespace: Namespace;
    separator: Separator;
    fallback: keyof Fallback;
    variants: {};
    field: FieldsOf<Schema, Namespace, Separator>;
}>;
