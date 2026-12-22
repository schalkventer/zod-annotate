import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import { annotate } from "zod-annotate";
import { defineMocks } from "zod-annotate/mock";

const Title = z.object({ title: z.string() });
const NoMeta = z.object({});

const User = z.object({
  id: z.string(),
  role: z.enum(["admin", "member"]),
  profile: z.object({ name: z.string(), address: z.object({ city: z.string() }) }).nullable(),
  nickname: z.string().optional(),
});

type User = z.output<typeof User>;

const ANA = { name: "Ana", address: { city: "Paarl" } };

const create = () => annotate({ namespace: "user", meta: Title, schema: User });

/** Two records: u1 has a profile and a nickname, u2 has neither. It takes an annotation with or without variants. */
function defineTwo(annotation: Pick<ReturnType<typeof create>, "defineValues">): void {
  annotation.defineValues({
    id: ["u1", "u2"],
    role: { u1: "admin", u2: "member" },
    profile: { u1: ANA, u2: null },
    nickname: { u1: "ana" },
  });
}

function createWithValues() {
  const annotation = create();

  defineTwo(annotation);

  return annotation;
}

/** A variant that holds the id and the name, so neither the role, the address nor the nickname. */
const createWithVariant = () =>
  create().defineAllVariants([{ variant: "names", pick: ["user.id", "user.profile.name"], meta: { title: "Names" } }]);

