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

  it("gives no ids to an enum inside anything but nullable and optional, or to one with no options", () => {
    const Role = z.enum(["x", "y"]);
    const annotation = annotate({
      namespace: "a",
      meta: NoMeta,
      schema: z.object({ list: z.array(Role), or: z.union([Role, z.number()]), fallback: Role.default("x"), literal: z.literal(["x", "y"]), none: z.enum([]) }),
    });

    expectTypeOf<AnnotationId<typeof annotation>>().toEqualTypeOf<"a" | "a.list" | "a.or" | "a.fallback" | "a.literal" | "a.none">();
    expect(idsOf(annotation.getMeta())).toEqual(["a.list", "a.or", "a.fallback", "a.literal", "a.none"]);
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
    expect(() => create().defineAllVariants([{ variant: "v", pick: ["user.role.admin"], meta: { title: "V" } }])).toThrow("pick the whole enum");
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
