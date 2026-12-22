import { faker } from "@faker-js/faker";
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import { z } from "zod";
import { annotate } from "zod-annotate";
import { config, defineMocks } from "zod-annotate/mock";
import { GENERATE_HOOK, type GenerateCall } from "../src/internals";

const Station = z.object({
  id: z.string(),
  label: z.string().min(3).max(64),
  place: z.object({ city: z.string(), country: z.string() }).nullable(),
  tag: z.string().optional(),
});

const createStation = () =>
  annotate({ namespace: "station", meta: z.object({ title: z.string() }), schema: Station }).defineAllVariants([
    { variant: "city-only", pick: ["station.id", "station.place.city"], meta: { title: "City only" } },
    { variant: "id-only", pick: ["station.id"], meta: { title: "ID only" } },
  ]);

describe("config", () => {
  it("gives the same default mock as defineMocks, random without a seed", () => {
    const mocks = config(createStation());

    expect(mocks.mock("default", 42)).toEqual(defineMocks(createStation()).mock("default", 42));
    expect(mocks.mock(undefined, 42)).toEqual(mocks.mock("default", 42));
    expect(mocks.mock()).not.toEqual(mocks.mock());
    expect(Station.safeParse(mocks.mock()).success).toBe(true);
  });

  it("fills what a mock leaves out from the default mock for the same seed, which it gets", () => {
    const mock = vi.fn((_x: z.infer<typeof Station>) => ({ label: "Cape Town" }));
    const mocks = config(createStation()).defineMock({ id: "other", mock });

    expect(mocks.mock("other", 42)).toEqual({ ...mocks.mock("default", 42), label: "Cape Town" });
    expect(mock).toHaveBeenCalledWith(mocks.mock("default", 42));
  });

  it("gives the same data for the same seed when a mock uses Faker itself", () => {
    const mocks = config(createStation()).defineMock({ id: "other", mock: () => ({ label: faker.lorem.sentence(5) }) });

    expect(mocks.mock("other", 42)).toEqual(mocks.mock("other", 42));
    expect(mocks.mock("other", 42).label).not.toBe(mocks.mock("other", 7).label);
  });

  it("takes a whole mock too, replaces a field that holds an object whole, and can leave an optional one empty", () => {
    const mocks = config(createStation())
      .defineMock({ id: "whole", mock: (x) => ({ ...x, place: null }) })
      .defineMock({ id: "town", mock: (x) => ({ place: x.place && { ...x.place, city: "Paarl" } }) })
      .defineMock({ id: "untagged", mock: () => ({ tag: undefined }) })
      // @ts-expect-error: a place needs a country too
      .defineMock({ id: "broken", mock: () => ({ place: { city: "Paarl" } }) });
    const base = mocks.mock("default", 42);

    expect(mocks.mock("whole", 42)).toEqual({ ...base, place: null });
    expect(mocks.mock("town", 42).place).toEqual({ ...base.place, city: "Paarl" });
    expect(mocks.mock("untagged", 42).tag).toBeUndefined();
    expect(() => mocks.mock("broken")).toThrow(/place\.country: [^)]+\)$/);
  });

  it("lets a mock called default replace the generated one, whichever is defined first", () => {
    const mocks = config(createStation())
      .defineMock({ id: "other", mock: () => ({ label: "Other" }) })
      .defineMock({ id: "default", mock: () => ({ id: "fixed" }) });

    expect(mocks.mock().id).toBe("fixed");
    expect(mocks.mock("other")).toMatchObject({ id: "fixed", label: "Other" });
  });

  it("returns the same mocks from every defineMock, typed with the new name", () => {
    const mocks = config(createStation());
    const withOther = mocks.defineMock({ id: "other", mock: () => ({}) });

    expect(withOther).toBe(mocks);
    expectTypeOf(withOther.mock).parameter(0).toEqualTypeOf<"default" | "other" | undefined>();
    expectTypeOf(withOther.mock).returns.toEqualTypeOf<z.infer<typeof Station>>();
    // @ts-expect-error: 'missing' is not one of its mocks
    expect(() => withOther.mock("missing")).toThrow('"missing" is not a mock of "station"');
  });

  it("throws for two mocks with the same id, on the base and on a variant", () => {
    const mocks = config(createStation()).defineMock({ id: "other", mock: () => ({}) });

    mocks.variant("city-only").defineMock({ id: "other", mock: () => ({}) });

    expect(() => mocks.defineMock({ id: "other", mock: () => ({}) })).toThrow('"station" already has a mock called "other"');
    expect(() => mocks.variant("city-only").defineMock({ id: "other", mock: () => ({}) })).toThrow("city-only");
  });

  it("keeps each config call apart, and leaves the annotation as it was", () => {
    const annotation = createStation();

    config(annotation).defineMock({ id: "default", mock: () => ({ id: "fixed" }) });

    expect(config(annotation).mock().id).not.toBe("fixed");
    expect("defineMock" in annotation).toBe(false);
  });
});

