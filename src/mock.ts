import { base as baseLocale, en, Faker, faker } from "@faker-js/faker";
import { safeParse, ZodAny, ZodArray, ZodCatch, ZodDefault, ZodIntersection, ZodNonOptional, ZodNull, ZodObject, ZodPrefault, ZodReadonly, ZodUndefined, ZodUnion, ZodUnknown, type z } from "zod";
import { fake, seed as seedSchemaFaker, setFaker } from "zod-schema-faker/v4";
import { isOptionalOrNullable, objectOf } from "./fields";
import { singular, valuesForName } from "./generators";
import { fail, handToCli, INTERNALS, isRecord, type Example, type Internals, type View } from "./internals";
import type { AnyAnnotation, SchemaOfVariant, TypesOf } from "./types";

/** Builds one mock from the default mock for the same seed. */
type MockFunction<Value> = (defaultMock: Value) => Value;

type BaseValue<A extends AnyAnnotation> = z.output<TypesOf<A>["schema"]>;
type VariantName<A extends AnyAnnotation> = keyof TypesOf<A>["variants"] & string;
type VariantValue<A extends AnyAnnotation, Name extends VariantName<A>> = z.output<SchemaOfVariant<TypesOf<A>, Name>>;

/**
 * The names come from the mocks as they are written, in `OwnMocks`; each function is checked against
 * its variant. TypeScript infers nothing for `OwnMocks` when one of those functions has a type error,
 * so `OwnName`, the names across every variant, keeps that one error from causing more of them.
 */
type VariantMockOptions<A extends AnyAnnotation, OwnMocks, OwnName extends string> = {
  readonly [Variant in keyof OwnMocks]: OwnMocks[Variant] & {
    readonly [Name in keyof OwnMocks[Variant]]: MockFunction<VariantValue<A, Extract<Variant, VariantName<A>>>>;
  };
} & { readonly [Variant in VariantName<A>]?: unknown } & {
  readonly [variant: string]: { readonly [Name in OwnName]?: unknown };
} & {
  readonly [Variant in Exclude<keyof OwnMocks, VariantName<A>>]: never;
};

type NamesOf<OwnMocks, OwnName, Variant> = [keyof OwnMocks] extends [never]
  ? OwnName
  : Variant extends keyof OwnMocks
    ? keyof OwnMocks[Variant] & string
    : never;

/** The mocks of one variant. */
export interface VariantMocks<Value, Name extends string> {
  /**
   * The mock with this name, or the default one. The same seed always gives the same data; without
   * one, it is random.
   */
  mock(name?: Name | "default", seed?: number): Value;
}

/** The mocks of an annotation, and of each of its variants. */
export interface Mocks<A extends AnyAnnotation, Name extends string, OwnMocks, OwnName extends string> extends VariantMocks<BaseValue<A>, Name> {
  /** The mocks of one variant: its own, and every base mock trimmed to its pick. */
  variant<Variant extends VariantName<A>>(
    name: Variant,
  ): VariantMocks<VariantValue<A, Variant>, Name | NamesOf<OwnMocks, OwnName, Variant>>;
}

/** What `defineMock` takes. */
export interface MockDefinition<Value, Name extends string> {
  /** The name of the mock, unique where it is defined. One called 'default' replaces the generated one, and the others build on it. */
  readonly id: Name;
  /**
   * Gets the default mock for the same seed, and returns the fields that differ from it. The fields
   * it leaves out stay as they are in the default mock; a field that holds an object is replaced whole.
   */
  readonly mock: (defaultMock: Value) => Partial<Value>;
}

/** The mocks of one variant, as `config` gives them. */
export interface VariantMockConfig<Value, Name extends string> extends VariantMocks<Value, Name> {
  /** Adds a mock. It returns these same mocks, typed with the new name, so use what it returns. */
  defineMock<const Id extends string>(definition: MockDefinition<Value, Id>): VariantMockConfig<Value, Name | Id>;

  /**
   * Marks one mock for the zod-annotate CLI, which writes it to a JSON file. Does nothing at
   * runtime.
   */
  __generate_json__(options: {
    /** The file to write. './' and '../' are relative to this file, the rest to the folder the CLI runs in. */
    path: string;
    /** The mock to write; 'default' by default. */
    id?: Name | "default";
    /** The seed of the mock; always the same one by default, so the file only changes when the mock does. */
    seed?: number;
  }): void;
}

