import { describe, expect, expectTypeOf, it } from "vitest";
import { faker } from "@faker-js/faker";
import { z } from "zod";
import { annotate, type AnnotationId } from "zod-annotate";
import { defineMocks } from "zod-annotate/mock";
import { withVariants } from "./fixtures/user";
import { emailOnlyMocks, userMocks } from "./fixtures/user.mock";

const Title = z.object({ title: z.string() });
const NoMeta = z.object({});

describe("annotate", () => {
  it("makes every meta property required when there is no fallback", () => {
    const annotation = annotate({ namespace: "a", meta: Title, schema: z.object({ b: z.string() }) });

    // @ts-expect-error: title has no fallback
    expect(() => annotation.defineMeta({})).toThrow('"a"');
    expect(() => annotation.getMeta("a")).toThrow("title");
  });

  it("rejects a fallback for a property that meta doesn't have, as a type error and at runtime", () => {
    expect(() =>
      annotate({
        namespace: "a",
        meta: Title,
        schema: z.object({}),
        // @ts-expect-error: meta has no 'titel'
        fallback: { titel: "A" },
      }),
    ).toThrow("titel");
  });

  it("throws for a meta property called id, and for an empty namespace", () => {
    expect(() => annotate({ namespace: "a", meta: z.object({ id: z.string() }), schema: z.object({}) })).toThrow('"id"');
    expect(() => annotate({ namespace: "", meta: Title, schema: z.object({}) })).toThrow("namespace");
  });

  it("throws for a separator that forms where two keys meet, since two fields could then share an id", () => {
    const annotateWith = (schema: z.ZodObject) => annotate({ namespace: "n", separator: "--", meta: NoMeta, schema });

    expect(() => annotateWith(z.object({ "a-": z.object({ b: z.string() }) }))).toThrow("n--a---b");
    expect(annotateWith(z.object({ a: z.object({ "-b": z.string() }) })).getMeta().map((meta) => meta.id)).toEqual(["n--a---b"]);
  });

  it("throws for an object that holds itself, whose ids would never end", () => {
    const Node: z.ZodObject = z.object({
      get next() {
        return Node.nullable();
      },
    });

    expect(() => annotate({ namespace: "node", meta: Title, schema: Node })).toThrow("z.lazy()");
    expect(() => annotate({ namespace: "nodes", meta: NoMeta, schema: z.object({ all: z.array(Node) }) })).not.toThrow();
  });

  it("sees a parent through any mix of optional and nullable, and nothing else", () => {
    const inner = z.object({ x: z.string() });
    const annotation = annotate({
      namespace: "a",
      meta: NoMeta,
      schema: z.object({
        nullish: inner.nullish(),
        exact: inner.exactOptional(),
        fallback: inner.default({ x: "" }),
        union: z.union([inner, z.string()]),
      }),
    });

    expectTypeOf<AnnotationId<typeof annotation>>().toEqualTypeOf<
      "a" | "a.nullish" | "a.nullish.x" | "a.exact" | "a.exact.x" | "a.fallback" | "a.union"
    >();
    expect(annotation.getMeta({ parents: true }).map((meta) => meta.id)).toEqual([
      "a", "a.nullish", "a.nullish.x", "a.exact", "a.exact.x", "a.fallback", "a.union",
    ]);
  });

  it("works inside a generic function, without knowing the schema", () => {
    const describeAll = <Schema extends z.ZodObject>(schema: Schema) => annotate({ namespace: "any", meta: NoMeta, schema }).getSchema();
    const schema = z.object({ a: z.string() });

    expect(describeAll(schema).shape.a).toBe(schema.shape.a);
  });
});

describe("defineMeta", () => {
  it("replaces everything on a second call", () => {
    const annotation = annotate({ namespace: "a", meta: z.object({ title: z.string(), note: z.string() }), fallback: { note: "-" }, schema: z.object({}) });

    annotation.defineMeta({ title: { a: "One" }, note: { a: "First" } });
    annotation.defineMeta({ title: { a: "Two" } });

    expect(annotation.getMeta("a")).toEqual({ id: "a", title: "Two", note: "-" });
  });

  it("keeps the meta it had when a later call is invalid", () => {
    const annotation = annotate({ namespace: "a", meta: Title, schema: z.object({}) });

    annotation.defineMeta({ title: { a: "One" } });
    // @ts-expect-error: a title is a string
    expect(() => annotation.defineMeta({ title: { a: 1 } })).toThrow();

    expect(annotation.getMeta("a").title).toBe("One");
  });

  it("returns the meta as the meta schema parses it", () => {
    const annotation = annotate({ namespace: "a", meta: z.object({ title: z.string().trim(), tags: z.array(z.string()).default([]) }), schema: z.object({}) });

    annotation.defineMeta({ title: { a: " A " }, tags: { a: undefined } });

    expect(annotation.getMeta("a")).toEqual({ id: "a", title: "A", tags: [] });
  });
});

