import type { z } from "zod";
import type { INTERNALS, Internals } from "./internals";

// ---------------------------------------------------------------------------
// What one annotation is made of
// ---------------------------------------------------------------------------

/** Everything the types of one annotation are worked out from. */
export interface AnnotationTypes {
  schema: z.ZodObject;
  meta: z.ZodObject;
  namespace: string;
  separator: string;
  /** Whether the options of every enum have ids too. */
  enums: boolean;
  /** The ids that have none below them, whatever they hold. */
  exclude: string;
  /** The meta properties that have a fallback. */
  fallback: PropertyKey;
  /** The name of every variant, mapped to the ids it picks. */
  variants: Record<string, string>;
  /** Every field of the schema, worked out once, by `annotate`. */
  field: FieldType;
}

/** Anything `annotate` or `defineAllVariants` returns. */
export interface AnyAnnotation {
  readonly [INTERNALS]: Internals;
}

/** The types an annotation was made with. */
export type TypesOf<A extends AnyAnnotation> = A extends { readonly [INTERNALS]: Internals<infer Types> } ? Types : never;

// ---------------------------------------------------------------------------
// Ids
// ---------------------------------------------------------------------------

type IsAny<T> = 0 extends 1 & T ? true : false;

type Join<Id extends string, Separator extends string, Key> = `${Id}${Separator}${Key & (string | number)}`;

/** One id, its schema, and the ids that lead from it up to the root. */
export interface FieldType {
  id: string;
  schema: unknown;
  parent: boolean;
  /** Whether it is one option of an enum, which a variant only picks along with the others. */
  option: boolean;
  /** Whether it is a place in the data, and so has a value. Of all options, only the keys of a record are. */
  place: boolean;
  /** The id itself, its parent, its grandparent and so on, so `line[n]` is the id n levels up. */
  line: readonly string[];
}

/**
 * A union with one member for a schema and one for everything below it. `Written` is the schema with
 * the `.nullable()` and `.optional()` around it. `any` is a leaf, or its ids would never end. A
 * field that holds an enum is a parent of its options, unless `Enums` is false. An id in `Excluded`
 * is a leaf, whatever it holds.
 */
export type FieldsOf<
  Schema,
  Id extends string,
  Separator extends string,
  Enums extends boolean = true,
  Excluded extends string = never,
  Above extends readonly string[] = [],
  Written = Schema,
> =
  IsAny<Schema> extends true
    ? Leaf<Id, Written, Above>
    : [Id] extends [Excluded]
      ? Leaf<Id, Written, Above>
      : Schema extends z.ZodObject<infer Shape>
        ? Parent<Id, Written, Above> | ChildFields<Shape, Id, Separator, Enums, Excluded, [Id, ...Above]>
        : Schema extends z.ZodOptional<infer Inner> | z.ZodExactOptional<infer Inner> | z.ZodNullable<infer Inner>
          ? FieldsOf<Inner, Id, Separator, Enums, Excluded, Above, Written>
          : [Enums] extends [true]
            ? EnumFields<OptionsOf<Schema>, SchemaAtKeys<Schema>, Id, Separator, Above, Written>
            : Leaf<Id, Written, Above>;

/**
 * The options of the enum a schema holds, as a union: the schema itself, the items of an array or a
 * set, the keys of a record or else its values, or any member of a union. Never for anything else,
 * `any` included.
 */
type OptionsOf<Schema> =
  IsAny<Schema> extends true
    ? never
    : Schema extends z.ZodEnum
      ? z.output<Schema>
      : Schema extends z.ZodArray<infer Item>
        ? OptionsOf<Item>
        : Schema extends z.ZodSet<infer Item>
          ? OptionsOf<Item>
          : Schema extends z.ZodRecord<infer Key, infer Value>
            ? [OptionsOf<Key>] extends [never]
              ? OptionsOf<Value>
              : OptionsOf<Key>
            : Schema extends z.ZodUnion<infer Members>
              ? OptionsOfAny<Members>
              : Schema extends z.ZodXor<infer Members>
                ? OptionsOfAny<Members>
                : Schema extends z.ZodOptional<infer Inner> | z.ZodExactOptional<infer Inner> | z.ZodNullable<infer Inner>
                  ? OptionsOf<Inner>
                  : never;