/** What `config` returns: the mocks of an annotation, and of each of its variants. */
export interface MockConfig<A extends AnyAnnotation, Name extends string> extends VariantMockConfig<BaseValue<A>, Name> {
  /** Adds a mock. It returns these same mocks, typed with the new name, so use what it returns. */
  defineMock<const Id extends string>(definition: MockDefinition<BaseValue<A>, Id>): MockConfig<A, Name | Id>;

  /** The mocks of one variant, with the same methods: its own, and every base mock trimmed to its pick. */
  variant<Variant extends VariantName<A>>(name: Variant): VariantMockConfig<VariantValue<A, Variant>, Name>;

  /**
   * Marks these mocks for the zod-annotate CLI, which adds all of them, variants included, to every
   * markdown file that the annotation itself is written to, above its structure. Does nothing at
   * runtime.
   */
  __generate_md__(options?: {
    /** The file to write when the annotation has no markdown to add the mocks to, and only then. */
    path?: string;
    /** The seed of every mock; always the same one by default, so the file only changes when a mock does. */
    seed?: number;
  }): void;
}

/** The mocks that the base or one variant was given, by name. */
type MocksByName = Map<string, MockFunction<unknown>>;

type CreateMock = (name?: string, seed?: number) => Record<string, unknown>;

/** The base or one variant: what its mocks must fit, and the mocks it was given. */
interface Level {
  readonly label: string;
  readonly schema: ZodObject;
  readonly mocks: MocksByName;
}

/** What "today" is for a mock with a seed, so the same seed gives the same dates on any day. */
const SEEDED_TODAY = new Date("2026-01-01T00:00:00.000Z");

/** The seed of a mock in a generated file, unless the call gives one. */
const FILE_SEED = 1;

/** What zod-schema-faker draws from, apart from the default Faker, whose idea of today is left alone. */
const schemaFaker = /* @__PURE__ */ new Faker({ locale: [en, baseLocale] });

/**
 * Mock data for an annotation, generated by Faker from the schema and the names of its fields.
 * Import it only from files your app never imports, such as tests, stories and fixtures.
 *
 * @example
 * const userMocks = config(annotation).defineMock({
 *   id: 'unnamed',
 *   mock: () => ({ name: '' }),
 * });
 *
 * userMocks.mock(); // random
 * userMocks.mock('unnamed', 42); // the same on every call
 */
export function config<A extends AnyAnnotation>(annotation: A): MockConfig<A, never>;
export function config(annotation: AnyAnnotation): unknown {
  const internals = annotation[INTERNALS];
  const { namespace } = internals;
  const baseMocks: MocksByName = new Map();
  const variantMocks = new Map<string, MocksByName>();
  const mocks = createMocks(internals, baseMocks, mocksOfVariant);

  function mocksOfVariant(name: string): MocksByName {
    const own: MocksByName = variantMocks.get(name) ?? new Map();

    variantMocks.set(name, own);

    return own;
  }

  /** What the base and each variant share, on top of the methods in `more`. */
  function createMethods<More extends object>(label: string, own: MocksByName, mock: CreateMock, more: More) {
    const methods = {
      ...more,
      mock,

      defineMock({ id, mock: change }: { readonly id: string; readonly mock: MockFunction<unknown> }): unknown {
        if (own.has(id)) fail(`"${label}" already has a mock called "${id}"`);

        own.set(id, (defaultMock) => Object.assign({}, defaultMock, change(defaultMock)));

        return methods;
      },

      __generate_json__(options: { readonly id?: string; readonly seed?: number }): void {
        const examples = () => {
          const { id: name = "default", seed = FILE_SEED } = options;

          faker.setDefaultRefDate(SEEDED_TODAY);

          return [{ name, value: mock(name, seed) }];
        };

        handToCli({ format: "json", annotation: internals, options, method: methods.__generate_json__, examples });
      },
    };

    return methods;
  }

  /** Every mock: the default and the others of the base, then those defined on each variant. */
  function createExamples(seed: number): Example[] {
    faker.setDefaultRefDate(SEEDED_TODAY);

    return [
      ...[...new Set(["default", ...baseMocks.keys()])].map((name) => ({ name, value: mocks.mock(name, seed) })),
      ...[...internals.variants.keys()].flatMap((variant) =>
        [...mocksOfVariant(variant).keys()].map((name) => ({ name, variant, value: mocks.variant(variant)(name, seed) })),
      ),
    ];
  }

  const root = createMethods(namespace, baseMocks, mocks.mock, {
    variant(name: string): unknown {
      const mock = mocks.variant(name);

      return createMethods(labelOf(namespace, name), mocksOfVariant(name), mock, {});
    },

    __generate_md__(options: { readonly seed?: number } = {}): void {
      const examples = () => createExamples(options.seed ?? FILE_SEED);

      handToCli({ format: "md", annotation: internals, options, method: root.__generate_md__, examples });
    },
  });

  return root;
}