describe("getMeta and getSchema", () => {
  it("throw for a depth that is not a whole number from 0", () => {
    expect(() => withVariants.getMeta({ depth: -1 })).toThrow("depth");
    expect(() => withVariants.getSchema({ depth: 1.5 })).toThrow("depth");
    expect(() => withVariants.getMeta({ depth: Number.NaN })).toThrow("depth");
    expect(() => withVariants.getSchema({ depth: Number.NaN })).toThrow("depth");
  });

  it("type a schema by id, and the schemas below an id as a union", () => {
    expectTypeOf(withVariants.getSchema("user.profile.email")).toEqualTypeOf<z.ZodEmail>();
    expectTypeOf(withVariants.getSchema({ id: "user.profile.address", depth: 1 })).toEqualTypeOf<z.ZodString[]>();
    expectTypeOf(withVariants.getSchema({ id: "user.id", depth: 1 })).toEqualTypeOf<never[]>();
  });
});

describe("getValue and setValue", () => {
  const annotation = annotate({
    namespace: "a",
    meta: NoMeta,
    schema: z.object({ tag: z.string().optional(), deep: z.object({ er: z.object({ n: z.number() }).optional() }).nullable() }),
  });

  it("read and set an optional field that is not there, since its parent is", () => {
    expect(annotation.getValue({ data: { deep: null }, id: "a.tag" })).toBeUndefined();
    expect(annotation.setValue({ data: { deep: null }, id: "a.tag", value: "new" })).toEqual({ tag: "new", deep: null });
  });

  it("take the namespace as the whole value", () => {
    const data = { deep: null };

    expect(annotation.getValue({ data, id: "a" })).toBe(data);
    expect(annotation.setValue({ data, id: "a", value: (current) => ({ ...current, tag: "x" }) })).toEqual({ tag: "x", deep: null });
  });

  it("give an updater null when strict is false and the path does not exist, and create every missing parent", () => {
    const updated = annotation.setValue({
      data: { deep: null },
      id: "a.deep.er.n",
      strict: false,
      value: (current) => {
        expectTypeOf(current).toEqualTypeOf<number | null>();

        return (current ?? 1) + 1;
      },
    });

    expect(updated).toEqual({ deep: { er: { n: 2 } } });
  });
});