/** The options of every member of a union, one by one, so that one `any` doesn't hide the others. */
type OptionsOfAny<Members extends readonly unknown[]> = { [Index in keyof Members]: OptionsOf<Members[Index]> }[number];

/** What a record holds at each key, if its keys are the options of an enum; never for anything else. */
type SchemaAtKeys<Schema> =
  Schema extends z.ZodRecord<infer Key, infer Value>
    ? [OptionsOf<Key>] extends [never]
      ? never
      : Key extends z.core.$partial
        ? z.ZodOptional<Value>
        : Value
    : never;

type Parent<Id extends string, Schema, Above extends readonly string[]> = {
  id: Id;
  schema: Schema;
  parent: true;
  option: false;
  place: true;
  line: [Id, ...Above];
};

type Leaf<Id extends string, Schema, Above extends readonly string[]> = {
  id: Id;
  schema: Schema;
  parent: false;
  option: false;
  place: true;
  line: [Id, ...Above];
};

type ChildFields<
  Shape,
  Id extends string,
  Separator extends string,
  Enums extends boolean,
  Excluded extends string,
  Above extends readonly string[],
> = {
  [Key in keyof Shape]: FieldsOf<Shape[Key], Join<Id, Separator, Key>, Separator, Enums, Excluded, Above>;
}[keyof Shape];

/** A field and the options of its enum; one with no options is a leaf. */
type EnumFields<Value, AtKeys, Id extends string, Separator extends string, Above extends readonly string[], Written> =
  [Value] extends [never]
    ? Leaf<Id, Written, Above>
    : Parent<Id, Written, Above> | OptionFields<Value, AtKeys, Id, Separator, [Id, ...Above]>;

/** One field per option: `Value` is a union, which the condition splits up. `AtKeys` is never unless they are keys. */
type OptionFields<Value, AtKeys, Id extends string, Separator extends string, Above extends readonly string[]> =
  Value extends string | number
    ? {
        id: Join<Id, Separator, Value>;
        schema: [AtKeys] extends [never] ? z.ZodLiteral<Value> : AtKeys;
        parent: false;
        option: true;
        place: [AtKeys] extends [never] ? false : true;
        line: [Join<Id, Separator, Value>, ...Above];
      }
    : never;

/** The ids that have others below them. */
export type ParentId<Field extends FieldType> = Extract<Field, { parent: true }>["id"];

/** The ids a variant can pick, which leaves out the options of an enum. */
type PickableId<Field extends FieldType> = Extract<Field, { option: false }>["id"];

/** The ids that are no place in the data: the options of an enum, unless they are the keys of a record. */
type IdWithoutValue<Field extends FieldType> = Extract<Field, { place: false }>["id"];

type SchemaAt<Field extends FieldType, Id> = Extract<Field, { id: Id }>["schema"];

type LeavesUnless<Parents extends boolean, Field extends FieldType> =
  [Parents] extends [false] ? Extract<Field, { parent: false }> : Field;

/** The fields `Depth` levels below `Id`. A depth only known as `number` gives every field below it. */
type FieldsBelow<Field extends FieldType, Id, Depth extends number> = number extends Depth
  ? Field extends { line: readonly [string, ...infer Above] }
    ? [Extract<Above[number], Id>] extends [never]
      ? never
      : Field
    : never
  : Extract<Field, { line: { readonly [Level in Depth]: Id } }>;

// ---------------------------------------------------------------------------
// Meta
// ---------------------------------------------------------------------------

type Simplify<T> = { [Key in keyof T]: T[Key] };

/** What each meta property may be set to. */
export type MetaInput<Meta extends z.ZodObject> = {
  [Property in keyof Meta["shape"]]: z.input<Meta["shape"][Property]>;
};

/** One whole meta, in which the properties with a fallback may be left out. */
type MetaValues<Meta extends z.ZodObject, Fallback extends PropertyKey> = Simplify<
  { readonly [Property in Exclude<keyof Meta["shape"], Fallback>]: MetaInput<Meta>[Property] } & {
    readonly [Property in Extract<keyof Meta["shape"], Fallback>]?: MetaInput<Meta>[Property];
  }
>;

/** What `defineMeta` takes: a value per id for each meta property. */
export type MetaDefinition<Meta extends z.ZodObject, Fallback extends PropertyKey, Id extends string> = Simplify<
  { readonly [Property in Exclude<keyof Meta["shape"], Fallback>]: Readonly<Record<Id, MetaInput<Meta>[Property]>> } & {
    readonly [Property in Extract<keyof Meta["shape"], Fallback>]?: Readonly<
      Partial<Record<Id, MetaInput<Meta>[Property]>>
    >;
  }
