import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import { annotate, type AnnotationId, type AnnotationVariant } from "zod-annotate";
import { defineMocks } from "zod-annotate/mock";
import { INTERNALS } from "../src/internals";
import { renderMarkdown } from "../src/markdown";

const Title = z.object({ title: z.string() });
const NoMeta = z.object({});

const User = z.object({
  name: z.string(),
  role: z.enum(["admin", "member"]),
  plan: z.object({ level: z.enum(["free", "paid"]).nullable() }).optional(),
});

const TITLES = {
  "user": "User",
  "user.name": "Name",
  "user.role": "Role",
  "user.role.admin": "Administrator",
  "user.role.member": "Member",
  "user.plan": "Plan",
  "user.plan.level": "Level",
  "user.plan.level.free": "Free",
  "user.plan.level.paid": "Paid",
};

function create() {
  const annotation = annotate({ namespace: "user", meta: Title, schema: User });

  annotation.defineMeta({ title: TITLES });

  return annotation;
}

const idsOf = (metas: readonly { id: string }[]) => metas.map(({ id }) => id);

describe("enums", () => {
  it("gives every option of an enum an id, by default and with enums: true", () => {
    const explicit = annotate({ namespace: "user", meta: Title, schema: User, enums: true });

    expectTypeOf<AnnotationId<ReturnType<typeof create>>>().toEqualTypeOf<keyof typeof TITLES>();
    expectTypeOf<AnnotationId<typeof explicit>>().toEqualTypeOf<keyof typeof TITLES>();
    expect(idsOf(create().getMeta({ parents: true }))).toEqual(Object.keys(TITLES));
    expect(create().getMeta("user.role.admin")).toEqual({ id: "user.role.admin", title: "Administrator" });
  });

  it("needs meta for every option, as a type error and at runtime", () => {
    const { "user.role.member": _member, ...missing } = TITLES;

    // @ts-expect-error: 'user.role.member' has no title
    expect(() => create().defineMeta({ title: missing })).toThrow("user.role.member");
    // @ts-expect-error: 'guest' is not an option
    expect(() => create().getMeta("user.role.guest")).toThrow("user.role.guest");
  });

  it("leaves an enum a leaf with enums: false, and when it is only known as a boolean", () => {
    const annotation = annotate({ namespace: "user", meta: Title, schema: User, enums: false });
    const enums: boolean = false;
    const unknown = annotate({ namespace: "user", meta: Title, schema: User, enums });

    type Fields = "user" | "user.name" | "user.role" | "user.plan" | "user.plan.level";
    expectTypeOf<AnnotationId<typeof annotation>>().toEqualTypeOf<Fields>();
    expectTypeOf<AnnotationId<typeof unknown>>().toEqualTypeOf<Fields>();
    annotation.defineMeta({ title: { "user": "User", "user.name": "Name", "user.role": "Role", "user.plan": "Plan", "user.plan.level": "Level" } });
    expect(idsOf(annotation.getMeta())).toEqual(["user.name", "user.role", "user.plan.level"]);
  });

  it("makes an enum a parent and its options leaves", () => {
    const annotation = create();
    const leaves = annotation.getMeta();

    expectTypeOf(leaves[0]!.id).toEqualTypeOf<
      "user.name" | "user.role.admin" | "user.role.member" | "user.plan.level.free" | "user.plan.level.paid"
    >();
    expect(idsOf(leaves)).toEqual(["user.name", "user.role.admin", "user.role.member", "user.plan.level.free", "user.plan.level.paid"]);

    const options = annotation.getMeta({ id: "user.plan.level", depth: 1 });

    expectTypeOf(options[0]!.id).toEqualTypeOf<"user.plan.level.free" | "user.plan.level.paid">();
    expect(idsOf(options)).toEqual(["user.plan.level.free", "user.plan.level.paid"]);
    expect(idsOf(annotation.getMeta({ depth: 1, parents: true }))).toEqual(["user.name", "user.role", "user.plan"]);
  });

  it("gives an option a z.literal() as its schema, and leaves the schema of the enum as written", () => {
    const annotation = create();
    const admin = annotation.getSchema("user.role.admin");

    expectTypeOf(admin).toEqualTypeOf<z.ZodLiteral<"admin">>();
    expect(admin.safeParse("admin").success).toBe(true);
    expect(admin.safeParse("member").success).toBe(false);
    expect(annotation.getSchema("user.role")).toBe(User.shape.role);
  });

  it("ends the id in the value of an option, not in its name", () => {
    enum Level {
      Low,
      High = 5,
    }
    const annotation = annotate({ namespace: "a", meta: Title, schema: z.object({ level: z.enum(Level), size: z.enum({ Small: "s" }) }) });

    expectTypeOf<AnnotationId<typeof annotation>>().toEqualTypeOf<"a" | "a.level" | "a.level.0" | "a.level.5" | "a.size" | "a.size.s">();
    annotation.defineMeta({ title: { "a": "A", "a.level": "Level", "a.level.0": "Low", "a.level.5": "High", "a.size": "Size", "a.size.s": "Small" } });
    expect(annotation.getSchema("a.level.5").safeParse(5).success).toBe(true);
  });

  it("gives no ids to an enum inside anything else, or to one with no options", () => {
    const Role = z.enum(["x", "y"]);
    const annotation = annotate({
      namespace: "a",
      meta: NoMeta,
      schema: z.object({
        or: z.union([z.string(), z.number()]),
        fallback: Role.default("x"),
        pair: z.tuple([Role, Role]),
        map: z.map(Role, Role),
        literal: z.literal(["x", "y"]),
        none: z.enum([]),
        nones: z.array(z.enum([])),
        objects: z.array(z.object({ role: Role })),
        fallbacks: z.array(Role).default([]),
      }),
    });

    type Leaves = "a.or" | "a.fallback" | "a.pair" | "a.map" | "a.literal" | "a.none" | "a.nones" | "a.objects" | "a.fallbacks";
    expectTypeOf<AnnotationId<typeof annotation>>().toEqualTypeOf<"a" | Leaves>();
    expect(idsOf(annotation.getMeta())).toEqual(["a.or", "a.fallback", "a.pair", "a.map", "a.literal", "a.none", "a.nones", "a.objects", "a.fallbacks"]);
  });

  it("leaves an array, a set, a record or a union of any a leaf", () => {
    const anything: any = z.string();
    const annotation = annotate({
      namespace: "a",
      meta: NoMeta,
      schema: z.object({ list: z.array(anything), set: z.set(anything), keys: z.record(anything, z.number()), values: z.record(z.string(), anything), or: z.union([anything, z.number()]) }),
    });

    expectTypeOf<AnnotationId<typeof annotation>>().toEqualTypeOf<"a" | "a.list" | "a.set" | "a.keys" | "a.values" | "a.or">();
    expect(idsOf(annotation.getMeta())).toEqual(["a.list", "a.set", "a.keys", "a.values", "a.or"]);
  });

  it("throws for an option that holds the separator, unless it is another one or enums is false", () => {
    const schema = z.object({ version: z.enum(["v1.2"]) });

    expect(() => annotate({ namespace: "a", meta: NoMeta, schema })).toThrow("enums: false");
    expect(annotate({ namespace: "a", meta: NoMeta, schema, separator: "/" }).getMeta("a/version/v1.2").id).toBe("a/version/v1.2");
    expect(() => annotate({ namespace: "a", meta: NoMeta, schema, enums: false })).not.toThrow();
  });

  it("has no value for an option, as a type error and at runtime, while the enum itself does", () => {
    const annotation = create();
    const data: z.output<typeof User> = { name: "Ana", role: "admin" };

    expect(annotation.getValue({ data, id: "user.role" })).toBe("admin");
    expect(annotation.setValue({ data, id: "user.role", value: "member" })).toEqual({ name: "Ana", role: "member" });
    // @ts-expect-error: an option has no value
    expect(() => annotation.getValue({ data, id: "user.role.admin" })).toThrow("option of an enum");
    // @ts-expect-error: an option has no value, not even when strict is false
    expect(() => annotation.getValue({ data, id: "user.role.admin", strict: false })).toThrow("option of an enum");
    // @ts-expect-error: an option has no value
    expect(() => annotation.setValue({ data, id: "user.role.admin", value: "admin" })).toThrow("option of an enum");
  });

  it("keeps every option of an enum that a variant picks, takes overrides for them, and leaves out the rest", () => {
    const VARIANT = {
      variant: "short",
      pick: ["user.role"],
      meta: { title: "Short" },
      overrides: { title: { "user.role.admin": "Boss" } },
    } as const satisfies AnnotationVariant<ReturnType<typeof create>>;
    const variant = create().defineAllVariants([VARIANT]).variant("short");
    const metas = variant.getMeta({ parents: true });

    expectTypeOf(metas[0]!.id).toEqualTypeOf<"user" | "user.role" | "user.role.admin" | "user.role.member">();
    expect(metas.map(({ title }) => title)).toEqual(["Short", "Role", "Boss", "Member"]);
    expect(variant.getSchema("user.role")).toBe(User.shape.role);
    expect(() => variant.getMeta("user.plan.level.free")).toThrow("user.plan.level.free");
  });

  it("can't pick one option for a variant, as a type error and at runtime", () => {
    // @ts-expect-error: an enum is picked whole
    expect(() => create().defineAllVariants([{ variant: "v", pick: ["user.role.admin"], meta: { title: "V" } }])).toThrow("pick the field that holds the enum");
  });

  it("keeps enums: false on a variant", () => {
    const variant = annotate({ namespace: "a", meta: Title, enums: false, schema: z.object({ b: z.enum(["x"]), c: z.string() }) })
      .defineAllVariants([{ variant: "v", pick: ["a.b"], meta: { title: "V" } }])
      .variant("v");

    expectTypeOf(variant.getSchema({ depth: 1 })).toEqualTypeOf<z.ZodEnum<{ x: "x" }>[]>();
    expect(variant.getSchema({ depth: 1 })).toHaveLength(1);
  });

  it("changes nothing for mocks and for defineValues, also when the ids are an enum", () => {
    const annotation = annotate({ namespace: "a", meta: NoMeta, schema: z.object({ id: z.enum(["x", "y"]), role: z.enum(["on", "off"]) }) });

    expect(annotation.getSchema().safeParse(defineMocks(annotation).mock("default", 1)).success).toBe(true);
    annotation.defineValues({ id: ["x"], role: { x: "off" } });
    expect(annotation.getValue({ data: "x", id: "a.role" })).toBe("off");
  });

  it("writes a heading per option under its enum in markdown, with the code of the enum only", () => {
    const annotation = annotate({ namespace: "a", meta: Title, schema: z.object({ role: z.enum(["x", "y"]).nullable() }) });

    annotation.defineMeta({ title: { "a": "A", "a.role": "Role", "a.role.x": "Ex", "a.role.y": "Why" } });

    expect(renderMarkdown(annotation[INTERNALS], { mapping: ({ title }) => ({ title, description: [`About ${String(title)}`] }) })).toBe(
      "# A\n\n## Structure\n\n`a`\n\nAbout A\n\n### Role\n\n`a.role`\n\nAbout Role\n\n```ts\nz.enum([\n  'x',\n  'y',\n]).nullable()\n```\n\n" +
        "#### Ex\n\n`a.role.x`\n\nAbout Ex\n\n#### Why\n\n`a.role.y`\n\nAbout Why\n",
    );
  });
});