describe("variants", () => {
  const base = () =>
    annotate({
      namespace: "a",
      meta: Title,
      schema: z.strictObject({ b: z.string(), c: z.looseObject({ d: z.string(), e: z.number() }).nullable(), f: z.object({ g: z.string() }).optional() }),
    });

  it("type the variant schema as only what it picks, with wrappers and strictness kept", () => {
    const variant = base().defineAllVariants([{ variant: "v", pick: ["a.c.d", "a.f"], meta: { title: "V" } }]).variant("v");
    const schema = variant.getSchema();

    expectTypeOf<z.output<typeof schema>>().toEqualTypeOf<{
      c: { [x: string]: unknown; d: string } | null;
      f?: { g: string } | undefined;
      variant: "v";
    }>();
    expect(schema.safeParse({ c: null, variant: "v", b: "unknown to this variant" }).success).toBe(false);
    expect(schema.parse({ c: { d: "", other: 1 }, variant: "v" })).toEqual({ c: { d: "", other: 1 }, variant: "v" });
  });

  it("keep the schema itself, with its refinements, when a parent is picked whole", () => {
    const annotation = base().defineAllVariants([{ variant: "v", pick: ["a.c"], meta: { title: "V" } }]);

    expect(annotation.variant("v").getSchema("a.c")).toBe(annotation.getSchema("a.c"));
  });

  it("keep the refinements of the root, as well as its name, when a variant picks every field", () => {
    const schema = z.object({ b: z.string() }).refine(({ b }) => b !== "bad");
    const variant = annotate({ namespace: "a", meta: Title, schema })
      .defineAllVariants([{ variant: "all", pick: ["a.b"], meta: { title: "All" } }])
      .variant("all");

    expect(variant.getSchema().parse({ b: "good", variant: "all" })).toEqual({ b: "good", variant: "all" });
    expect(variant.getSchema().safeParse({ b: "bad", variant: "all" }).success).toBe(false);
  });

  it("type an id outside the pick as never, since it throws", () => {
    const variant = withVariants.variant("email-only");

    expectTypeOf(variant.getMeta<"user.profile.name">).returns.toBeNever();
    expectTypeOf(variant.getMeta({ parents: true })[0]!.id).toEqualTypeOf<"user" | "user.id" | "user.profile" | "user.profile.email">();
    expect(() => variant.getSchema("user.segment")).toThrow("user.segment");
  });

  it("read and set values of data that only holds the pick, too", () => {
    // an annotation of its own: the one in the example defines its values, so it takes ids, not objects
    const variant = annotate({
      namespace: "user",
      meta: Title,
      schema: z.object({ id: z.string(), segment: z.string(), profile: z.object({ name: z.string(), email: z.email() }).nullable() }),
    })
      .defineAllVariants([{ variant: "email-only", pick: ["user.id", "user.profile.email"], meta: { title: "Email only" } }])
      .variant("email-only");
    const data = { id: "1", profile: { email: "a@b.co" }, variant: "email-only" } as const;

    expect(variant.getValue({ data, id: "user.profile.email" })).toBe("a@b.co");
    expectTypeOf(variant.setValue({ data, id: "user.id", value: "2" })).toEqualTypeOf<{
      id: string;
      profile: { email: string } | null;
      variant: "email-only";
    }>();
  });

  it("reject overrides of the namespace, whose meta is the variant's own, and override parents they need", () => {
    expect(() =>
      base().defineAllVariants([
        {
          variant: "v",
          pick: ["a.c.d"],
          meta: { title: "V" },
          // @ts-expect-error: 'a' gets the meta of the variant
          overrides: { title: { a: "A" } },
        },
      ]),
    ).toThrow('"a"');

    const annotation = base();
    annotation.defineMeta({ title: { "a": "A", "a.b": "B", "a.c": "C", "a.c.d": "D", "a.c.e": "E", "a.f": "F", "a.f.g": "G" } });
    const variant = annotation
      .defineAllVariants([{ variant: "v", pick: ["a.c.d"], meta: { title: "V" }, overrides: { title: { "a.c": "Other C" } } }])
      .variant("v");

    expect(variant.getMeta("a.c").title).toBe("Other C");
  });

  it("can be defined again after a call that threw", () => {
    const annotation = base();

    // @ts-expect-error: not an id
    expect(() => annotation.defineAllVariants([{ variant: "v", pick: ["a.x"], meta: { title: "V" } }])).toThrow("a.x");
    expect(() => annotation.defineAllVariants([{ variant: "v", pick: ["a.b"], meta: { title: "V" } }])).not.toThrow();
  });
});

describe("config", () => {
  it("gives the mocks of the example", () => {
    expect(userMocks.mock("empty", 42)).toEqual({ ...userMocks.mock("default", 42), profile: null });
    expect(userMocks.mock("cape-town").profile?.address.city).toBe("Cape Town");
    expect(emailOnlyMocks.mock("gmail").profile).toEqual({ email: "info@gmail.com" });
  });
});