>;

/** The meta of one id, or of any id in a union. */
type MetaOf<Meta extends z.ZodObject, Id> = [Id] extends [never] ? never : z.output<Meta> & { id: Id };

// ---------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------

/** What identifies one record: the field called `id` at the root of the schema, when it is a string. */
export type RecordId<Schema extends z.ZodObject> = z.input<Schema> extends { id?: infer Id } ? Extract<Id, string> : never;

/** The fields of a schema that may be left out. */
type OptionalKeys<Input> = { [Key in keyof Input]-?: {} extends Pick<Input, Key> ? Key : never }[keyof Input];

/** What `defineValues` takes: the ids, and for every other field a value per id. */
export type ValuesDefinition<Schema extends z.ZodObject, Ids extends readonly string[]> = Simplify<
  { readonly id: Ids } & {
    readonly [Key in Exclude<keyof z.input<Schema>, "id" | OptionalKeys<z.input<Schema>>>]: Readonly<Record<Ids[number], z.input<Schema>[Key]>>;
  } & {
    readonly [Key in Exclude<OptionalKeys<z.input<Schema>>, "id">]?: Readonly<Partial<Record<Ids[number], z.input<Schema>[Key]>>>;
  }
>;

// ---------------------------------------------------------------------------
// Variants
// ---------------------------------------------------------------------------

/** Whether a variant holds an id: it is picked, is below a picked parent, or is a parent a picked id needs. */
type IsKept<Id extends string, Separator extends string, Pick extends string> =
  Id extends Pick | `${Pick}${Separator}${string}`
    ? true
    : [Extract<Pick, `${Id}${Separator}${string}`>] extends [never]
      ? false
      : true;

type KeptIds<Id extends string, Namespace extends string, Separator extends string, Pick extends string> = Id extends string
  ? Id extends Namespace
    ? Id
    : IsKept<Id, Separator, Pick> extends true
      ? Id
      : never
  : never;

/** A schema cut down to the ids a variant holds. */
type VariantSchema<Schema, Id extends string, Separator extends string, Pick extends string> =
  Schema extends z.ZodObject<infer Shape, infer Config>
    ? z.ZodObject<VariantShape<Shape, Id, Separator, Pick>, Config>
    : Schema extends z.ZodNullable<infer Inner>
      ? z.ZodNullable<AsSchema<VariantSchema<Inner, Id, Separator, Pick>>>
      : Schema extends z.ZodExactOptional<infer Inner>
        ? z.ZodExactOptional<AsSchema<VariantSchema<Inner, Id, Separator, Pick>>>
        : Schema extends z.ZodOptional<infer Inner>
          ? z.ZodOptional<AsSchema<VariantSchema<Inner, Id, Separator, Pick>>>
          : Schema;

type VariantShape<Shape, Id extends string, Separator extends string, Pick extends string> = {
  [Key in keyof Shape as IsKept<Join<Id, Separator, Key>, Separator, Pick> extends true ? Key : never]: AsSchema<
    VariantSchema<Shape[Key], Join<Id, Separator, Key>, Separator, Pick>
  >;
};

type AsSchema<T> = T extends z.core.$ZodType ? T : never;

/** The schema of one variant of an annotation, without its name. */
type PickedSchema<Types extends AnnotationTypes, Name extends keyof Types["variants"]> = AsObject<
  VariantSchema<Types["schema"], Types["namespace"], Types["separator"], Types["variants"][Name]>
>;

/** A schema with `Tag` under `variant` at its root, next to its fields. */
type WithVariantKey<Schema, Tag extends z.core.$ZodType> =
  Schema extends z.ZodObject<infer Shape, infer Config> ? z.ZodObject<Simplify<Shape & { variant: Tag }>, Config> : never;

/** The schema of the annotation itself, as `getSchema()` gives it: `variant` is null, or left out. */
export type SchemaOfBase<Types extends AnnotationTypes> = WithVariantKey<Types["schema"], z.ZodOptional<z.ZodNull>>;

/** The schema of one variant of an annotation: the ids it picks, and its name under `variant`. */
export type SchemaOfVariant<Types extends AnnotationTypes, Name extends keyof Types["variants"]> = WithVariantKey<
  PickedSchema<Types, Name>,
  z.ZodLiteral<Name & string>
