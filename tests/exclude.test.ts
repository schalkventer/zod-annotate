import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import { annotate, type AnnotationId } from "zod-annotate";
import { defineMocks } from "zod-annotate/mock";
import { INTERNALS } from "../src/internals";
import { renderMarkdown } from "../src/markdown";

const Title = z.object({ title: z.string() });
const NoMeta = z.object({});

const Station = z.object({
  id: z.string(),
  setup: z.enum(["fixed", "mobile"]),
  military: z.object({ callsign: z.string(), position: z.object({ zone: z.number() }) }).nullable(),
});

const TITLES = {
  "station": "Station",
  "station.id": "ID",
  "station.setup": "Setup",
  "station.setup.fixed": "Fixed",
  "station.setup.mobile": "Mobile",
  "station.military": "Military",
};

const DATA: z.output<typeof Station> = { id: "s1", setup: "fixed", military: { callsign: "Z", position: { zone: 34 } } };

function create() {
  const annotation = annotate({ namespace: "station", meta: Title, schema: Station, exclude: ["station.military"] });

  annotation.defineMeta({ title: TITLES });

  return annotation;
}

const idsOf = (metas: readonly { id: string }[]) => metas.map(({ id }) => id);

describe("exclude", () => {
  it("gives no ids to anything below an excluded object, at any depth, and needs no meta for it", () => {
    const annotation = create();

    expectTypeOf<AnnotationId<typeof annotation>>().toEqualTypeOf<keyof typeof TITLES>();
    expect(idsOf(annotation.getMeta({ parents: true }))).toEqual(Object.keys(TITLES));
  });

  it("still needs meta for the excluded id itself, as a type error and at runtime", () => {
    const { "station.military": _military, ...missing } = TITLES;

    // @ts-expect-error: 'station.military' has no title
    expect(() => create().defineMeta({ title: missing })).toThrow("station.military");
  });

  it("refuses the ids below an excluded one, as a type error and at runtime", () => {
    const annotation = create();

    // @ts-expect-error: it is excluded
    expect(() => annotation.getMeta("station.military.callsign")).toThrow("station.military.callsign");
    // @ts-expect-error: it is excluded
    expect(() => annotation.getValue({ data: DATA, id: "station.military.callsign" })).toThrow("station.military.callsign");
    // @ts-expect-error: it is excluded
    expect(() => annotation.defineMeta({ title: { ...TITLES, "station.military.callsign": "Call sign" } })).toThrow("station.military.callsign");
  });

  it("makes the excluded id a leaf, with its whole schema and value", () => {
    const annotation = create();
    const leaves = annotation.getMeta();
    const military = annotation.getValue({ data: DATA, id: "station.military" });

    expectTypeOf(leaves[0]!.id).toEqualTypeOf<"station.id" | "station.setup.fixed" | "station.setup.mobile" | "station.military">();
    expect(idsOf(leaves)).toEqual(["station.id", "station.setup.fixed", "station.setup.mobile", "station.military"]);
    expect(annotation.getMeta({ id: "station.military", depth: 1, parents: true })).toEqual([]);
    expectTypeOf(annotation.getSchema("station.military")).toEqualTypeOf<typeof Station.shape.military>();
    expect(annotation.getSchema("station.military")).toBe(Station.shape.military);
    expectTypeOf(military).toEqualTypeOf<z.output<typeof Station>["military"]>();
    expect(military).toEqual(DATA.military);
    expect(annotation.setValue({ data: DATA, id: "station.military", value: null })).toEqual({ ...DATA, military: null });
  });

  it("leaves the schema and the mocks as they were", () => {
    const annotation = create();

    expect(annotation.getSchema().shape).toEqual({ ...Station.shape, variant: expect.anything() });
    expect(Station.safeParse(defineMocks(annotation).mock("default", 1)).success).toBe(true);
  });

  it("takes several ids, a nested one, and an enum, whose options then have no ids", () => {
    const annotation = annotate({ namespace: "station", meta: NoMeta, schema: Station, exclude: ["station.setup", "station.military.position"] });

    type Ids = "station" | "station.id" | "station.setup" | "station.military" | "station.military.callsign" | "station.military.position";
    expectTypeOf<AnnotationId<typeof annotation>>().toEqualTypeOf<Ids>();
    expect(idsOf(annotation.getMeta())).toEqual(["station.id", "station.setup", "station.military.callsign", "station.military.position"]);
  });

  it("takes an id below another excluded one, which changes nothing", () => {
    const annotation = annotate({ namespace: "station", meta: NoMeta, schema: Station, exclude: ["station.military", "station.military.position"] });

    expectTypeOf<AnnotationId<typeof annotation>>().toEqualTypeOf<keyof typeof TITLES>();
    expect(idsOf(annotation.getMeta({ parents: true }))).toEqual(Object.keys(TITLES));
  });

  it("changes nothing when it is empty, and follows another separator", () => {
    const empty = annotate({ namespace: "station", meta: NoMeta, schema: Station, exclude: [] });
    const slashed = annotate({ namespace: "station", meta: NoMeta, schema: Station, separator: "/", exclude: ["station/setup", "station/military"] });

    expectTypeOf<AnnotationId<typeof empty>>().toEqualTypeOf<
      keyof typeof TITLES | "station.military.callsign" | "station.military.position" | "station.military.position.zone"
    >();
    expect(empty.getMeta({ parents: true })).toHaveLength(9);
    expectTypeOf<AnnotationId<typeof slashed>>().toEqualTypeOf<"station" | "station/id" | "station/setup" | "station/military">();
    expect(idsOf(slashed.getMeta())).toEqual(["station/id", "station/setup", "station/military"]);
  });

  it("throws for an unknown id and for one with nothing below it, as type errors and at runtime", () => {
    // @ts-expect-error: not an id
    expect(() => annotate({ namespace: "station", meta: NoMeta, schema: Station, exclude: ["station.milltary"] })).toThrow("not an id");
    // @ts-expect-error: a string has no ids below it
    expect(() => annotate({ namespace: "station", meta: NoMeta, schema: Station, exclude: ["station.id"] })).toThrow("no ids below it");
    // @ts-expect-error: neither does an enum with enums: false
    expect(() => annotate({ namespace: "station", meta: NoMeta, schema: Station, enums: false, exclude: ["station.setup"] })).toThrow("no ids below it");
  });

  it("allows an option that holds the separator in an excluded enum", () => {
    const annotation = annotate({ namespace: "a", meta: NoMeta, schema: z.object({ version: z.enum(["v1.2"]) }), exclude: ["a.version"] });

    expectTypeOf<AnnotationId<typeof annotation>>().toEqualTypeOf<"a" | "a.version">();
    expect(idsOf(annotation.getMeta())).toEqual(["a.version"]);
  });

  it("goes for variants too, which pick an excluded id whole", () => {
    const annotation = create().defineAllVariants([
      { variant: "military", pick: ["station.military"], meta: { title: "Military only" }, overrides: { title: { "station.military": "Army" } } },
      { variant: "id", pick: ["station.id"], meta: { title: "ID only" } },
    ]);
    const variant = annotation.variant("military");
    const metas = variant.getMeta({ parents: true });

    expectTypeOf(metas[0]!.id).toEqualTypeOf<"station" | "station.military">();
    expect(metas).toEqual([{ id: "station", title: "Military only" }, { id: "station.military", title: "Army" }]);
    expect(variant.getSchema("station.military")).toBe(Station.shape.military);
    expect(idsOf(annotation.variant("id").getMeta({ parents: true }))).toEqual(["station", "station.id"]);
    // @ts-expect-error: it is excluded
    expect(() => create().defineAllVariants([{ variant: "v", pick: ["station.military.callsign"], meta: { title: "V" } }])).toThrow("station.military.callsign");
  });

  it("writes an excluded id in markdown with its own text only, and nothing of what is below it", () => {
    const annotation = annotate({
      namespace: "a",
      meta: Title,
      schema: z.object({ b: z.object({ secret: z.string() }).nullable(), c: z.enum(["hidden"]), d: z.enum(["shown"]) }),
      exclude: ["a.b", "a.c"],
    });

    annotation.defineMeta({ title: { "a": "A", "a.b": "B", "a.c": "C", "a.d": "D", "a.d.shown": "Shown" } });

    const withVariant = annotation.defineAllVariants([
      { variant: "v", pick: ["a.b"], meta: { title: "V" }, overrides: { title: { "a.b": "Other B" } } },
    ]);

    expect(renderMarkdown(withVariant[INTERNALS], { mapping: ({ title }) => ({ title, description: [`About ${String(title)}`] }) })).toBe(
      "# A\n\n## Structure\n\n`a`\n\nAbout A\n\n### B\n\n`a.b`\n\nAbout B\n\n### C\n\n`a.c`\n\nAbout C\n\n" +
        "### D\n\n`a.d`\n\nAbout D\n\n```ts\nz.enum([\n  'shown',\n])\n```\n\n#### Shown\n\n`a.d.shown`\n\nAbout Shown\n\n" +
        "## Variants\n\n### V\n\nAbout V\n\nOverrides:\n\n#### Other B\n\n`a.b`\n\nAbout Other B\n",
    );
  });
});