/**
 * The mocks of an annotation, all given in one call. `config` does the same with a call per mock,
 * and can also write them to generated files.
 *
 * @example
 * const userMocks = defineMocks(annotation, {
 *   mocks: { unnamed: (x) => ({ ...x, name: '' }) },
 * });
 *
 * userMocks.mock(); // random
 * userMocks.mock('unnamed', 42); // the same on every call
 */
export function defineMocks<
  A extends AnyAnnotation,
  BaseName extends string = never,
  OwnMocks extends object = {},
  OwnName extends string = never,
>(
  annotation: A,
  options?: {
    /** Mocks of the base by name. One named 'default' replaces the generated one, and the others build on it. */
    readonly mocks?: { readonly [Name in BaseName]: MockFunction<BaseValue<A>> };
    /** Mocks of each variant, by variant name. One named like a base mock replaces it on that variant only. */
    readonly variants?: VariantMockOptions<A, OwnMocks, OwnName>;
  },
): Mocks<A, BaseName, OwnMocks, OwnName>;
export function defineMocks(
  annotation: AnyAnnotation,
  { mocks = {}, variants: variantMocks = {} }: { readonly mocks?: object; readonly variants?: object } = {},
): Mocks<AnyAnnotation, string, {}, string> {
  const { mock, variant } = createMocks(annotation[INTERNALS], functionsIn(mocks), (name) =>
    functionsIn(Object.hasOwn(variantMocks, name) ? Reflect.get(variantMocks, name) : undefined),
  );

  for (const name of Object.keys(variantMocks)) variant(name);

  return { mock, variant: (name) => ({ mock: variant(name) }) };
}

function functionsIn(mocks: unknown): MocksByName {
  const functions: MocksByName = new Map();

  for (const [name, mock] of Object.entries(isRecord(mocks) ? mocks : {})) {
    if (typeof mock === "function") functions.set(name, (defaultMock) => mock(defaultMock));
  }

  return functions;
}

/** Builds the mocks of an annotation and of its variants, from what each of them was given. */
function createMocks(
  internals: Internals,
  baseMocks: MocksByName,
  mocksOfVariant: (name: string) => MocksByName,
): { readonly mock: CreateMock; readonly variant: (name: string) => CreateMock } {
  const { namespace, base } = internals;
  const baseLevel: Level = { label: namespace, schema: rootOf(base, namespace), mocks: baseMocks };

  function baseMock(name: string, today: Date) {
    const generated = generate(baseLevel.schema, { key: namespace, parentKey: "", ancestors: [], today });

    return build(baseLevel, name, generated);
  }

  return {
    mock: (name = "default", seed) => baseMock(name, seedFaker(seed)),

    variant(variantName) {
      const view = internals.variants.get(variantName) ?? fail(`"${variantName}" is not a variant of "${namespace}"`);
      const level: Level = {
        label: labelOf(namespace, variantName),
        schema: rootOf(view, namespace),
        mocks: mocksOfVariant(variantName),
      };

      return (name = "default", seed) => {
        const today = seedFaker(seed);

        // a base mock works on every variant, unless the variant has one with the same name
        return level.mocks.has(name)
          ? build(level, name, trimObject(baseMock("default", today), level.schema))
          : trimObject(baseMock(name, today), level.schema);
      };
    },
  };
}

function labelOf(namespace: string, variant: string): string {
  return `${namespace}, variant ${variant}`;
}

/** One mock of a level. A mock named 'default' replaces `generated`, and the others build on it. */
function build(level: Level, name: string, generated: unknown): Record<string, unknown> {
  const replaceDefault = level.mocks.get("default");
  const defaultMock = check(level, "default", replaceDefault ? replaceDefault(generated) : generated);

  if (name === "default") return defaultMock;

  const named = level.mocks.get(name) ?? fail(`"${name}" is not a mock of "${level.label}"`);

  return check(level, name, named(defaultMock));
}