describe("defineMocks", () => {
  it("types its mocks by the names it was given, those of a variant included", () => {
    const mocks = defineMocks(withVariants, {
      mocks: { empty: (x) => ({ ...x, profile: null }) },
      variants: { "email-only": { gmail: (x) => ({ ...x, profile: { email: "info@gmail.com" } }) } },
    });

    expect(mocks.mock("empty", 42)).toEqual({ ...mocks.mock("default", 42), profile: null });
    expect(mocks.variant("email-only").mock("gmail").profile).toEqual({ email: "info@gmail.com" });
    expectTypeOf(mocks.mock).parameter(0).toEqualTypeOf<"default" | "empty" | undefined>();
    expectTypeOf(mocks.variant<"email-only">).returns.toHaveProperty("mock").parameter(0).toEqualTypeOf<
      "default" | "empty" | "gmail" | undefined
    >();
  });

  it("needs no meta, only a schema", () => {
    const annotation = annotate({ namespace: "a", meta: Title, schema: z.object({ city: z.string() }) });

    expect(defineMocks(annotation).mock().city).toEqual(expect.any(String));
  });

  const Wide = z.object({
    uuid: z.uuid(),
    createdAt: z.date(),
    updatedAt: z.iso.datetime(),
    birthDate: z.iso.date(),
    expires: z.coerce.date(),
    price: z.number(),
    total: z.string(),
    age: z.string(),
    phone: z.e164(),
    ipv4: z.ipv4(),
    ipv6Address: z.ipv6(),
    emailVerified: z.boolean(),
    theme: z.string().default("dark"),
    status: z.union([z.literal("on"), z.null()]),
    anything: z.unknown(),
    both: z.object({ a: z.string() }).and(z.object({ city: z.string() })),
    emails: z.array(z.email()).min(2).max(3),
    homes: z.array(z.object({ city: z.string() })).length(2),
    token: z.jwt(),
  });
  const wide = defineMocks(annotate({ namespace: "wide", meta: NoMeta, schema: Wide }));

  it("meets the schema of any kind of field, and fills every one of them", () => {
    for (let seed = 0; seed < 100; seed++) {
      const mocked = wide.mock("default", seed);

      expect(Wide.safeParse(mocked).error).toBeUndefined();
      for (const [key, value] of Object.entries(mocked)) expect(value, key).not.toBeUndefined();
      expect(mocked.status).toBe("on");
    }
  });

  it("gives the same dates for the same seed on any day, and leaves Faker's own idea of today alone", () => {
    const today = faker.defaultRefDate().getTime();
    const first = wide.mock("default", 42);

    expect(first.createdAt.getTime()).toBeLessThan(Date.UTC(2026, 0, 1));
    expect(wide.mock("default", 42)).toEqual(first);
    expect(faker.defaultRefDate().getTime() - today).toBeLessThan(10_000);
  });

  it("is random again after a call with a seed", () => {
    wide.mock("default", 42);
    const first = wide.mock();
    wide.mock("default", 42);

    expect(wide.mock()).not.toEqual(first);
  });

  it("takes the namespace as context for the fields at the root", () => {
    const annotation = annotate({ namespace: "company", meta: NoMeta, schema: z.object({ name: z.string() }) });
    const { name } = defineMocks(annotation).mock("default", 1);

    faker.seed(1);
    expect(name).toBe(faker.company.name());
  });

  it("gives name under user the full name of a person, and userName a username", () => {
    const annotation = annotate({ namespace: "user", meta: NoMeta, schema: z.object({ name: z.string() }) });
    const username = annotate({ namespace: "user", meta: NoMeta, schema: z.object({ userName: z.string() }) });

    const { name } = defineMocks(annotation).mock("default", 1);
    const { userName } = defineMocks(username).mock("default", 1);

    faker.seed(1);
    expect(name).toBe(faker.person.fullName());
    faker.seed(1);
    expect(userName).toBe(faker.internet.username());
  });

  it("gives dates to names such as startDate and createdate, not to words that only end in date or time", () => {
    const annotation = annotate({
      namespace: "a",
      meta: NoMeta,
      schema: z.object({ startDate: z.string(), createdate: z.string(), dateTime: z.string(), candidate: z.string(), update: z.string(), runtime: z.string() }),
    });
    const mocked = defineMocks(annotation).mock("default", 1);
    const isDate = (text: string) => !Number.isNaN(Date.parse(text)) && /^\d{4}-/.test(text);

    expect(Object.entries(mocked).filter(([, text]) => isDate(text)).map(([key]) => key)).toEqual(["startDate", "createdate", "dateTime"]);
  });

  it("fills an intersection of something other than objects, such as arrays or dates", () => {
    const schema = z.object({ list: z.array(z.string()).and(z.array(z.string())), day: z.date().and(z.date()) });
    const mocks = defineMocks(annotate({ namespace: "a", meta: NoMeta, schema }));

    for (let seed = 0; seed < 20; seed++) expect(schema.safeParse(mocks.mock("default", seed)).success).toBe(true);
  });

  it("names the field that Faker can't follow, and takes a default mock that fills it", () => {
    const annotation = annotate({ namespace: "a", meta: NoMeta, schema: z.object({ odd: z.string().refine((text) => text.endsWith("odd")) }) });

    expect(() => defineMocks(annotation).mock()).toThrow("odd");
    expect(defineMocks(annotation, { mocks: { default: () => ({ odd: "odd" }) } }).mock()).toEqual({ odd: "odd" });
  });

  it("types mocks by variant, so one of another variant is a type error and throws", () => {
    const annotation = annotate({ namespace: "a", meta: Title, schema: z.object({ b: z.string(), c: z.number() }) }).defineAllVariants([
      { variant: "one", pick: ["a.b"], meta: { title: "One" } },
      { variant: "two", pick: ["a.c"], meta: { title: "Two" } },
    ]);
    const mocks = defineMocks(annotation, {
      variants: { one: { x: (value) => ({ ...value, b: `${value.b}!` }) }, two: { y: (value) => ({ ...value, c: value.c + 1 }) } },
    });

    expect(mocks.variant("two").mock("y", 1)).toEqual({ c: mocks.variant("two").mock("default", 1).c + 1, variant: "two" });
    // @ts-expect-error: 'y' is a mock of the other variant
    expect(() => mocks.variant("one").mock("y")).toThrow('"y"');
    // @ts-expect-error: 'y' is a mock of a variant, not of the base
    expect(() => mocks.mock("y")).toThrow('"y"');
    // @ts-expect-error: toString is no mock, only something every object has
    expect(() => mocks.mock("toString")).toThrow("toString");
  });
});