describe("defineValues", () => {
  it("returns nothing", () => {
    const result = create().defineValues({ id: [], role: {}, profile: {} });

    expectTypeOf(result).toBeVoid();
    expect(result).toBeUndefined();
  });

  it("rejects a record with no value for a required field, naming the record and the field", () => {
    expect(() =>
      create().defineValues({
        id: ["u1", "u2"],
        // @ts-expect-error: u2 has no role
        role: { u1: "admin" },
        profile: { u1: null, u2: null },
      }),
    ).toThrow(/"u2".* role: /);

    expect(() =>
      create().defineValues({
        id: ["u1", "u2"],
        role: { u1: "admin", u2: "member" },
        // @ts-expect-error: a nullable field has to be given, as null
        profile: { u1: null },
      }),
    ).toThrow(/"u2".* profile: /);
  });

  it("rejects a value that doesn't fit the schema, naming the record and the field", () => {
    expect(() =>
      create().defineValues({
        id: ["u1", "u2"],
        // @ts-expect-error: 'owner' is not a role
        role: { u1: "admin", u2: "owner" },
        profile: { u1: null, u2: null },
      }),
    ).toThrow(/"u2".* role: /);

    expect(() =>
      create().defineValues({
        id: ["u1", "u2"],
        role: { u1: "admin", u2: "member" },
        // @ts-expect-error: a city is a string
        profile: { u1: null, u2: { name: "Ben", address: { city: 1 } } },
      }),
    ).toThrow(/"u2".* profile\.address\.city: /);
  });

  it("rejects a required field that is left out altogether", () => {
    // @ts-expect-error: role is required
    expect(() => create().defineValues({ id: ["u1"], profile: { u1: null } })).toThrow(/"u1".* role: /);
    // @ts-expect-error: profile is nullable, which is not optional
    expect(() => create().defineValues({ id: ["u1"], role: { u1: "admin" } })).toThrow(/"u1".* profile: /);
  });

  it("rejects a value for a record id that isn't listed", () => {
    expect(() =>
      create().defineValues({
        id: ["u1"],
        // @ts-expect-error: u3 is not in the list
        role: { u1: "admin", u3: "member" },
        profile: { u1: null },
      }),
    ).toThrow('"role" for "u3"');
  });

  it("rejects a field the schema doesn't have", () => {
    expect(() =>
      create().defineValues({
        id: ["u1"],
        role: { u1: "admin" },
        profile: { u1: null },
        // @ts-expect-error: the schema has no age
        age: { u1: 34 },
      }),
    ).toThrow('"age"');
  });

  it("rejects a schema with no id field, and one whose id is a number", () => {
    const unnamed = annotate({ namespace: "a", meta: NoMeta, schema: z.object({ name: z.string() }) });
    const numbered = annotate({ namespace: "a", meta: NoMeta, schema: z.object({ id: z.number(), name: z.string() }) });

    // @ts-expect-error: the schema has no id
    expect(() => unnamed.defineValues({ id: ["u1"], name: { u1: "Ana" } })).toThrow('a field called "id"');
    // @ts-expect-error: the id of this schema is a number, and record ids are strings
    expect(() => numbered.defineValues({ id: ["u1"], name: { u1: "Ana" } })).toThrow(/"u1".* id: /);
    // @ts-expect-error: record ids are strings
    expect(() => numbered.defineValues({ id: [1], name: { 1: "Ana" } })).toThrow("strings");
  });

  it("rejects ids that are not given as a list", () => {
    // @ts-expect-error: id is a list
    expect(() => create().defineValues({ id: "u1", role: { u1: "admin" }, profile: { u1: null } })).toThrow("list");
    // @ts-expect-error: id is required
    expect(() => create().defineValues({ role: {}, profile: {} })).toThrow("list");
  });

  it("throws for a record id that is listed twice", () => {
    expect(() => create().defineValues({ id: ["u1", "u1"], role: { u1: "admin" }, profile: { u1: null } })).toThrow('"u1" twice');
  });

  it("accepts an optional field that is given for only some records, or left out", () => {
    const annotation = createWithValues();

    expect(annotation.getValue("u1")).toStrictEqual({ id: "u1", role: "admin", profile: ANA, nickname: "ana" });
    // left out, not set to undefined
    expect(annotation.getValue("u2")).toStrictEqual({ id: "u2", role: "member", profile: null });

    annotation.defineValues({ id: ["u1"], role: { u1: "admin" }, profile: { u1: null } });

    expect(annotation.getValue("u1")).toStrictEqual({ id: "u1", role: "admin", profile: null });
  });

  it("accepts an empty list, after which getValue() returns an empty array", () => {
    const annotation = create();

    annotation.defineValues({ id: [], role: {}, profile: {} });

    expect(annotation.getValue()).toEqual([]);
    expect(() => annotation.getValue("u1")).toThrow('"u1"');
  });

  it("accepts a list typed as string[], not only literals", () => {
    const annotation = create();
    const ids: string[] = ["u1", "u2"];

    annotation.defineValues({
      id: ids,
      role: Object.fromEntries(ids.map((id) => [id, "member" as const])),
      profile: { u1: ANA, u2: null },
    });

    expect(annotation.getValue().map((user) => user.id)).toEqual(ids);
    expect(annotation.getValue({ data: "u1", id: "user.profile.address.city" })).toBe("Paarl");
  });

  it("applies defaults and transforms, and keeps what the schema gives back", () => {
    const annotation = annotate({
      namespace: "a",
      meta: NoMeta,
      schema: z.object({
        id: z.string(),
        name: z.string().trim(),
        tags: z.array(z.string()).default([]),
        size: z.string().transform(Number),
      }),
    });

    annotation.defineValues({ id: ["u1", "u2"], name: { u1: " Ana ", u2: "Ben" }, tags: { u2: ["new"] }, size: { u1: "42", u2: "7" } });

    expect(annotation.getValue()).toEqual([
      { id: "u1", name: "Ana", tags: [], size: 42 },
      { id: "u2", name: "Ben", tags: ["new"], size: 7 },
    ]);
    expectTypeOf(annotation.getValue("u1")).toEqualTypeOf<{ id: string; name: string; tags: string[]; size: number }>();
  });

  it("replaces everything on a second call", () => {
    const annotation = createWithValues();

    annotation.defineValues({ id: ["u3"], role: { u3: "member" }, profile: { u3: null } });

    expect(annotation.getValue()).toEqual([{ id: "u3", role: "member", profile: null }]);
    expect(() => annotation.getValue("u1")).toThrow('"u1"');
  });

  it("keeps the values it had when a later call is invalid", () => {
    const annotation = createWithValues();

    // @ts-expect-error: 'owner' is not a role
    expect(() => annotation.defineValues({ id: ["u3"], role: { u3: "owner" }, profile: { u3: null } })).toThrow('"u3"');

    expect(annotation.getValue().map((user) => user.id)).toEqual(["u1", "u2"]);
  });

  it("leaves mocks as they are: generated, not taken from the values", () => {
    const annotation = createWithValues();
    const mock = defineMocks(annotation).mock("default", 1);

    expect(["u1", "u2"]).not.toContain(mock.id);
    expect(defineMocks(annotation).mock("default", 1)).toEqual(mock);
  });
});