>;

/** The schema of every variant, as a union. */
type SchemaOfAnyVariant<Types extends AnnotationTypes> = {
  [Name in keyof Types["variants"]]: SchemaOfVariant<Types, Name>;
}[keyof Types["variants"]];

/** What `getUnion` gives: the schema of every variant, and of the annotation itself unless `Base` is false. */
type UnionOf<Types extends AnnotationTypes, Base extends boolean> = z.ZodDiscriminatedUnion<
  (([Base] extends [false] ? never : SchemaOfBase<Types>) | SchemaOfAnyVariant<Types>)[],
  "variant"
>;

/**
 * What `getRecord` gives: one object with the schema of every variant under its name, and that of
 * the annotation itself under its namespace, unless `Base` is false.
 */
type RecordOf<Types extends AnnotationTypes, Base extends boolean> = z.ZodObject<
  Simplify<
    ([Base] extends [false] ? {} : { [Key in Types["namespace"]]: SchemaOfBase<Types> }) & {
      [Name in keyof Types["variants"] & string]: SchemaOfVariant<Types, Name>;
    }
  >,
  z.core.$strip
>;

/** The fields of the annotation itself, with the schema of the root as `getSchema()` gives it. */
type FieldsOfBase<Types extends AnnotationTypes> = WithRootSchema<Types["field"], Types["namespace"], SchemaOfBase<Types>>;

/** The fields of one variant. Its name is no id, so they come from the schema without it, apart from the root. */
type FieldsOfVariant<Types extends AnnotationTypes, Name extends keyof Types["variants"]> = WithRootSchema<
  FieldsOf<PickedSchema<Types, Name>, Types["namespace"], Types["separator"], Types["enums"], Types["exclude"]>,
  Types["namespace"],
  SchemaOfVariant<Types, Name>
>;

/** The same fields, with `Schema` as the schema of the root. */
type WithRootSchema<Field extends FieldType, Root extends string, Schema> = Field extends { id: Root }
  ? { [Key in keyof Field]: Key extends "schema" ? Schema : Field[Key] }
  : Field;

type AsObject<T> = T extends z.ZodObject ? T : never;

export type IdOf<Types extends AnnotationTypes> = Types["field"]["id"];

/** One variant, as `defineAllVariants` takes it. */
export interface VariantDefinition<
  Meta extends z.ZodObject,
  Fallback extends PropertyKey,
  Id extends string,
  PickId extends string = Id,
> {
  /** The name of the variant, unique within the annotation. */
  readonly variant: string;
  /** The ids it holds: leaves, or parents, which pick every leaf under them. A field that holds an enum is picked whole, never by option. */
  readonly pick: readonly PickId[];
  /** The meta of the variant itself, which its namespace id gets too. */
  readonly meta: MetaValues<Meta, Fallback>;
  /** Meta that reads differently on this variant, by property and then by id. */
  readonly overrides?: { readonly [Property in keyof Meta["shape"]]?: Overrides<MetaInput<Meta>[Property], Id> };
}

type Overrides<Value, Id extends string> = { readonly [Key in Id]?: Value };

/** Rejects overrides for ids that a variant does not hold, and for the namespace, which its own meta covers. */
type OnlyKeptOverrides<Types extends AnnotationTypes, Variant> = Variant extends {
  readonly pick: readonly (infer Pick extends string)[];
}
  ? {
      readonly overrides?: {
        readonly [Property in keyof Types["meta"]["shape"]]?: {
          readonly [Id in
            | Types["namespace"]
            | Exclude<IdOf<Types>, KeptIds<IdOf<Types>, Types["namespace"], Types["separator"], Pick>>]?: never;
        };
      };
    }
  : unknown;

type PicksByName<Variants extends readonly { readonly variant: string; readonly pick: readonly string[] }[]> = {
  [Variant in Variants[number] as Variant["variant"]]: Variant["pick"][number];
};

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/**
 * The union of every id of an annotation, starting with its namespace.
 *
 * @example
 * type Id = AnnotationId<typeof annotation>; // 'user' | 'user.id' | 'user.profile' | ...
 */
export type AnnotationId<A extends AnyAnnotation> = IdOf<TypesOf<A>>;

