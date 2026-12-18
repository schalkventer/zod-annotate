import { describe, it, expect, expectTypeOf, vi, afterEach } from "vitest";
import { z } from "zod";
import { faker } from "@faker-js/faker";
import { annotate, type AnnotationId, type AnnotationVariant } from "zod-annotate";
import { defineMocks } from "zod-annotate/mock";

const User = z.object({
  id: z.string(),
  segment: z.enum([
    'ex5y6', '8r6ph', 'z2aqp', 'mlwg9', 'pcg2p', '88ftz',
    'a5f9v', 'y6d1z', '51c4m', 'zx7q9', 'q4x5n', '9dl4r',
  ]),
  profile: z.object({
    name: z.string(),
    email: z.email(),
    age: z.number().int(),
    address: z.object({
      city: z.string(),
      country: z.string(),
    }),
  }),
});

const Meta = z.object({ title: z.string(), description: z.string().nullable() });
type Meta = z.infer<typeof Meta>;
type Id = AnnotationId<ReturnType<typeof createBare>>;

const user: z.infer<typeof User> = {
  id: 'u_1',
  segment: 'ex5y6',
  profile: {
    name: 'Ana Dlamini',
    email: 'ana@example.com',
    age: 34,
    address: { city: 'Cape Town', country: 'South Africa' },
  },
};

const titles = {
  'user': 'User',
  'user.id': 'ID',
  'user.segment': 'Segment',
  'user.profile': 'Profile',
  'user.profile.name': 'Name',
  'user.profile.email': 'Email',
  'user.profile.age': 'Age',
  'user.profile.address': 'Address',
  'user.profile.address.city': 'City',
  'user.profile.address.country': 'Country',
};

function createBare() {
  return annotate({
    namespace: 'user',
    meta: Meta,
    fallback: { description: null },
    schema: User,
  });
}

function createAnnotation() {
  const annotation = createBare();

  annotation.defineMeta({
    title: titles,
    description: {
      'user': 'A person using the app',
      'user.id': 'The unique identifier for the user',
      'user.profile': 'The profile information of the user',
    },
  });

  return annotation;
}

function createWithVariant() {
  return createAnnotation().defineAllVariants([
    {
      variant: 'email-only',
      pick: ['user.id', 'user.profile.email'],
      meta: {
        title: 'Email only',
        description: 'Just enough to contact the user',
      },
      overrides: {
        description: {
          'user.profile.email': 'This is the only value that is required',
        },
      },
    },
  ]);
}

function expectSameSchemaInstances(actual: z.ZodType[], expected: z.ZodType[]) {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((schema, index) => expect(schema).toBe(expected[index]));
}

describe('annotate', () => {
  it('only takes a z.object() as the root schema, as a type error and at runtime', () => {
    expect(() =>
      annotate({
        namespace: 'user',
        meta: Meta,
        fallback: { description: null },
        // @ts-expect-error: the root schema must be a z.object()
        schema: z.string(),
      }),
    ).toThrow();

    expect(() =>
      annotate({
        namespace: 'users',
        meta: Meta,
        fallback: { description: null },
        // @ts-expect-error: an array of objects is not a z.object() either
        schema: z.array(User),
      }),
    ).toThrow();
  });

  it('takes meta as a Zod object schema for the meta every id gets, as a type error and at runtime', () => {
    expect(() =>
      annotate({
        namespace: 'user',
        fallback: { description: null },
        schema: User,
        // @ts-expect-error: meta is a Zod object schema, not the meta of the namespace id, which goes in defineMeta
        meta: { title: 'User' },
      }),
    ).toThrow();
});