describe("getValue after defineValues", () => {
  const annotation = createWithValues();

  it("returns every record in the order of the list with no arguments, as a new array", () => {
    expect(annotation.getValue()).toEqual([
      { id: "u1", role: "admin", profile: ANA, nickname: "ana" },
      { id: "u2", role: "member", profile: null },
    ]);
    expect(annotation.getValue()).not.toBe(annotation.getValue());
    expectTypeOf(annotation.getValue()).toEqualTypeOf<User[]>();
  });

  it("returns one whole record for its id alone, in an object, or with the namespace as id", () => {
    const whole = { id: "u1", role: "admin", profile: ANA, nickname: "ana" };

    expect(annotation.getValue("u1")).toEqual(whole);
    expect(annotation.getValue({ data: "u1" })).toEqual(whole);
    expect(annotation.getValue({ data: "u1", id: "user" })).toEqual(whole);
    expectTypeOf(annotation.getValue("u1")).toEqualTypeOf<User>();
    expectTypeOf(annotation.getValue({ data: "u1" })).toEqualTypeOf<User>();
    expectTypeOf(annotation.getValue({ data: "u1", id: "user" })).toEqualTypeOf<User>();
  });

  it("returns the value of one field with a field id, also two levels down", () => {
    expect(annotation.getValue({ data: "u2", id: "user.role" })).toBe("member");
    expect(annotation.getValue({ data: "u1", id: "user.profile.name" })).toBe("Ana");
    expect(annotation.getValue({ data: "u1", id: "user.profile.address.city" })).toBe("Paarl");
    expect(annotation.getValue({ data: "u2", id: "user.profile" })).toBeNull();
    expect(annotation.getValue({ data: "u2", id: "user.nickname" })).toBeUndefined();
    expectTypeOf(annotation.getValue({ data: "u1", id: "user.role" })).toEqualTypeOf<"admin" | "member">();
    expectTypeOf(annotation.getValue({ data: "u1", id: "user.profile.address.city" })).toEqualTypeOf<string>();
  });

  it("throws inside a parent that is null, or gives null with strict: false, also two levels above the field", () => {
    expect(() => annotation.getValue({ data: "u2", id: "user.profile.name" })).toThrow("strict: false");
    expect(() => annotation.getValue({ data: "u2", id: "user.profile.address.city" })).toThrow("strict: false");
    expect(annotation.getValue({ data: "u2", id: "user.profile.name", strict: false })).toBeNull();
    expect(annotation.getValue({ data: "u2", id: "user.profile.address.city", strict: false })).toBeNull();
    expectTypeOf(annotation.getValue({ data: "u2", id: "user.profile.address.city", strict: false })).toEqualTypeOf<string | null>();
  });

  it("throws for an unknown record id, also with strict: false", () => {
    expect(() => annotation.getValue("u9")).toThrow('"u9"');
    expect(() => annotation.getValue({ data: "u9", id: "user.role" })).toThrow('"u9"');
    expect(() => annotation.getValue({ data: "u9", id: "user.profile.name", strict: false })).toThrow('"u9"');
  });

  it("throws when data is an object", () => {
    const data: User = { id: "u1", role: "admin", profile: null };

    expect(() => annotation.getValue({ data, id: "user.role" })).toThrow("defineValues");
    expect(() => annotation.getValue({ data })).toThrow("defineValues");
  });

  it("needs data in the object form, as a type error and at runtime", () => {
    // @ts-expect-error: data is required
    expect(() => annotation.getValue({ id: "user.profile.name" })).toThrow("defineValues");
  });

  it("makes an unknown record id a type error when the ids of the schema are an enum", () => {
    const fixed = annotate({ namespace: "fixed", meta: NoMeta, schema: z.object({ id: z.enum(["a", "b"]), size: z.number() }) });

    fixed.defineValues({ id: ["a", "b"], size: { a: 1, b: 2 } });

    expect(fixed.getValue({ data: "b", id: "fixed.size" })).toBe(2);
    // @ts-expect-error: 'c' is not one of the ids
    expect(() => fixed.getValue("c")).toThrow('"c"');
    // @ts-expect-error: 'c' is not one of the ids
    expect(() => fixed.getValue({ data: "c", id: "fixed.size" })).toThrow('"c"');
    // @ts-expect-error: 'c' is not one of the ids
    expect(() => fixed.defineValues({ id: ["a", "c"], size: { a: 1, c: 3 } })).toThrow(/"c".* id: /);
  });
});