describe("enums inside an array, a set, a record or a union", () => {
  const Team = z.object({
    roles: z.array(z.enum(["admin", "member"])).min(1),
    limits: z.record(z.enum(["cpu", "disk"]), z.number()),
  });

  const TEAM_TITLES = {
    "team": "Team",
    "team.roles": "Roles",
    "team.roles.admin": "Administrator",
    "team.roles.member": "Member",
    "team.limits": "Limits",
    "team.limits.cpu": "Processor",
    "team.limits.disk": "Storage",
  };

  function createTeam() {
    const annotation = annotate({ namespace: "team", meta: Title, schema: Team });

    annotation.defineMeta({ title: TEAM_TITLES });

    return annotation;
  }

  it("gives every option an id below the field, which is a parent", () => {
    const annotation = createTeam();
    const leaves = annotation.getMeta();
    const options = annotation.getMeta({ id: "team.limits", depth: 1 });

    expectTypeOf<AnnotationId<typeof annotation>>().toEqualTypeOf<keyof typeof TEAM_TITLES>();
    expectTypeOf(leaves[0]!.id).toEqualTypeOf<"team.roles.admin" | "team.roles.member" | "team.limits.cpu" | "team.limits.disk">();
    expectTypeOf(options[0]!.id).toEqualTypeOf<"team.limits.cpu" | "team.limits.disk">();
    expect(idsOf(annotation.getMeta({ parents: true }))).toEqual(Object.keys(TEAM_TITLES));
    expect(idsOf(leaves)).toEqual(["team.roles.admin", "team.roles.member", "team.limits.cpu", "team.limits.disk"]);
    expect(options).toEqual([{ id: "team.limits.cpu", title: "Processor" }, { id: "team.limits.disk", title: "Storage" }]);
  });

  it("needs meta for every option, as a type error and at runtime", () => {
    const { "team.roles.member": _member, ...noMember } = TEAM_TITLES;
    const { "team.limits.disk": _disk, ...noDisk } = TEAM_TITLES;

    // @ts-expect-error: 'team.roles.member' has no title
    expect(() => createTeam().defineMeta({ title: noMember })).toThrow("team.roles.member");
    // @ts-expect-error: 'team.limits.disk' has no title
    expect(() => createTeam().defineMeta({ title: noDisk })).toThrow("team.limits.disk");
  });

  it("finds the enum through nullable and optional, inside and outside, and in every kind of record", () => {
    const Role = z.enum(["x"]);
    const annotation = annotate({
      namespace: "a",
      meta: NoMeta,
      schema: z.object({
        outside: z.array(Role).nullable().optional(),
        inside: z.array(Role.nullable()),
        nested: z.array(z.array(Role)),
        record: z.record(Role, z.string()).nullable(),
        partial: z.partialRecord(Role, z.string()),
        loose: z.looseRecord(Role, z.string()),
        both: z.record(Role, z.enum(["value"])),
      }),
    });

    type Field = "a.outside" | "a.inside" | "a.nested" | "a.record" | "a.partial" | "a.loose" | "a.both";
    expectTypeOf<AnnotationId<typeof annotation>>().toEqualTypeOf<"a" | Field | `${Field}.x`>();
    expect(idsOf(annotation.getMeta())).toEqual(["a.outside.x", "a.inside.x", "a.nested.x", "a.record.x", "a.partial.x", "a.loose.x", "a.both.x"]);
  });

  it("finds the enum in a set, in the values of a record, and in every member of a union", () => {
    const Role = z.enum(["x", "y"]);
    const annotation = annotate({
      namespace: "a",
      meta: NoMeta,
      schema: z.object({
        set: z.set(Role).nullable(),
        values: z.record(z.string(), Role),
        or: z.union([Role, z.number(), z.array(z.enum(["y", "z"]))]),
        xor: z.xor([Role, z.number()]).optional(),
      }),
    });

    type Options = "a.set.x" | "a.set.y" | "a.values.x" | "a.values.y" | "a.or.x" | "a.or.y" | "a.or.z" | "a.xor.x" | "a.xor.y";
    expectTypeOf<AnnotationId<typeof annotation>>().toEqualTypeOf<"a" | "a.set" | "a.values" | "a.or" | "a.xor" | Options>();
    expect(idsOf(annotation.getMeta())).toEqual(["a.set.x", "a.set.y", "a.values.x", "a.values.y", "a.or.x", "a.or.y", "a.or.z", "a.xor.x", "a.xor.y"]);
    expectTypeOf(annotation.getSchema("a.values.x")).toEqualTypeOf<z.ZodLiteral<"x">>();
    // @ts-expect-error: only a key of a record has a value, not an option among its values
    expect(() => annotation.getValue({ data: { set: null, values: { k: "x" }, or: 1 }, id: "a.values.x" })).toThrow("option of an enum");
  });

  it("gives an option a z.literal() as its schema, a key of a record the schema of its value, and the field its own", () => {
    const annotation = createTeam();
    const admin = annotation.getSchema("team.roles.admin");

    expectTypeOf(admin).toEqualTypeOf<z.ZodLiteral<"admin">>();
    expect(admin.safeParse("admin").success).toBe(true);
    expect(admin.safeParse("member").success).toBe(false);
    expectTypeOf(annotation.getSchema("team.limits.cpu")).toEqualTypeOf<z.ZodNumber>();
    expect(annotation.getSchema("team.limits.cpu")).toBe(Team.shape.limits.valueType);
    expect(annotation.getSchema("team.roles")).toBe(Team.shape.roles);
    expect(annotation.getSchema("team.limits")).toBe(Team.shape.limits);
  });

  it("has the whole array as its value, and none for an option", () => {
    const annotation = createTeam();
    const data: z.output<typeof Team> = { roles: ["admin"], limits: { cpu: 1, disk: 2 } };
    const roles = annotation.getValue({ data, id: "team.roles" });

    expectTypeOf(roles).toEqualTypeOf<("admin" | "member")[]>();
    expect(roles).toEqual(["admin"]);
    // @ts-expect-error: an option has no value
    expect(() => annotation.getValue({ data, id: "team.roles.admin" })).toThrow("the field that holds the enum");
    // @ts-expect-error: an option has no value
    expect(() => annotation.setValue({ data, id: "team.roles.admin", value: "admin" })).toThrow("the field that holds the enum");
  });

  it("reads and changes the value at a key of a record", () => {
    const annotation = createTeam();
    const data: z.output<typeof Team> = { roles: ["admin"], limits: { cpu: 1, disk: 2 } };
    const cpu = annotation.getValue({ data, id: "team.limits.cpu" });

    expectTypeOf(cpu).toEqualTypeOf<number>();
    expect(cpu).toBe(1);
    expect(annotation.getValue({ data, id: "team.limits" })).toEqual({ cpu: 1, disk: 2 });
    expect(annotation.setValue({ data, id: "team.limits.cpu", value: (current) => current + 2 })).toEqual({ roles: ["admin"], limits: { cpu: 3, disk: 2 } });
    expect(annotation.setValue({ data, id: "team.limits", value: { cpu: 3, disk: 4 } })).toEqual({ roles: ["admin"], limits: { cpu: 3, disk: 4 } });
    expect(data.limits).toEqual({ cpu: 1, disk: 2 });
    // @ts-expect-error: a limit is a number
    annotation.setValue({ data, id: "team.limits.cpu", value: "3" });
  });

  it("reads a key of a record that may be missing, null or a number in the enum", () => {
    enum Level {
      Low,
      High = 5,
    }
    const Limits = z.object({
      partial: z.partialRecord(z.enum(["cpu"]), z.number()),
      none: z.record(z.enum(["cpu"]), z.number()).nullable(),
      levels: z.record(z.enum(Level), z.string()),
    });
    const annotation = annotate({ namespace: "a", meta: NoMeta, schema: Limits });
    const data: z.output<typeof Limits> = { partial: {}, none: null, levels: { 0: "low", 5: "high" } };
    const partial = annotation.getValue({ data, id: "a.partial.cpu" });

    expectTypeOf(partial).toEqualTypeOf<number | undefined>();
    expect(partial).toBeUndefined();
    expect(annotation.getSchema("a.partial.cpu").safeParse(undefined).success).toBe(true);
    expect(annotation.getValue({ data, id: "a.levels.5" })).toBe("high");
    expect(() => annotation.getValue({ data, id: "a.none.cpu" })).toThrow("strict: false");
    expect(annotation.getValue({ data, id: "a.none.cpu", strict: false })).toBeNull();
    expect(annotation.setValue({ data, id: "a.none.cpu", value: 1, strict: false }).none).toEqual({ cpu: 1 });
  });

  it("reads a key of a record from defineValues, on the annotation and on a variant", () => {
    const annotation = annotate({ namespace: "a", meta: Title, schema: z.object({ id: z.string(), limits: z.record(z.enum(["cpu"]), z.number()) }) })
      .defineAllVariants([{ variant: "v", pick: ["a.limits"], meta: { title: "V" } }]);

    annotation.defineValues({ id: ["one"], limits: { one: { cpu: 1 } } });
    expect(annotation.getValue({ data: "one", id: "a.limits.cpu" })).toBe(1);
    expect(annotation.variant("v").getValue({ data: "one", id: "a.limits.cpu" })).toBe(1);
  });

  it("is picked whole by a variant, which can override an option", () => {
    const variant = createTeam()
      .defineAllVariants([{ variant: "short", pick: ["team.limits"], meta: { title: "Short" }, overrides: { title: { "team.limits.cpu": "CPU" } } }])
      .variant("short");
    const metas = variant.getMeta({ parents: true });

    expectTypeOf(metas[0]!.id).toEqualTypeOf<"team" | "team.limits" | "team.limits.cpu" | "team.limits.disk">();
    expect(metas.map(({ title }) => title)).toEqual(["Short", "Limits", "CPU", "Storage"]);
    expect(variant.getSchema("team.limits")).toBe(Team.shape.limits);
    // @ts-expect-error: the field is picked whole
    expect(() => createTeam().defineAllVariants([{ variant: "v", pick: ["team.roles.admin"], meta: { title: "V" } }])).toThrow("pick the field that holds the enum");
    // @ts-expect-error: the field is picked whole, also when the option is a key of a record
    expect(() => createTeam().defineAllVariants([{ variant: "v", pick: ["team.limits.cpu"], meta: { title: "V" } }])).toThrow("pick the field that holds the enum");
  });

  it("is a leaf with enums: false, and throws for an option that holds the separator without it", () => {
    const annotation = annotate({ namespace: "team", meta: NoMeta, schema: Team, enums: false });
    const versions = z.object({ versions: z.array(z.enum(["v1.2"])) });

    expectTypeOf<AnnotationId<typeof annotation>>().toEqualTypeOf<"team" | "team.roles" | "team.limits">();
    expect(idsOf(annotation.getMeta())).toEqual(["team.roles", "team.limits"]);
    expect(() => annotate({ namespace: "a", meta: NoMeta, schema: versions })).toThrow("enums: false");
    expect(() => annotate({ namespace: "a", meta: NoMeta, schema: versions, enums: false })).not.toThrow();
  });

  it("changes nothing for mocks", () => {
    expect(Team.safeParse(defineMocks(createTeam()).mock("default", 1)).success).toBe(true);
  });

  it("writes a heading per option under its field in markdown, with the code of the field only", () => {
    expect(renderMarkdown(createTeam()[INTERNALS], { mapping: ({ title }) => ({ title, description: [] }) })).toBe(
      "# Team\n\n## Structure\n\n`team`\n\n" +
        "### Roles\n\n`team.roles`\n\n```ts\nz.array(z.enum([\n  'admin',\n  'member',\n])).min(1)\n```\n\n" +
        "#### Administrator\n\n`team.roles.admin`\n\n#### Member\n\n`team.roles.member`\n\n" +
        "### Limits\n\n`team.limits`\n\n```ts\nz.record(z.enum([\n  'cpu',\n  'disk',\n]), z.number())\n```\n\n" +
        "#### Processor\n\n`team.limits.cpu`\n\n#### Storage\n\n`team.limits.disk`\n",
    );
  });
});