function check(level: Level, name: string, value: unknown): Record<string, unknown> {
  const { success, error } = level.schema.safeParse(value);

  if (success && isRecord(value)) return value;

  const issues = (error?.issues ?? []).map(({ path, message }) => `${path.join(".")}: ${message}`).join("; ");

  const hint =
    name === "default" ? ". Faker can't follow a refinement or a custom schema: set such fields in a mock named 'default'." : "";

  return fail(`the mock "${name}" of "${level.label}" does not fit the schema (${issues})${hint}`);
}

/** Seeds Faker, so that one call never carries into the next. */
function seedFaker(seed: number | undefined): Date {
  const today = seed === undefined ? new Date() : SEEDED_TODAY;

  schemaFaker.setDefaultRefDate(today);
  setFaker(schemaFaker);
  seedSchemaFaker(faker.seed(seed));

  return today;
}

/** Where a value goes: its name, its parents, and the date the mock counts as today. */
interface Place {
  readonly key: string;
  readonly parentKey: string;
  readonly ancestors: readonly ZodObject[];
  readonly today: Date;
}

/** A value for a schema: one that fits the name of the field if the schema allows it, or any it allows. */
function generate(schema: z.core.$ZodType, place: Place): unknown {
  const { key, parentKey, ancestors, today } = place;

  if (isOptionalOrNullable(schema) || isWrapper(schema)) {
    const inner = schema.unwrap();
    const isRecursive = ancestors.some((ancestor) => ancestor === objectOf(inner));

    return isRecursive ? fakeFrom(schema) : generate(inner, place);
  }

  if (schema instanceof ZodObject) {
    if (ancestors.includes(schema)) return fakeFrom(schema);

    return Object.fromEntries(
      Object.entries(schema.shape).map(([name, child]) => [
        name,
        generate(child, { key: name, parentKey: key, ancestors: [...ancestors, schema], today }),
      ]),
    );
  }

  if (schema instanceof ZodArray) {
    const items = fakeFrom(schema);

    return Array.isArray(items) ? items.map(() => generate(schema.element, { ...place, key: singular(key) })) : items;
  }

  if (schema instanceof ZodUnion) {
    const options = schema.options.filter((option) => !(option instanceof ZodNull || option instanceof ZodUndefined));

    return options.length > 0 ? generate(faker.helpers.arrayElement(options), place) : fakeFrom(schema);
  }

  if (schema instanceof ZodIntersection) {
    const sides = [schema.def.left, schema.def.right].map((side) => generate(side, place));

    // only objects can be merged; of anything else, such as two arrays, one side has to fit both
    return sides.every(isPlainObject) ? Object.assign({}, ...sides) : (sides.find((side) => accepts(schema, side)) ?? sides[0]);
  }

  const named = valuesForName(key, parentKey, today).find((value) => accepts(schema, value));

  if (named !== undefined) return named;

  return schema instanceof ZodAny || schema instanceof ZodUnknown ? faker.lorem.word() : fakeFrom(schema);
}

function isPlainObject(value: unknown): boolean {
  return isRecord(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function isWrapper(schema: unknown): schema is ZodDefault | ZodPrefault | ZodNonOptional | ZodReadonly | ZodCatch {
  return (
    schema instanceof ZodDefault ||
    schema instanceof ZodPrefault ||
    schema instanceof ZodNonOptional ||
    schema instanceof ZodReadonly ||
    schema instanceof ZodCatch
  );
}

/** Whether a schema takes a value as it is; one it would turn into another type, as z.coerce does, is no match. */
function accepts(schema: z.core.$ZodType, value: unknown): boolean {
  const result = safeParse(schema, value);

  return result.success && typeof result.data === typeof value;
}

/** A value from the schema alone; undefined for a schema zod-schema-faker can't fake, such as z.custom(). */
function fakeFrom(schema: z.core.$ZodType): unknown {
  try {
    return fake(schema);
  } catch {
    // a mock named 'default' can still fill it in; if none does, the check of the whole mock names the field
    return undefined;
  }
}

/** Keeps only the fields a variant holds; a parent that is null stays null. */
function trimObject(value: Record<string, unknown>, { shape }: ZodObject): Record<string, unknown> {
  const trimmed: Record<string, unknown> = {};

  for (const [key, schema] of Object.entries(shape)) {
    if (!Object.hasOwn(value, key)) continue;

    const child = value[key];
    const object = objectOf(schema);

    trimmed[key] = object && isRecord(child) ? trimObject(child, object) : child;
  }

  return trimmed;
}

function rootOf({ fields }: View, namespace: string): ZodObject {
  const root = fields.get(namespace);

  return (root && objectOf(root.schema)) ?? fail(`"${namespace}" has no schema`);
}
