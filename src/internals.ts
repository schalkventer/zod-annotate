import type { Fields } from "./fields";
import type { AnnotationTypes } from "./types";

/** Where the CLI puts the function that every `__generate_*__` call is handed to. */
export const GENERATE_HOOK: unique symbol = Symbol.for("zod-annotate");

/**
 * What the mock entry and the CLI read from an annotation. It is a registered symbol, so it also
 * works when they load another copy of this module than the annotation came from.
 */
export const INTERNALS: unique symbol = Symbol.for("zod-annotate/internals");

/** The meta of one id. */
export type MetaRecord = { readonly id: string } & Readonly<Record<string, unknown>>;

/** The ids of an annotation or of one of its variants, and their meta. */
export interface View {
  readonly fields: Fields;
  metaOf(id: string): MetaRecord;
}

export interface VariantView extends View {
  /** The ids that `overrides` names, in schema order. */
  readonly overridden: readonly string[];
}

export interface Internals<Types extends AnnotationTypes = AnnotationTypes> {
  readonly namespace: string;
  readonly base: View;
  readonly variants: ReadonlyMap<string, VariantView>;
  /** Only there for type inference; never set. */
  readonly types?: Types;
}

/** One `__generate_md__` or `__generate_json__` call, as the CLI gets it. */
export interface GenerateCall {
  readonly format: "md" | "json";
  readonly annotation: Internals;
  readonly options: unknown;
  /** The method that was called, so the CLI can tell from the stack which file called it. */
  readonly method: (options: unknown) => void;
}

export function fail(message: string): never {
  throw new Error(`[zod-annotate] ${message}`);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