describe("config variants", () => {
  it("trims every base mock to the pick, also one defined after the variant was read", () => {
    const mocks = config(createStation());
    const cityOnly = mocks.variant("city-only");
    const base = mocks.mock("default", 42);

    expect(cityOnly.mock("default", 42)).toEqual({ id: base.id, place: { city: base.place?.city }, variant: "city-only" });

    const withEmpty = mocks.defineMock({ id: "empty", mock: () => ({ place: null }) });

    expect(withEmpty.variant("city-only").mock("empty", 42)).toEqual({ id: base.id, place: null, variant: "city-only" });
  });

  it("builds its own mocks from its own default mock, and replaces a base mock on that variant only", () => {
    const mocks = config(createStation()).defineMock({ id: "other", mock: () => ({ id: "base" }) });
    const cityOnly = mocks.variant("city-only").defineMock({ id: "paarl", mock: () => ({ place: { city: "Paarl" } }) });

    expect(cityOnly.mock("paarl", 42)).toEqual({ id: mocks.mock("default", 42).id, place: { city: "Paarl" }, variant: "city-only" });
    expectTypeOf(cityOnly.mock).parameter(0).toEqualTypeOf<"default" | "other" | "paarl" | undefined>();

    cityOnly.defineMock({ id: "other", mock: () => ({ id: "variant" }) });

    expect(cityOnly.mock("other").id).toBe("variant");
    expect(mocks.variant("id-only").mock("other")).toEqual({ id: "base", variant: "id-only" });
    expect(mocks.mock("other").id).toBe("base");
  });

  it("only takes the variants of the annotation, and checks a mock against the schema of its variant", () => {
    const mocks = config(createStation());
    // @ts-expect-error: city is a string
    const broken = mocks.variant("city-only").defineMock({ id: "broken", mock: () => ({ place: { city: 42 } }) });

    expect(() => broken.mock("broken")).toThrow("place.city");
    // @ts-expect-error: 'missing' is not one of its variants
    expect(() => mocks.variant("missing")).toThrow('"missing" is not a variant of "station"');
  });
});

describe("config __generate_md__ and __generate_json__", () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, GENERATE_HOOK);
    faker.setDefaultRefDate();
  });

  it("does nothing at runtime, and checks its options as types", () => {
    const mocks = config(createStation()).defineMock({ id: "other", mock: () => ({}) });

    expect(mocks.__generate_md__()).toBeUndefined();
    expect(mocks.__generate_md__({ path: "./station.md", seed: 2 })).toBeUndefined();
    expect(mocks.__generate_json__({ path: "./station.json", id: "other" })).toBeUndefined();
    expect(mocks.variant("city-only").__generate_json__({ path: "./station.json" })).toBeUndefined();

    // @ts-expect-error: path is required for json
    mocks.__generate_json__({});
    // @ts-expect-error: 'missing' is not one of its mocks
    mocks.__generate_json__({ path: "./station.json", id: "missing" });
  });

  it("hands the CLI every mock for md, as defined by the time it asks, and one for json", () => {
    const calls: GenerateCall[] = [];
    Reflect.set(globalThis, GENERATE_HOOK, (call: GenerateCall) => calls.push(call));

    const mocks = config(createStation());
    const idOnly = mocks.variant("id-only").defineMock({ id: "fixed", mock: () => ({ id: "1" }) });

    mocks.__generate_md__();
    idOnly.__generate_json__({ path: "./station.json", id: "fixed" });
    mocks.variant("city-only").defineMock({ id: "paarl", mock: () => ({ place: { city: "Paarl" } }) });
    const withOther = mocks.defineMock({ id: "other", mock: () => ({ label: "Other" }) });

    const [md, json] = calls.map((call) => call.examples?.());

    // the variants in the order of the annotation, not of their mocks
    expect(md?.map(({ name, variant }) => [name, variant])).toEqual([
      ["default", undefined],
      ["other", undefined],
      ["paarl", "city-only"],
      ["fixed", "id-only"],
    ]);
    expect(md?.[1]?.value).toEqual(withOther.mock("other", 1));
    expect(json).toEqual([{ name: "fixed", value: { id: "1", variant: "id-only" } }]);
  });

  it("gives the same mocks on any day, also when one of them uses dates from Faker itself", () => {
    const calls: GenerateCall[] = [];
    Reflect.set(globalThis, GENERATE_HOOK, (call: GenerateCall) => calls.push(call));
    const annotation = annotate({ namespace: "a", meta: z.object({}), schema: z.object({ on: z.date() }) });

    config(annotation)
      .defineMock({ id: "recent", mock: () => ({ on: faker.date.recent() }) })
      .__generate_md__();

    const value = calls[0]?.examples?.().find(({ name }) => name === "recent")?.value;

    expect(value).toEqual({ on: expect.any(Date) });
    expect(z.object({ on: z.date().max(new Date("2026-01-01")) }).safeParse(value).success).toBe(true);
  });
});