/**
 * One variant of an annotation, so a variant can be written anywhere and passed to
 * `defineAllVariants`. Write it with `as const satisfies`, which keeps its name a literal.
 *
 * @example
 * const EMAIL_ONLY = {
 *   variant: 'email-only',
 *   pick: ['user.profile.email'],
 *   meta: { title: 'Email only' },
 * } as const satisfies AnnotationVariant<typeof annotation>;
 */
export type AnnotationVariant<A extends AnyAnnotation> = VariantDefinition<
  TypesOf<A>["meta"],
  TypesOf<A>["fallback"],
  AnnotationId<A>,
  PickableId<TypesOf<A>["field"]>
>;

/** The methods that an annotation and each of its variants share. */
export interface AnnotationReader<
  Schema extends z.ZodObject,
  Meta extends z.ZodObject,
  Namespace extends string,
  Separator extends string,
  /** The schema of the whole annotation, whose values a variant can read and change too. */
  Full extends z.ZodObject = Schema,
  Field extends FieldType = FieldsOf<Schema, Namespace, Separator>,
  /** Every id of the annotation. One that a variant does not pick is typed as never, since it throws. */
  AnyId extends string = Field["id"],
> {
  /**
   * The meta of one id, or of the ids `depth` levels below it.
   *
   * With no id and no depth, it gives the meta of every leaf. With a depth but no id, it counts
   * from the root. Arrays hold only leaves, unless `parents` is true.
   *
   * @example
   * annotation.getMeta(); // every leaf
   * annotation.getMeta({ id: 'user.profile', depth: 1 }); // its direct children that are leaves
   */
  getMeta<
    Id extends AnyId | undefined = undefined,
    Depth extends number | undefined = undefined,
    Parents extends boolean = false,
  >(query?: {
    readonly id?: Id;
    readonly depth?: Depth;
    readonly parents?: Parents;
  }): MetaResult<Meta, Field, Namespace, Id, Depth, Parents>;
  /** The meta of one id; shorthand for `getMeta({ id })`. */
  getMeta<Id extends AnyId>(id: Id): MetaOf<Meta, Extract<Id, Field["id"]>>;

  /**
   * The Zod schema of one id, as it was written, or the schemas `depth` levels below it.
   *
   * With no id, it starts at the root, so `getSchema()` gives the full schema, with `variant` added
   * to its root: `z.null().optional()` on the annotation itself, and the name of a variant as a
   * `z.literal()` on that variant. Arrays hold only leaves, unless `parents` is true. The schema of
   * an option of an enum is a `z.literal()`, or for a key of a record, the schema of the value it holds.
   */
  getSchema<
    Id extends AnyId | Namespace = Namespace,
    Depth extends number | undefined = undefined,
    Parents extends boolean = false,
  >(query?: {
    readonly id?: Id;
    readonly depth?: Depth;
    readonly parents?: Parents;
  }): SchemaResult<Field, Id, Depth, Parents>;
  /** The Zod schema of one id; shorthand for `getSchema({ id })`. */
  getSchema<Id extends AnyId>(id: Id): SchemaAt<Field, Id>;

  /** Every record given to `defineValues`, in the order of its ids. Without `defineValues`, it throws. */
  getValue(): z.output<Schema>[];
  /** One whole record given to `defineValues`, by its id; shorthand for `getValue({ data })`. */
  getValue(data: RecordId<Full>): z.output<Schema>;
  /**
   * The value at an id, or the whole value with no id. `data` is a value of the schema or, after
   * `defineValues`, the id of one of its records.
   *
   * When a parent on the way there is null or undefined, it throws, or gives null with
   * `strict: false`. An option of an enum has no value of its own, unless it is a key of a record.
   */
  getValue<Id extends Exclude<AnyId, IdWithoutValue<Field>> | Namespace = Namespace, Strict extends boolean = true>(query: {
    readonly data: z.output<Full> | z.output<Schema> | RecordId<Full>;
    readonly id?: Id;
    readonly strict?: Strict;
  }): (Id extends Namespace ? z.output<Schema> : z.output<SchemaAt<Field, Id>>) | NullUnlessStrict<Strict>;

  /**
   * A copy of `data` with the value at an id replaced; `data` itself is left as it was. `value` is
   * the new value, or a function that gets the current one and returns the new one.
   *
   * When a parent on the way there is null or undefined, it throws, or creates that parent with
   * `strict: false`. The result is not checked against the schema. After `defineValues`, it throws.
   */
  setValue<
    Id extends Exclude<AnyId, IdWithoutValue<Field>>,
    Data extends z.output<Full> | z.output<Schema>,
    Strict extends boolean = true,
  >(change: {
    readonly data: Data;
    readonly id: Id;
    readonly value:
      | z.output<SchemaAt<Field, Id>>
      | ((current: z.output<SchemaAt<Field, Id>> | NullUnlessStrict<Strict>) => z.output<SchemaAt<Field, Id>>);
    readonly strict?: Strict;
  }): Data extends z.output<Full> ? z.output<Full> : z.output<Schema>;
}