describe("getValue without defineValues", () => {
  const annotation = create();

  it("throws with no arguments, and for a record id, and points to defineValues", () => {
    expect(() => annotation.getValue()).toThrow("defineValues");
    expect(() => annotation.getValue("u1")).toThrow("defineValues");
    expect(() => annotation.getValue({ data: "u1", id: "user.role" })).toThrow("defineValues");
  });

  it("returns the object itself when it gets one with no id", () => {
    const data: User = { id: "u1", role: "admin", profile: null };

    expect(annotation.getValue({ data })).toBe(data);
    expect(annotation.getValue({ data, id: "user.role" })).toBe("admin");
    expectTypeOf(annotation.getValue({ data })).toEqualTypeOf<User>();
  });
});

describe("setValue", () => {
  const data: User = { id: "u1", role: "admin", profile: null };

  it("throws after defineValues, on the annotation and on a variant", () => {
    const annotation = createWithVariant();

    expect(annotation.setValue({ data, id: "user.role", value: "member" })).toEqual({ ...data, role: "member" });

    defineTwo(annotation);

    expect(() => annotation.setValue({ data, id: "user.role", value: "member" })).toThrow("defineValues");
    expect(() => annotation.variant("names").setValue({ data, id: "user.id", value: "u2" })).toThrow("defineValues");
  });
});

describe("variants after defineValues", () => {
  it("give only the fields they pick, and keep a parent that is null as null", () => {
    const annotation = createWithVariant();

    defineTwo(annotation);

    const variant = annotation.variant("names");

    expect(variant.getValue()).toStrictEqual([
      { id: "u1", profile: { name: "Ana" }, variant: "names" },
      { id: "u2", profile: null, variant: "names" },
    ]);
    expect(variant.getValue("u1")).toStrictEqual({ id: "u1", profile: { name: "Ana" }, variant: "names" });
    expect(variant.getValue("u2")).toStrictEqual({ id: "u2", profile: null, variant: "names" });
    expect(variant.getValue({ data: "u1", id: "user.profile.name" })).toBe("Ana");
    expect(variant.getValue({ data: "u2", id: "user.profile.name", strict: false })).toBeNull();
    expectTypeOf(variant.getValue()).toEqualTypeOf<{ id: string; profile: { name: string } | null; variant: "names" }[]>();
    expectTypeOf(variant.getValue("u1")).toEqualTypeOf<{ id: string; profile: { name: string } | null; variant: "names" }>();
    // what getValue gives fits the schema of the variant
    expect(variant.getValue().every((record) => variant.getSchema().safeParse(record).success)).toBe(true);
    // the annotation itself still gives every field
    expect(annotation.getValue("u1")).toHaveProperty("role", "admin");
  });

  it("throw for a field outside the pick", () => {
    const annotation = createWithVariant();

    defineTwo(annotation);

    expect(() => annotation.variant("names").getValue({ data: "u1", id: "user.role" })).toThrow("user.role");
    expect(() => annotation.variant("names").getValue({ data: "u1", id: "user.profile.address.city" })).toThrow("user.profile.address.city");
  });

  it("see the values when the variant was read before defineValues was called, and after a second call", () => {
    const annotation = createWithVariant();
    const variant = annotation.variant("names");

    expect(() => variant.getValue()).toThrow("defineValues");

    defineTwo(annotation);

    expect(variant.getValue("u1")).toStrictEqual({ id: "u1", profile: { name: "Ana" }, variant: "names" });

    annotation.defineValues({ id: ["u3"], role: { u3: "member" }, profile: { u3: { name: "Cy", address: { city: "Worcester" } } } });

    expect(variant.getValue()).toStrictEqual([{ id: "u3", profile: { name: "Cy" }, variant: "names" }]);
  });

  it("work the same when defineValues is called before defineAllVariants", () => {
    const annotation = createWithValues();
    const variant = annotation
      .defineAllVariants([{ variant: "names", pick: ["user.id", "user.profile.name"], meta: { title: "Names" } }])
      .variant("names");

    expect(variant.getValue("u1")).toStrictEqual({ id: "u1", profile: { name: "Ana" }, variant: "names" });
  });
});
