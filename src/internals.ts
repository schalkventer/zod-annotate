import type { ZodObject } from "zod";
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
  /** A value of the base, such as a mock, with only the fields the variant holds, and its name under `variant`. */
  fromBase(value: Record<string, unknown>): Record<string, unknown>;
}

export interface Internals<Types extends AnnotationTypes = AnnotationTypes> {
  readonly namespace: string;
  /** The schema as it was given to `annotate`, without the `variant` that `getSchema()` adds to its root. */
  readonly schema: ZodObject;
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
  readonly method: (options: never) => void;
  /**
   * Set when the call was made on the mocks of the annotation: makes what to write, one mock for
   * json and all of them for md. It comes with the call, so the CLI never imports Faker itself.
   */
  readonly examples?: () => readonly Example[];
}

/** One mock, as the CLI writes it. */
export interface Example {
  readonly name: string;
  /** The variant that the mock was defined on, if it is not one of the base. */
  readonly variant?: string;
  readonly value: unknown;
}

/** Hands a call to the zod-annotate CLI, if that is what is running this file. */
export function handToCli(call: GenerateCall): void {
  const hook: unknown = Reflect.get(globalThis, GENERATE_HOOK);

  if (typeof hook === "function") hook(call);
}

export function fail(message: string): never {
  throw new Error(`[zod-annotate] ${message}`);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