type NullUnlessStrict<Strict extends boolean> = [Strict] extends [true] ? never : null;

type MetaResult<
  Meta extends z.ZodObject,
  Field extends FieldType,
  Namespace extends string,
  Id,
  Depth,
  Parents extends boolean,
> = Depth extends 0
  ? MetaOf<Meta, Extract<Field["id"], Id extends string ? Id : Namespace>>
  : Depth extends number
    ? MetaOf<Meta, LeavesUnless<Parents, FieldsBelow<Field, Id extends string ? Id : Namespace, Depth>>["id"]>[]
    : Id extends string
      ? MetaOf<Meta, Extract<Id, Field["id"]>>
      : MetaOf<Meta, LeavesUnless<Parents, Field>["id"]>[];

type SchemaResult<
  Field extends FieldType,
  Id extends string,
  Depth,
  Parents extends boolean,
> = Depth extends 0 | undefined
  ? SchemaAt<Field, Id>
  : Depth extends number
    ? LeavesUnless<Parents, FieldsBelow<Field, Id, Depth>>["schema"][]
    : never;

/** The methods of one variant of an annotation, over the ids it picks. */
type VariantReader<Types extends AnnotationTypes, Name extends keyof Types["variants"]> = AnnotationReader<
  SchemaOfVariant<Types, Name>,
  Types["meta"],
  Types["namespace"],
  Types["separator"],
  Types["schema"],
  FieldsOfVariant<Types, Name>,
  IdOf<Types>
>;

/** What every annotation has, with or without variants. */
interface AnnotationBase<Types extends AnnotationTypes>
  extends AnyAnnotation,
    AnnotationReader<Types["schema"], Types["meta"], Types["namespace"], Types["separator"], Types["schema"], FieldsOfBase<Types>> {
  readonly [INTERNALS]: Internals<Types>;

  /**
   * Sets the meta of every id: for each meta property, a value per id. A property with no fallback
   * needs a value for every id, the namespace included. A second call replaces the first.
   */
  defineMeta(meta: MetaDefinition<Types["meta"], Types["fallback"], IdOf<Types>>): void;

  /**
   * Sets the values ahead of time: a list of ids for the field called `id`, and for every other field
   * a value per id. `getValue` then takes an id as `data`, and `setValue` throws. Every record is
   * checked against the schema straight away. A second call replaces the first.
   */
  defineValues<const Ids extends readonly RecordId<Types["schema"]>[]>(values: ValuesDefinition<Types["schema"], Ids>): void;

  /** Every variant by its name, each with the same methods, for the ids it picks. */
  variant(): { readonly [Name in keyof Types["variants"] & string]: VariantReader<Types, Name> };
  /** One variant, with the same methods, for the ids it picks. */
  variant<Name extends keyof Types["variants"] & string>(name: Name): VariantReader<Types, Name>;

  /** The meta of every variant, in the order they were given, each with its name as id. */
  getVariant(): MetaOf<Types["meta"], keyof Types["variants"] & string>[];
  /** The meta of one variant, with its name as id. */
  getVariant<Name extends keyof Types["variants"] & string>(name: Name): MetaOf<Types["meta"], Name>;

  /**
   * One `z.discriminatedUnion()` of the schema of every variant, in the order they were given, told
   * apart by `variant`, which holds the name of the variant. With `base: true`, the schema of the
   * annotation itself comes first, for a value whose `variant` is null or left out. It throws when
   * that leaves it with no schema at all.
   *
   * @example
   * annotation.getUnion().parse(data); // one of its variants
   * annotation.getUnion({ base: true }).parse(data); // the annotation itself, or one of its variants
   */
  getUnion<Base extends boolean = false>(options?: { readonly base?: Base }): UnionOf<Types, Base>;

  /**
   * One `z.object()` with the name of every variant as a key, in the order they were given, and the
   * schema `getSchema()` gives for that variant as its value, so a value of a variant holds its name
   * under `variant` too. With `base: true`, the schema of the annotation itself comes first, under
   * its namespace, and it throws when a variant has that name. Without any schema, it is an empty
   * object.
   *
   * @example
   * annotation.getRecord().parse({ 'email-only': emailOnlyData });
   * annotation.getRecord({ base: true }).parse({ user: data, 'email-only': emailOnlyData });
   */
  getRecord<Base extends boolean = false>(options?: { readonly base?: Base }): RecordOf<Types, Base>;

  /**
   * Marks this annotation for the zod-annotate CLI, which writes it to a markdown file. Does
   * nothing at runtime.
   */
  __generate_md__(options: {
    /** The file to write. './' and '../' are relative to this file, the rest to the folder the CLI runs in. */
    path: string;
    /** Turns one meta into the title and the description paragraphs that the file shows. */
    mapping: (meta: z.output<Types["meta"]> & { id: IdOf<Types> }) => { title: string; description: string[] };
    /** Written as YAML front matter at the top of the file. */
    frontmatter?: Record<string, unknown>;
    /** Whether to put a table of contents under the title; false by default. */
    toc?: boolean;
  }): void;

  /**
   * Marks this annotation for the zod-annotate CLI, which writes its meta to a JSON file, as one
   * array. Does nothing at runtime.
   */
  __generate_json__(options: {
    /** The file to write. './' and '../' are relative to this file, the rest to the folder the CLI runs in. */
    path: string;
    /** Turns one meta into the object written for it; without it, each meta is written as it is. */
    mapping?: (meta: z.output<Types["meta"]> & { id: IdOf<Types> }) => Record<string, unknown>;
    /** Writes the meta of this variant instead of the base. */
    variant?: keyof Types["variants"] & string;
  }): void;
}

/** An annotation whose variants are set. */
export type AnnotationWithVariants<Types extends AnnotationTypes> = AnnotationBase<Types>;

/** What `annotate` returns. */
export interface Annotation<Types extends AnnotationTypes> extends AnnotationBase<Types> {
  /**
   * Sets every variant at once; a second call throws. It returns this same annotation, typed with
   * the variant names, so use what it returns.
   */
  defineAllVariants<
    const Variants extends readonly VariantDefinition<
      Types["meta"],
      Types["fallback"],
      IdOf<Types>,
      PickableId<Types["field"]>
    >[],
  >(
    variants: Variants & {
      readonly [Index in keyof Variants as Index extends `${number}` ? Index : never]: OnlyKeptOverrides<Types, Variants[Index]>;
    },
  ): AnnotationWithVariants<Simplify<Omit<Types, "variants"> & { variants: PicksByName<Variants> }>>;
}

/** What `annotate` takes. */
export interface AnnotateOptions<
  Schema extends z.ZodObject,
  Meta extends z.ZodObject,
  Namespace extends string,
  Separator extends string,
  Fallback,
  Enums extends boolean = true,
  Excluded extends string = never,
> {
  /**
   * The Zod schema being annotated; the root must be a `z.object()`, without a field called
   * `variant`, since `getSchema()` adds one there.
   */
  readonly schema: Schema;
  /** The shape of the meta every id gets, as a Zod object schema. */
  readonly meta: Meta;
  /** The id of the annotation itself, and the start of every other id. */
  readonly namespace: Namespace;
  /** The string between the parts of an id; `'.'` by default. */
  readonly separator?: Separator;
  /**
   * Whether every option of a `z.enum()` gets an id of its own, below the id of the field, such as
   * `'user.role.admin'`; true by default. The enum can be the field itself, the items of an array or
   * a set, the keys or the values of a record, or a member of a union.
   */
  readonly enums?: Enums;
  /**
   * Ids to give no ids below them, such as `['user.profile']`: each keeps its own id and meta, and
   * whatever it holds, the keys of an object or the options of an enum, needs none. The schema
   * itself stays as it is.
   */
  readonly exclude?: readonly Excluded[];
  /**
   * Used for any meta property that `defineMeta` leaves out for an id. A property with no fallback
   * is required for every id.
   */
  readonly fallback?: Fallback & { readonly [Key in Exclude<keyof Fallback, keyof Meta["shape"]>]: never };
}
