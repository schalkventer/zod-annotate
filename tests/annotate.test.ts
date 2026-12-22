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
    // the ids of enum options have tests of their own, in enums.test.ts
    enums: false,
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

function createWithTwo() {
  return createAnnotation().defineAllVariants([
    { variant: 'id-only', pick: ['user.id'], meta: { title: 'ID only' } },
    { variant: 'email-only', pick: ['user.id', 'user.profile.email'], meta: { title: 'Email only' } },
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
        schema: User,
        // @ts-expect-error: meta is a Zod object schema, not the meta of the namespace id, which goes in defineMeta
        meta: { title: 'User' },
      }),
    ).toThrow();
  });

  it('gives the namespace id the meta from defineMeta, with the same rules as every other id', () => {
    const annotation = createBare();
    annotation.defineMeta({ title: titles });

    expect(annotation.getMeta('user')).toEqual({ id: 'user', title: 'User', description: null });
  });

  it('joins the parts of every id with the separator, a dot by default, as a type and at runtime', () => {
    const slashed = annotate({ namespace: 'user', meta: Meta, separator: '/', enums: false, fallback: { description: null }, schema: User });

    expectTypeOf<AnnotationId<typeof slashed>>().toEqualTypeOf<
      | 'user'
      | 'user/id'
      | 'user/segment'
      | 'user/profile'
      | 'user/profile/name'
      | 'user/profile/email'
      | 'user/profile/age'
      | 'user/profile/address'
      | 'user/profile/address/city'
      | 'user/profile/address/country'
    >();
    expect(slashed.getSchema('user/profile/email')).toBe(User.shape.profile.shape.email);
    // @ts-expect-error: this annotation separates with '/'
    expect(() => slashed.getSchema('user.profile.email')).toThrow();
    expect(createBare().getSchema('user.profile.email')).toBe(User.shape.profile.shape.email);
  });

  it('throws for an empty separator, or one found in the namespace or in a key of the schema', () => {
    expect(() => annotate({ namespace: 'user', meta: Meta, separator: '', fallback: { description: null }, schema: User })).toThrow();
    expect(() => annotate({ namespace: 'my-user', meta: Meta, separator: '-', fallback: { description: null }, schema: User })).toThrow();
    expect(() => annotate({ namespace: 'user', meta: Meta, separator: 'o', fallback: { description: null }, schema: User })).toThrow();
  });
});

describe('AnnotationId', () => {
  it('is the union of every id, starting with the namespace itself', () => {
    expectTypeOf<AnnotationId<ReturnType<typeof createBare>>>().toEqualTypeOf<
      | 'user'
      | 'user.id'
      | 'user.segment'
      | 'user.profile'
      | 'user.profile.name'
      | 'user.profile.email'
      | 'user.profile.age'
      | 'user.profile.address'
      | 'user.profile.address.city'
      | 'user.profile.address.country'
    >();
  });

  it('types a Record that defineMeta takes as title, and a Partial of it as description', () => {
    type UserId = AnnotationId<ReturnType<typeof createBare>>;
    const title: Record<UserId, string> = titles;
    const description: Partial<Record<UserId, string>> = {
      'user.id': 'The unique identifier for the user',
    };

    expect(() => createBare().defineMeta({ title, description })).not.toThrow();
  });
});

describe('defineMeta', () => {
  it('requires every identifier for a property without a fallback, as a type error and at runtime', () => {
    const { 'user.profile.age': _age, ...missingAge } = titles;
    const annotation = createBare();

    expect(() =>
      annotation.defineMeta({
        // @ts-expect-error: 'user.profile.age' has no title
        title: missingAge,
      }),
    ).toThrow();
  });

  it('requires the namespace id too, for a property without a fallback, as a type error and at runtime', () => {
    const { user: _user, ...missingNamespace } = titles;
    const annotation = createBare();

    expect(() =>
      annotation.defineMeta({
        // @ts-expect-error: 'user' has no title
        title: missingNamespace,
      }),
    ).toThrow();
  });

  it('allows a property with a fallback to be partial or left out', () => {
    const annotation = createBare();

    expect(() => annotation.defineMeta({ title: titles })).not.toThrow();
  });

  it('checks every value in defineMeta and in the fallback against the meta schema, as a type error and at runtime', () => {
    expect(() =>
      createBare().defineMeta({
        // @ts-expect-error: a title is a string
        title: { ...titles, 'user.id': 42 },
      }),
    ).toThrow();

    expect(() =>
      annotate({
        namespace: 'user',
        meta: Meta,
        // @ts-expect-error: a description is a string or null
        fallback: { description: 0 },
        schema: User,
      }),
    ).toThrow();
  });

  it('rejects keys that are not identifiers in the schema, instead of ignoring them', () => {
    const annotation = createBare();

    expect(() =>
      annotation.defineMeta({
        title: {
          ...titles,
          // @ts-expect-error: not an identifier in User
          'user.profile.nmae': 'Name',
        },
      }),
    ).toThrow();
  });
});

describe('getMeta', () => {
  it('returns the meta for one identifier, with the identifier added as id', () => {
    expect(createAnnotation().getMeta({ id: 'user.id' })).toEqual({
      id: 'user.id',
      title: 'ID',
      description: 'The unique identifier for the user',
    });
  });

  it('accepts the id as a plain string, as shorthand for { id }', () => {
    const annotation = createAnnotation();

    expect(annotation.getMeta('user.profile.name')).toEqual(annotation.getMeta({ id: 'user.profile.name' }));
  });

  it('returns every id, starting with the annotation itself, when parents is true', () => {
    expect(createAnnotation().getMeta({ parents: true }).map((meta) => meta.id)).toEqual([
      'user',
      'user.id',
      'user.segment',
      'user.profile',
      'user.profile.name',
      'user.profile.email',
      'user.profile.age',
      'user.profile.address',
      'user.profile.address.city',
      'user.profile.address.country',
    ]);
  });

  it('returns only the leaves, as a flat array in schema order, when given no id', () => {
    const allMeta = createAnnotation().getMeta();

    expectTypeOf(allMeta).toBeArray();
    expect(allMeta.map((meta) => meta.id)).toEqual([
      'user.id',
      'user.segment',
      'user.profile.name',
      'user.profile.email',
      'user.profile.age',
      'user.profile.address.city',
      'user.profile.address.country',
    ]);
    expect(allMeta[0]).toEqual({
      id: 'user.id',
      title: 'ID',
      description: 'The unique identifier for the user',
    });
  });

  it('returns the meta of the annotation itself, with the namespace as id, for a depth of 0 with no id', () => {
    const annotationMeta = createAnnotation().getMeta({ depth: 0 });

    expectTypeOf(annotationMeta).not.toBeArray();
    expect(annotationMeta).toEqual({ id: 'user', title: 'User', description: 'A person using the app' });
  });

  it('counts depth from the root when given a depth but no id, returning only leaves unless parents is true', () => {
    const annotation = createAnnotation();
    const idsAt = (depth: number, parents = false) => annotation.getMeta({ depth, parents }).map((meta) => meta.id);

    expect(idsAt(1)).toEqual(['user.id', 'user.segment']);
    expect(idsAt(1, true)).toEqual(['user.id', 'user.segment', 'user.profile']);
    expect(idsAt(2)).toEqual(['user.profile.name', 'user.profile.email', 'user.profile.age']);
    expect(idsAt(2, true)).toEqual(['user.profile.name', 'user.profile.email', 'user.profile.age', 'user.profile.address']);
    expect(idsAt(3)).toEqual(['user.profile.address.city', 'user.profile.address.country']);
    expect(idsAt(4)).toEqual([]);
  });

  it('uses the fallback for a property that defineMeta did not set', () => {
    expect(createAnnotation().getMeta({ id: 'user.profile.name' })).toEqual({
      id: 'user.profile.name',
      title: 'Name',
      description: null,
    });
  });

  it('defaults to a depth of 0, which returns the identifier itself as a single item', () => {
    const annotation = createAnnotation();

    expect(annotation.getMeta({ id: 'user.profile', depth: 0 })).toEqual(annotation.getMeta({ id: 'user.profile' }));
    expect(annotation.getMeta({ id: 'user.profile', depth: 0 })).toEqual({
      id: 'user.profile',
      title: 'Profile',
      description: 'The profile information of the user',
    });
  });

  it('returns the direct children that are leaves as an array, in schema order, for a depth of 1', () => {
    expect(createAnnotation().getMeta({ id: 'user.profile', depth: 1 })).toEqual([
      { id: 'user.profile.name', title: 'Name', description: null },
      { id: 'user.profile.email', title: 'Email', description: null },
      { id: 'user.profile.age', title: 'Age', description: null },
    ]);
  });

  it('includes the children that are parents too when parents is true', () => {
    expect(createAnnotation().getMeta({ id: 'user.profile', depth: 1, parents: true }).map((meta) => meta.id)).toEqual([
      'user.profile.name',
      'user.profile.email',
      'user.profile.age',
      'user.profile.address',
    ]);
  });

  it('returns only the children of the children for a depth of 2', () => {
    expect(createAnnotation().getMeta({ id: 'user.profile', depth: 2 })).toEqual([
      { id: 'user.profile.address.city', title: 'City', description: null },
      { id: 'user.profile.address.country', title: 'Country', description: null },
    ]);
  });

  it('treats any depth n as the children of depth n - 1, with no limit on depth', () => {
    const annotation = createAnnotation();

    for (let depth = 2; depth <= 6; depth++) {
      const previous = annotation.getMeta({ id: 'user.profile', depth: depth - 1, parents: true });

      expect(annotation.getMeta({ id: 'user.profile', depth, parents: true })).toEqual(
        previous.flatMap((parent) => annotation.getMeta({ id: parent.id, depth: 1, parents: true })),
      );
    }
  });

  it('returns an empty array when nothing is that deep', () => {
    const annotation = createAnnotation();

    expect(annotation.getMeta({ id: 'user.profile', depth: 3 })).toEqual([]);
    expect(annotation.getMeta({ id: 'user.profile.name', depth: 1 })).toEqual([]);
  });

  it('types depth 0 as a single meta and any other depth as an array', () => {
    const annotation = createAnnotation();

    expectTypeOf(annotation.getMeta({ id: 'user.profile' })).not.toBeArray();
    expectTypeOf(annotation.getMeta({ id: 'user.profile', depth: 0 })).not.toBeArray();
    expectTypeOf(annotation.getMeta({ id: 'user.profile', depth: 1 })).toBeArray();
    expectTypeOf(annotation.getMeta({ id: 'user.profile', depth: 2 })).toBeArray();
  });

  it('types the meta from the meta schema passed to annotate, plus its id as a literal', () => {
    const meta = createAnnotation().getMeta({ id: 'user.profile.name' });

    expectTypeOf(meta.id).toEqualTypeOf<'user.profile.name'>();
    expectTypeOf(meta.title).toEqualTypeOf<string>();
    expectTypeOf(meta.description).toEqualTypeOf<string | null>();
  });

  it('types every id that comes back as narrowly as it can be, a literal or a union of literals, never a plain string', () => {
    const annotation = createWithVariant();

    expectTypeOf(annotation.getMeta('user').id).toEqualTypeOf<'user'>();
    expectTypeOf(annotation.getMeta({ id: 'user.profile', depth: 1 }).map((meta) => meta.id)).toEqualTypeOf<
      Array<'user.profile.name' | 'user.profile.email' | 'user.profile.age'>
    >();
    expectTypeOf(annotation.getMeta({ id: 'user.profile', depth: 1, parents: true }).map((meta) => meta.id)).toEqualTypeOf<
      Array<'user.profile.name' | 'user.profile.email' | 'user.profile.age' | 'user.profile.address'>
    >();
    expectTypeOf(annotation.getMeta().map((meta) => meta.id)).toEqualTypeOf<
      Array<
        | 'user.id'
        | 'user.segment'
        | 'user.profile.name'
        | 'user.profile.email'
        | 'user.profile.age'
        | 'user.profile.address.city'
        | 'user.profile.address.country'
      >
    >();
    expectTypeOf(annotation.getMeta({ parents: true }).map((meta) => meta.id)).toEqualTypeOf<Array<Id>>();

    expectTypeOf(annotation.variant('email-only').getMeta('user.profile.email').id).toEqualTypeOf<'user.profile.email'>();
    expectTypeOf(annotation.getVariant('email-only').id).toEqualTypeOf<'email-only'>();
    expectTypeOf(annotation.getVariant().map((meta) => meta.id)).toEqualTypeOf<Array<'email-only'>>();
  });

  it('throws for an identifier that is not in the schema, rather than returning undefined', () => {
    const annotation = createAnnotation();

    // @ts-expect-error: not an identifier in User
    expect(() => annotation.getMeta({ id: 'user.profile.nope' })).toThrow();
  });

  it('treats the namespace as the id of the annotation itself', () => {
    const annotation = createAnnotation();

    expect(annotation.getMeta('user')).toEqual({ id: 'user', title: 'User', description: 'A person using the app' });
    expect(annotation.getMeta({ id: 'user', depth: 1 })).toEqual(annotation.getMeta({ depth: 1 }));
    expect(annotation.getSchema({ id: 'user' })).toBe(annotation.getSchema());
  });

  it('treats a z.object() inside .nullable() or .optional() as a parent, whose keys get ids of their own', () => {
    const annotation = annotate({
      namespace: 'account',
      meta: Meta,
      fallback: { description: null },
      schema: z.object({
        profile: z.object({ name: z.string() }).nullable(),
        settings: z.object({ theme: z.string() }).optional(),
      }),
    });
    annotation.defineMeta({
      title: {
        'account': 'Account',
        'account.profile': 'Profile',
        'account.profile.name': 'Name',
        'account.settings': 'Settings',
        'account.settings.theme': 'Theme',
      },
    });

    expectTypeOf<AnnotationId<typeof annotation>>().toEqualTypeOf<
      'account' | 'account.profile' | 'account.profile.name' | 'account.settings' | 'account.settings.theme'
    >();
    expect(annotation.getMeta().map((meta) => meta.id)).toEqual(['account.profile.name', 'account.settings.theme']);
    expect(annotation.getMeta({ id: 'account.profile', depth: 1 }).map((meta) => meta.id)).toEqual(['account.profile.name']);
  });
});

describe('getSchema', () => {
  it('returns the schema passed to annotate, with an optional null variant at its root, when given no identifier', () => {
    const schema = createAnnotation().getSchema();

    expect(Object.keys(schema.shape)).toEqual([...Object.keys(User.shape), 'variant']);
    expect(schema.shape.profile).toBe(User.shape.profile);
    expectTypeOf(schema.shape.variant).toEqualTypeOf<z.ZodOptional<z.ZodNull>>();
    expect(schema.parse(user)).toEqual(user);
    expect(schema.parse({ ...user, variant: null })).toEqual({ ...user, variant: null });
    expect(schema.safeParse({ ...user, variant: 'email-only' }).success).toBe(false);
    // values of the annotation itself leave it out
    expect(defineMocks(createAnnotation()).mock('default', 1)).not.toHaveProperty('variant');
  });

  it('treats a call with no id as the annotation itself, so depth counts from the root', () => {
    const annotation = createAnnotation();

    expect(annotation.getSchema({ id: 'user' })).toBe(annotation.getSchema());
    expectSameSchemaInstances(annotation.getSchema({ depth: 1 }), [User.shape.id, User.shape.segment]);
    expectSameSchemaInstances(annotation.getSchema({ depth: 1, parents: true }), [
      User.shape.id,
      User.shape.segment,
      User.shape.profile,
    ]);
  });

  it('returns the Zod schema at an identifier, keeping its own checks such as the email format', () => {
    const email = createAnnotation().getSchema({ id: 'user.profile.email' });

    expect(email).toBe(User.shape.profile.shape.email);
    expect(email.safeParse('info@gmail.com').success).toBe(true);
    expect(email.safeParse('not an email').success).toBe(false);
  });

  it('accepts the id as a plain string, as shorthand for { id }', () => {
    const annotation = createAnnotation();

    expect(annotation.getSchema('user.profile.email')).toBe(annotation.getSchema({ id: 'user.profile.email' }));
  });

  it('defaults to a depth of 0, which returns the schema at the identifier itself', () => {
    const annotation = createAnnotation();

    expect(annotation.getSchema({ id: 'user.profile' })).toBe(User.shape.profile);
    expect(annotation.getSchema({ id: 'user.profile', depth: 0 })).toBe(User.shape.profile);
  });

  it('returns the schemas of the direct children that are leaves for a depth of 1, and the parents too when parents is true', () => {
    const profile = User.shape.profile.shape;

    expectSameSchemaInstances(createAnnotation().getSchema({ id: 'user.profile', depth: 1 }), [
      profile.name,
      profile.email,
      profile.age,
    ]);
    expectSameSchemaInstances(createAnnotation().getSchema({ id: 'user.profile', depth: 1, parents: true }), [
      profile.name,
      profile.email,
      profile.age,
      profile.address,
    ]);
  });

  it('returns only the schemas of the children of the children for a depth of 2', () => {
    const address = User.shape.profile.shape.address.shape;

    expectSameSchemaInstances(createAnnotation().getSchema({ id: 'user.profile', depth: 2 }), [
      address.city,
      address.country,
    ]);
  });

  it('returns the schemas of the same identifiers as getMeta at any depth, with or without parents', () => {
    const annotation = createAnnotation();

    for (const parents of [false, true]) {
      for (let depth = 1; depth <= 6; depth++) {
        expectSameSchemaInstances(
          annotation.getSchema({ id: 'user.profile', depth, parents }),
          annotation.getMeta({ id: 'user.profile', depth, parents }).map((meta) => annotation.getSchema({ id: meta.id })),
        );
      }
    }
  });

  it('returns an empty array when nothing is that deep', () => {
    const annotation = createAnnotation();

    expect(annotation.getSchema({ id: 'user.profile', depth: 3 })).toEqual([]);
    expect(annotation.getSchema({ id: 'user.profile.name', depth: 1 })).toEqual([]);
  });

  it('returns the schema of a nullable or optional parent as written, and the schemas of its children by depth', () => {
    const Profile = z.object({ name: z.string() });
    const Account = z.object({ profile: Profile.nullable() });
    const annotation = annotate({ namespace: 'account', meta: Meta, fallback: { description: null }, schema: Account });

    expect(annotation.getSchema('account.profile')).toBe(Account.shape.profile);
    expect(annotation.getSchema('account.profile').safeParse(null).success).toBe(true);
    expectSameSchemaInstances(annotation.getSchema({ id: 'account.profile', depth: 1 }), [Profile.shape.name]);
  });

  it('treats an array as a leaf, even an array of objects', () => {
    const Customer = z.object({ addresses: z.array(z.object({ city: z.string() })) });
    const annotation = annotate({ namespace: 'customer', meta: Meta, fallback: { description: null }, schema: Customer });

    expectTypeOf<AnnotationId<typeof annotation>>().toEqualTypeOf<'customer' | 'customer.addresses'>();
    expectSameSchemaInstances(annotation.getSchema({ depth: 1 }), [Customer.shape.addresses]);
    expect(annotation.getSchema({ depth: 2 })).toEqual([]);
  });
});

describe('defineMocks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates a default mock that passes the schema', () => {
    const mocked = defineMocks(createAnnotation()).mock();

    expect(User.safeParse(mocked).success).toBe(true);
  });

  it('meets every Zod check on the schema, such as length, min, max, int and email', () => {
    const annotation = annotate({
      namespace: 'order',
      meta: Meta,
      fallback: { description: null },
      schema: z.object({
        code: z.string().length(6),
        quantity: z.number().int().min(3).max(5),
        contact: z.email(),
      }),
    });
    annotation.defineMeta({
      title: { 'order': 'Order', 'order.code': 'Code', 'order.quantity': 'Quantity', 'order.contact': 'Contact' },
    });
    const mocks = defineMocks(annotation);

    for (let seed = 0; seed < 50; seed++) {
      expect(annotation.getSchema().safeParse(mocks.mock('default', seed)).success).toBe(true);
    }
  });

  it('picks a Faker generator from the name of each field, such as a city for address.city', () => {
    const fullName = vi.spyOn(faker.person, 'fullName');
    const city = vi.spyOn(faker.location, 'city');
    const country = vi.spyOn(faker.location, 'country');

    defineMocks(createAnnotation()).mock('default', 42);

    expect(fullName).toHaveBeenCalled();
    expect(city).toHaveBeenCalled();
    expect(country).toHaveBeenCalled();
  });

  it('matches field names loosely, across camelCase, snake_case, kebab-case and synonyms', () => {
    const annotation = annotate({
      namespace: 'contact',
      meta: Meta,
      fallback: { description: null },
      schema: z.object({
        firstName: z.string(),
        last_name: z.string(),
        'company-name': z.string(),
        postCode: z.string(),
        town: z.string(),
      }),
    });
    annotation.defineMeta({
      title: {
        'contact': 'Contact',
        'contact.firstName': 'First name',
        'contact.last_name': 'Last name',
        'contact.company-name': 'Company',
        'contact.postCode': 'Post code',
        'contact.town': 'Town',
      },
    });
    const generators = [
      vi.spyOn(faker.person, 'firstName'),
      vi.spyOn(faker.person, 'lastName'),
      vi.spyOn(faker.company, 'name'),
      vi.spyOn(faker.location, 'zipCode'),
      vi.spyOn(faker.location, 'city'),
    ];

    defineMocks(annotation).mock('default', 42);

    generators.forEach((generator) => expect(generator).toHaveBeenCalled());
  });

  it('uses the parent key as context, so name is a company name under company and a full name under profile', () => {
    const annotation = annotate({
      namespace: 'job',
      meta: Meta,
      fallback: { description: null },
      schema: z.object({ company: z.object({ name: z.string() }) }),
    });
    annotation.defineMeta({ title: { 'job': 'Job', 'job.company': 'Company', 'job.company.name': 'Name' } });
    const companyName = vi.spyOn(faker.company, 'name');

    defineMocks(annotation).mock('default', 42);

    expect(companyName).toHaveBeenCalled();
  });

  it('falls back to a value from the schema when the matched one would break a Zod check', () => {
    const annotation = annotate({
      namespace: 'place',
      meta: Meta,
      enums: false,
      fallback: { description: null },
      schema: z.object({ city: z.string().length(3), country: z.enum(['ZA', 'NL']) }),
    });
    annotation.defineMeta({ title: { 'place': 'Place', 'place.city': 'City', 'place.country': 'Country' } });
    const mocks = defineMocks(annotation);

    for (let seed = 0; seed < 50; seed++) {
      expect(annotation.getSchema().safeParse(mocks.mock('default', seed)).success).toBe(true);
    }
  });

  it('uses the mock called default when no name is given', () => {
    const mocks = defineMocks(createAnnotation());

    expect(mocks.mock(undefined, 42)).toEqual(mocks.mock('default', 42));
  });

  it('is random when no seed is given', () => {
    const mocks = defineMocks(createAnnotation());

    expect(mocks.mock()).not.toEqual(mocks.mock());
  });

  it('gives the same data for the same seed, so snapshots stay stable', () => {
    const mocks = defineMocks(createAnnotation());

    expect(mocks.mock('default', 42)).toEqual(mocks.mock('default', 42));
    expect(defineMocks(createAnnotation()).mock('default', 42)).toEqual(mocks.mock('default', 42));
  });

  it('gives different data for different seeds', () => {
    const mocks = defineMocks(createAnnotation());

    expect(mocks.mock('default', 42)).not.toEqual(mocks.mock('default', 7));
  });

  it('always fills nullable and optional fields with a value, leaving nulls to named mocks', () => {
    const annotation = annotate({
      namespace: 'note',
      meta: Meta,
      fallback: { description: null },
      schema: z.object({ text: z.string().nullable(), tag: z.string().optional() }),
    });
    annotation.defineMeta({ title: { 'note': 'Note', 'note.text': 'Text', 'note.tag': 'Tag' } });
    const mocks = defineMocks(annotation);

    for (let seed = 0; seed < 50; seed++) {
      const mocked = mocks.mock('default', seed);

      expect(mocked.text).toEqual(expect.any(String));
      expect(mocked.tag).toEqual(expect.any(String));
    }
  });

  it('builds a named mock by passing the default mock for the same seed to it', () => {
    const noNameFn = vi.fn((x: z.infer<typeof User>) => ({ ...x, profile: { ...x.profile, name: '' } }));
    const mocks = defineMocks(createAnnotation(), { mocks: { 'no-name': noNameFn } });

    const noName = mocks.mock('no-name', 42);
    const base = mocks.mock('default', 42);

    expect(noNameFn).toHaveBeenCalledWith(base);
    expect(noName).toEqual({ ...base, profile: { ...base.profile, name: '' } });
  });

  it('checks a named mock against the schema, as a type error and at runtime', () => {
    const mocks = defineMocks(createAnnotation(), {
      mocks: {
        // @ts-expect-error: profile is not nullable in User
        empty: (x) => ({ ...x, profile: null }),
      },
    });

    expect(() => mocks.mock('empty')).toThrow();
  });

  it('lets a mock named default replace the generated one, which named mocks then build on', () => {
    const generated = defineMocks(createAnnotation()).mock('default', 42);
    const mocks = defineMocks(createAnnotation(), {
      mocks: {
        default: (x) => ({ ...x, id: 'fixed-id' }),
        'no-name': (x) => ({ ...x, profile: { ...x.profile, name: '' } }),
      },
    });

    expect(mocks.mock('default', 42)).toEqual({ ...generated, id: 'fixed-id' });
    expect(mocks.mock(undefined, 42).id).toBe('fixed-id');
    expect(mocks.mock('no-name', 42).id).toBe('fixed-id');
  });

  it('only takes the mock names it was given, as a type error and at runtime', () => {
    const mocks = defineMocks(createAnnotation());

    // @ts-expect-error: 'missing' is not one of its mocks
    expect(() => mocks.mock('missing')).toThrow();
  });

  it('leaves mocks off the annotation, so mock code only comes in through zod-annotate/mock', () => {
    const annotation = createWithVariant();

    expect('mock' in annotation).toBe(false);
    expect('defineMock' in annotation).toBe(false);
  });

  it('keeps each defineMocks call apart, changing nothing on the annotation', () => {
    const annotation = createWithVariant();
    const plain = defineMocks(annotation);

    defineMocks(annotation, { mocks: { default: (x) => ({ ...x, id: 'fixed-id' }) } });

    expect(plain.mock('default', 42).id).not.toBe('fixed-id');
  });
});

describe('getValue and setValue', () => {
  it('gets the value at the identifier path', () => {
    const annotation = createAnnotation();

    expect(annotation.getValue({ data: user, id: 'user.profile.name' })).toBe('Ana Dlamini');
  });

  it('sets a value by returning a new object, without mutating the input or other fields', () => {
    const annotation = createAnnotation();
    const before = structuredClone(user);

    const updated = annotation.setValue({ data: user, id: 'user.profile.email', value: 'info@gmail.com' });

    expect(updated).not.toBe(user);
    expect(updated).toEqual({ ...before, profile: { ...before.profile, email: 'info@gmail.com' } });
    expect(user).toEqual(before);
  });

  it('accepts an updater function that receives the current value and returns the new one', () => {
    const annotation = createAnnotation();
    const withEmail = annotation.setValue({ data: user, id: 'user.profile.email', value: 'info@gmail.com' });
    const updater = vi.fn((x: string) => x.replace(/\.com$/, '.co.za'));

    const withCoZaEmail = annotation.setValue({ data: withEmail, id: 'user.profile.email', value: updater });

    expect(updater).toHaveBeenCalledWith('info@gmail.com');
    expect(withCoZaEmail.profile.email).toBe('info@gmail.co.za');
  });

  it('types values by identifier, so a number for the email is a type error', () => {
    const annotation = createAnnotation();

    expectTypeOf(annotation.getValue({ data: user, id: 'user.profile.age' })).toEqualTypeOf<number>();

    // @ts-expect-error: email is a string
    annotation.setValue({ data: user, id: 'user.profile.email', value: 42 });
  });

  function createNullableProfile() {
    const annotation = annotate({
      namespace: 'account',
      meta: Meta,
      fallback: { description: null },
      schema: z.object({ profile: z.object({ name: z.string(), age: z.number() }).nullable() }),
    });
    annotation.defineMeta({
      title: { 'account': 'Account', 'account.profile': 'Profile', 'account.profile.name': 'Name', 'account.profile.age': 'Age' },
    });

    return annotation;
  }

  it('throws by default when the path does not exist, such as a field inside a null parent', () => {
    const annotation = createNullableProfile();
    const data = { profile: null };

    expect(() => annotation.getValue({ data, id: 'account.profile.name' })).toThrow();
    expect(() => annotation.setValue({ data, id: 'account.profile.name', value: 'Ann' })).toThrow();
  });

  it('returns null from getValue when strict is false and the path does not exist', () => {
    const annotation = createNullableProfile();
    const data = { profile: null };

    expect(annotation.getValue({ data, id: 'account.profile.name', strict: false })).toBeNull();
  });

  it('creates the missing path from setValue when strict is false, without checking the schema or changing the input', () => {
    const annotation = createNullableProfile();
    const data = { profile: null };

    expect(annotation.setValue({ data, id: 'account.profile.name', value: 'Ann', strict: false })).toEqual({
      profile: { name: 'Ann' },
    });
    expect(data).toEqual({ profile: null });
  });

  it('types getValue as possibly null only when strict is false', () => {
    const annotation = createNullableProfile();
    const data = { profile: { name: 'Ann', age: 30 } };

    expectTypeOf(annotation.getValue({ data, id: 'account.profile.name' })).toEqualTypeOf<string>();
    expectTypeOf(
      annotation.getValue({ data, id: 'account.profile.name', strict: false }),
    ).toEqualTypeOf<string | null>();
  });
});

describe('variants', () => {
  it('returns the meta of every variant as an array, with the variant name added as id', () => {
    expect(createAnnotation().getVariant()).toEqual([]);
    expect(createWithVariant().getVariant()).toEqual([
      { id: 'email-only', title: 'Email only', description: 'Just enough to contact the user' },
    ]);
  });

  it('returns the meta of one variant when given its name', () => {
    expect(createWithVariant().getVariant('email-only')).toEqual({
      id: 'email-only',
      title: 'Email only',
      description: 'Just enough to contact the user',
    });
  });

  it('returns every variant by its name when given no name, each the same as variant(name), in the order given', () => {
    const annotation = createAnnotation().defineAllVariants([
      { variant: 'id-only', pick: ['user.id'], meta: { title: 'ID only' } },
      { variant: 'email-only', pick: ['user.profile.email'], meta: { title: 'Email only' } },
    ]);
    const all = annotation.variant();

    expect(Object.keys(all)).toEqual(['id-only', 'email-only']);
    expect(all['id-only'].getMeta()).toEqual(annotation.variant('id-only').getMeta());
    expect(all['email-only'].getMeta('user')).toEqual({ id: 'user', title: 'Email only', description: null });
    expect(all['email-only'].getSchema()).toBe(annotation.variant('email-only').getSchema());

    expectTypeOf(all['id-only']).toEqualTypeOf(annotation.variant('id-only'));
    expectTypeOf(all['email-only'].getMeta().map((meta) => meta.id)).toEqualTypeOf<Array<'user.profile.email'>>();
    // @ts-expect-error: 'missing' is not one of its variants
    expect(all.missing).toBeUndefined();
  });

  it('returns no variants from variant() for an annotation without any', () => {
    expect(createAnnotation().variant()).toEqual({});
  });

  it('applies the same meta rules to variants: title is required, description falls back to null', () => {
    expect(() =>
      createAnnotation().defineAllVariants([
        {
          variant: 'no-title',
          pick: ['user.id'],
          // @ts-expect-error: title has no fallback
          meta: { description: 'Missing its title' },
        },
      ]),
    ).toThrow();

    const annotation = createAnnotation().defineAllVariants([{ variant: 'id-only', pick: ['user.id'], meta: { title: 'ID only' } }]);

    expect(annotation.getVariant('id-only')).toEqual({ id: 'id-only', title: 'ID only', description: null });
  });

  it('keeps only the picked identifiers, and the parents they need, in the variant schema', () => {
    const schema = createWithVariant().variant('email-only').getSchema();

    expect(schema.parse({ id: '1', profile: { email: 'info@gmail.com', name: 'Ann' }, variant: 'email-only' })).toEqual({
      id: '1',
      profile: { email: 'info@gmail.com' },
      variant: 'email-only',
    });
    expect(schema.safeParse({ id: '1', profile: {}, variant: 'email-only' }).success).toBe(false);
  });

  it('adds the name of the variant to the root of its schema as a z.literal(), so its variants make a discriminated union', () => {
    const annotation = createAnnotation().defineAllVariants([
      { variant: 'id-only', pick: ['user.id'], meta: { title: 'ID only' } },
      { variant: 'email-only', pick: ['user.id', 'user.profile.email'], meta: { title: 'Email only' } },
    ]);
    const schema = annotation.variant('email-only').getSchema();

    expect(schema.shape.variant.value).toBe('email-only');
    expectTypeOf(schema.shape.variant).toEqualTypeOf<z.ZodLiteral<'email-only'>>();
    expect(schema.safeParse({ id: '1', profile: { email: 'a@b.co' } }).success).toBe(false);
    expect(schema.safeParse({ id: '1', profile: { email: 'a@b.co' }, variant: 'id-only' }).success).toBe(false);

    const UserVariant = z.discriminatedUnion('variant', [
      annotation.variant('id-only').getSchema(),
      annotation.variant('email-only').getSchema(),
    ]);
    const value = UserVariant.parse({ variant: 'email-only', id: '1', profile: { email: 'a@b.co', name: 'Ann' } });

    expect(value).toEqual({ id: '1', profile: { email: 'a@b.co' }, variant: 'email-only' });
    expectTypeOf(value).toEqualTypeOf<{ id: string; variant: 'id-only' } | { id: string; profile: { email: string }; variant: 'email-only' }>();
  });

  it('gives variant no id, so no meta, on the annotation itself or a variant', () => {
    const annotation = createWithVariant();

    expect(annotation.getSchema({ depth: 1, parents: true })).toHaveLength(3);
    expect(annotation.variant('email-only').getSchema({ depth: 1, parents: true })).toHaveLength(2);
    expect(annotation.getMeta({ parents: true }).map((meta) => meta.id)).not.toContain('user.variant');
  });

  it('throws for a schema with a field called variant at its root, since getSchema() adds one there', () => {
    const meta = z.object({ title: z.string() });

    expect(() => annotate({ namespace: 'a', meta, schema: z.object({ id: z.string(), variant: z.string() }) })).toThrow('"variant"');
    // deeper down, it is a field like any other
    expect(() => annotate({ namespace: 'a', meta, schema: z.object({ b: z.object({ variant: z.string() }) }) })).not.toThrow();
  });

  it('uses the same field schema as the base annotation for a picked identifier', () => {
    const annotation = createWithVariant();

    expect(annotation.variant('email-only').getSchema({ id: 'user.profile.email' })).toBe(
      annotation.getSchema({ id: 'user.profile.email' }),
    );
  });

  it('inherits the base meta, with overrides replacing only what they name', () => {
    const variant = createWithVariant().variant('email-only');

    expect(variant.getMeta({ id: 'user.id' })).toEqual({
      id: 'user.id',
      title: 'ID',
      description: 'The unique identifier for the user',
    });
    expect(variant.getMeta({ id: 'user.profile', depth: 1 })).toEqual([
      {
        id: 'user.profile.email',
        title: 'Email',
        description: 'This is the only value that is required',
      },
    ]);
  });

  it('returns the picked leaves when given no id, and the parents they need too when parents is true', () => {
    const allMeta = createWithVariant().variant('email-only').getMeta();

    expect(allMeta.map((meta) => meta.id)).toEqual(['user.id', 'user.profile.email']);
    expect(
      createWithVariant().variant('email-only').getMeta({ parents: true }).map((meta) => meta.id),
    ).toEqual(['user', 'user.id', 'user.profile', 'user.profile.email']);
    expect(allMeta[1].description).toBe('This is the only value that is required');
  });

  it('uses the meta of the variant itself for the namespace id, instead of the meta defineMeta gives it', () => {
    const variant = createWithVariant().variant('email-only');

    expect(variant.getMeta('user')).toEqual({
      id: 'user',
      title: 'Email only',
      description: 'Just enough to contact the user',
    });
    expect(variant.getMeta({ depth: 0 })).toEqual(variant.getMeta('user'));
  });

  it('rejects overrides for ids outside the pick, as a type error and at runtime', () => {
    expect(() =>
      createAnnotation().defineAllVariants([
        {
          variant: 'id-only',
          pick: ['user.id'],
          meta: { title: 'ID only' },
          overrides: {
            // @ts-expect-error: user.profile.email is not picked
            description: { 'user.profile.email': 'Not in this variant' },
          },
        },
      ]),
    ).toThrow();
  });

  it('keeps overrides on the variant, leaving the base annotation unchanged', () => {
    expect(createWithVariant().getMeta({ id: 'user.profile.email' }).description).toBeNull();
  });

  it('throws for an identifier outside the pick', () => {
    const variant = createWithVariant().variant('email-only');

    expect(() => variant.getMeta({ id: 'user.profile.name' })).toThrow();
  });

  it('sets values on the full object, leaving fields outside the pick as they were', () => {
    const annotation = createWithVariant();

    const updated = annotation.variant('email-only').setValue({ data: user, id: 'user.profile.email', value: 'info@gmail.com' });

    expect(updated.profile.email).toBe('info@gmail.com');
    expect(updated.profile.name).toBe(user.profile.name);
    expect(user.profile.email).toBe('ana@example.com');
  });

  it('only takes the variant names given to defineAllVariants, as a type error and at runtime', () => {
    const annotation = createWithVariant();

    // @ts-expect-error: 'missing' is not one of its variants
    expect(() => annotation.variant('missing')).toThrow();
    // @ts-expect-error: 'missing' is not one of its variants
    expect(() => annotation.getVariant('missing')).toThrow();
  });

  it('defines every variant in one call, returning the same annotation typed with their names, in the order given', () => {
    const annotation = createAnnotation();
    const withVariants = annotation.defineAllVariants([
      { variant: 'id-only', pick: ['user.id'], meta: { title: 'ID only' } },
      { variant: 'email-only', pick: ['user.profile.email'], meta: { title: 'Email only' } },
    ]);

    expect(withVariants).toBe(annotation);
    expect(withVariants.getVariant().map((meta) => meta.id)).toEqual(['id-only', 'email-only']);
    expectTypeOf(withVariants.getVariant().map((meta) => meta.id)).toEqualTypeOf<Array<'id-only' | 'email-only'>>();
  });

  it('throws on a second call, which is also a type error on the annotation it returns', () => {
    const annotation = createWithVariant();

    expect(() =>
      // @ts-expect-error: the annotation defineAllVariants returns has no defineAllVariants
      annotation.defineAllVariants([{ variant: 'id-only', pick: ['user.id'], meta: { title: 'ID only' } }]),
    ).toThrow();
    expect(annotation.getVariant().map((meta) => meta.id)).toEqual(['email-only']);
  });

  it('throws for two variants with the same name', () => {
    expect(() =>
      createAnnotation().defineAllVariants([
        { variant: 'id-only', pick: ['user.id'], meta: { title: 'ID only' } },
        { variant: 'id-only', pick: ['user.id'], meta: { title: 'ID only again' } },
      ]),
    ).toThrow();
  });

  it('types one variant of an annotation as AnnotationVariant, so variants can be written apart and passed in', () => {
    const annotation = createAnnotation();
    const idOnly = {
      variant: 'id-only',
      pick: ['user.id'],
      meta: { title: 'ID only' },
    } as const satisfies AnnotationVariant<typeof annotation>;

    expectTypeOf(annotation.defineAllVariants([idOnly]).getVariant('id-only').id).toEqualTypeOf<'id-only'>();

    expectTypeOf({ variant: 'missing', pick: ['user.missing'], meta: { title: 'Missing' } } as const).not.toExtend<
      AnnotationVariant<typeof annotation>
    >();
  });

  it('takes parents in pick as well as leaves, picking every leaf under a parent', () => {
    const variant = createAnnotation()
      .defineAllVariants([{ variant: 'address', pick: ['user.id', 'user.profile.address'], meta: { title: 'Address' } }])
      .variant('address');

    expect(variant.getMeta().map((meta) => meta.id)).toEqual([
      'user.id',
      'user.profile.address.city',
      'user.profile.address.country',
    ]);
  });

  it('merges a picked parent with any of its children picked too', () => {
    const annotation = createAnnotation().defineAllVariants([
      { variant: 'parent', pick: ['user.profile.address'], meta: { title: 'Parent' } },
      { variant: 'both', pick: ['user.profile.address', 'user.profile.address.city'], meta: { title: 'Both' } },
    ]);

    expect(annotation.variant('both').getMeta()).toEqual(annotation.variant('parent').getMeta());
  });
});

describe('getUnion', () => {
  it('holds the schema of every variant, in the order they were given, told apart by variant', () => {
    const annotation = createWithTwo();
    const union = annotation.getUnion();

    expectSameSchemaInstances([...union.options], [annotation.variant('id-only').getSchema(), annotation.variant('email-only').getSchema()]);
    expect(union.parse({ ...user, variant: 'email-only' })).toEqual({ id: user.id, profile: { email: user.profile.email }, variant: 'email-only' });
    expect(union.parse({ id: 'u_2', variant: 'id-only' })).toEqual({ id: 'u_2', variant: 'id-only' });
    // the annotation itself is not in it, so a value needs the name of a variant
    expect(union.safeParse(user).success).toBe(false);
    expect(union.safeParse({ ...user, variant: null }).success).toBe(false);
    expect(union.safeParse({ ...user, variant: 'missing' }).success).toBe(false);
    expectTypeOf<z.output<typeof union>['variant']>().toEqualTypeOf<'id-only' | 'email-only'>();
  });

  it('puts the schema of the annotation itself first with base: true, for a value whose variant is null or left out', () => {
    const annotation = createWithTwo();
    const union = annotation.getUnion({ base: true });

    expectSameSchemaInstances(
      [...union.options],
      [annotation.getSchema(), annotation.variant('id-only').getSchema(), annotation.variant('email-only').getSchema()],
    );
    expect(union.parse(user)).toEqual(user);
    expect(union.parse({ ...user, variant: null })).toEqual({ ...user, variant: null });
    expect(union.parse({ ...user, variant: 'email-only' })).toEqual({ id: user.id, profile: { email: user.profile.email }, variant: 'email-only' });
    // without its name, a value of a variant is checked as one of the annotation itself
    expect(union.safeParse({ id: 'u_2' }).success).toBe(false);
  });

  it('types its value as a union that narrows on variant', () => {
    const value = createWithTwo().getUnion({ base: true }).parse(user);

    if (value.variant === 'email-only') expectTypeOf(value.profile).toEqualTypeOf<{ email: string }>();
    else if (value.variant === 'id-only') expectTypeOf(value).toEqualTypeOf<{ id: string; variant: 'id-only' }>();
    else expectTypeOf(value.segment).toEqualTypeOf<z.output<typeof User>['segment']>();
  });

  it('throws without variants, unless base is true', () => {
    const annotation = createAnnotation();

    expect(() => annotation.getUnion()).toThrow('base: true');
    expectSameSchemaInstances([...annotation.getUnion({ base: true }).options], [annotation.getSchema()]);
    expect(annotation.getUnion({ base: true }).parse(user)).toEqual(user);
  });
});

describe('getRecord', () => {
  it('keys the schema of every variant by its name, in the order they were given', () => {
    const annotation = createWithTwo();
    const { shape } = annotation.getRecord();

    expect(Object.keys(shape)).toEqual(['id-only', 'email-only']);
    expect(shape['id-only']).toBe(annotation.variant('id-only').getSchema());
    expect(shape['email-only']).toBe(annotation.variant('email-only').getSchema());
    expectTypeOf<keyof typeof shape>().toEqualTypeOf<'id-only' | 'email-only'>();
  });

  it('parses a value for every key, in each of which a variant holds its name', () => {
    const record = createWithTwo().getRecord();
    const value = {
      'id-only': { id: user.id, variant: 'id-only' },
      'email-only': { id: user.id, profile: { email: user.profile.email }, variant: 'email-only' },
    } as const;

    expect(record.parse(value)).toEqual(value);
    expect(record.safeParse({ ...value, 'id-only': { id: user.id } }).success).toBe(false);
    expect(record.safeParse({ 'id-only': value['id-only'] }).success).toBe(false);
    expectTypeOf<z.output<typeof record>['id-only']>().toEqualTypeOf<{ id: string; variant: 'id-only' }>();
  });

  it('keys the schema of the annotation itself first by its namespace with base: true', () => {
    const annotation = createWithTwo();
    const record = annotation.getRecord({ base: true });

    expect(Object.keys(record.shape)).toEqual(['user', 'id-only', 'email-only']);
    expect(record.shape.user).toBe(annotation.getSchema());
    expectTypeOf<keyof typeof record.shape>().toEqualTypeOf<'user' | 'id-only' | 'email-only'>();
    expectTypeOf<z.output<typeof record>['user']['segment']>().toEqualTypeOf<z.output<typeof User>['segment']>();
  });

  it('is an empty object without variants, unless base is true', () => {
    const annotation = createAnnotation();

    expect(annotation.getRecord().parse({})).toEqual({});
    expect(annotation.getRecord({ base: true }).shape).toEqual({ user: annotation.getSchema() });
  });

  it('throws with base: true for a variant called like the namespace, since both would need that key', () => {
    const annotation = createAnnotation().defineAllVariants([{ variant: 'user', pick: ['user.id'], meta: { title: 'User' } }]);

    expect(annotation.getRecord().shape.user).toBe(annotation.variant('user').getSchema());
    expect(() => annotation.getRecord({ base: true })).toThrow('"user"');
  });
});

describe('variant mocks', () => {
  it('trims the base mock with the same name and seed to the pick', () => {
    const mocks = defineMocks(createWithVariant());
    const base = mocks.mock('default', 42);

    expect(mocks.variant('email-only').mock('default', 42)).toEqual({
      id: base.id,
      profile: { email: base.profile.email },
      variant: 'email-only',
    });
    expect(mocks.variant('email-only').mock(undefined, 42)).toEqual(
      mocks.variant('email-only').mock('default', 42),
    );
  });

  it('can use any base mock, trimmed the same way', () => {
    const mocks = defineMocks(createWithVariant(), {
      mocks: { gmail: (x) => ({ ...x, profile: { ...x.profile, email: 'info@gmail.com' } }) },
    });

    expect(mocks.variant('email-only').mock('gmail', 42)).toEqual({
      id: mocks.mock('gmail', 42).id,
      profile: { email: 'info@gmail.com' },
      variant: 'email-only',
    });
  });

  it('builds a mock of the variant from its default mock for the same seed', () => {
    const variant = defineMocks(createWithVariant(), {
      variants: {
        'email-only': { gmail: (x) => ({ ...x, profile: { email: 'info@gmail.com' } }) },
      },
    }).variant('email-only');

    expect(variant.mock('gmail', 42)).toEqual({ ...variant.mock('default', 42), profile: { email: 'info@gmail.com' } });
  });

  it('replaces a base mock of the same name on that variant only', () => {
    const annotation = createAnnotation().defineAllVariants([
      { variant: 'email-only', pick: ['user.id', 'user.profile.email'], meta: { title: 'Email only' } },
      { variant: 'id-only', pick: ['user.id'], meta: { title: 'ID only' } },
    ]);
    const mocks = defineMocks(annotation, {
      variants: {
        'email-only': { default: (x) => ({ ...x, id: 'fixed-id' }) },
      },
    });

    expect(mocks.variant('email-only').mock('default', 42).id).toBe('fixed-id');
    expect(mocks.variant('id-only').mock('default', 42).id).toBe(mocks.mock('default', 42).id);
    expect(mocks.mock('default', 42).id).not.toBe('fixed-id');
  });

  it('checks a variant mock against the variant schema, as a type error and at runtime', () => {
    const mocks = defineMocks(createWithVariant(), {
      variants: {
        'email-only': {
          // @ts-expect-error: email is a string
          broken: (x) => ({ ...x, profile: { email: 42 } }),
        },
      },
    });

    expect(() => mocks.variant('email-only').mock('broken')).toThrow();
  });

  it('only takes the variant names given to defineAllVariants, as a type error and at runtime', () => {
    expect(() =>
      defineMocks(createWithVariant(), {
        // @ts-expect-error: 'missing' is not one of its variants
        variants: { missing: {} },
      }),
    ).toThrow();

    // @ts-expect-error: 'missing' is not one of its variants
    expect(() => defineMocks(createWithVariant()).variant('missing')).toThrow();
  });

  it('throws for a mock name defined on neither the variant nor the base', () => {
    // @ts-expect-error: 'missing' is not one of its mocks
    expect(() => defineMocks(createWithVariant()).variant('email-only').mock('missing')).toThrow();
  });

  it('keeps a null parent as null when it trims a base mock to the pick', () => {
    const annotation = annotate({
      namespace: 'account',
      meta: Meta,
      fallback: { description: null },
      schema: z.object({ id: z.string(), profile: z.object({ name: z.string(), email: z.email() }).nullable() }),
    });
    annotation.defineMeta({
      title: {
        'account': 'Account',
        'account.id': 'ID',
        'account.profile': 'Profile',
        'account.profile.name': 'Name',
        'account.profile.email': 'Email',
      },
    });
    const mocks = defineMocks(
      annotation.defineAllVariants([
        { variant: 'email-only', pick: ['account.id', 'account.profile.email'], meta: { title: 'Email only' } },
      ]),
      { mocks: { empty: (x) => ({ ...x, profile: null }) } },
    );

    expect(mocks.variant('email-only').mock('empty', 42)).toEqual({ id: mocks.mock('empty', 42).id, profile: null, variant: 'email-only' });
  });
});

describe('__generate_md__ and __generate_json__', () => {
  const toMarkdown = (meta: Meta & { id: Id }) => ({
    title: meta.title,
    description: meta.description ? [meta.description] : [],
  });

  it('does nothing at runtime, only marking the annotation for the zod-annotate CLI to write into a file', () => {
    const annotation = createWithVariant();
    const schema = annotation.getSchema();
    const meta = annotation.getMeta({ parents: true });
    const variants = annotation.getVariant();

    expect(annotation.__generate_md__({ path: './user.md', mapping: toMarkdown })).toBeUndefined();
    expect(annotation.__generate_json__({ path: 'docs/user.json' })).toBeUndefined();
    expect(annotation.getMeta({ parents: true })).toEqual(meta);
    expect(annotation.getVariant()).toEqual(variants);
    expect(annotation.getSchema()).toBe(schema);
  });

  it('takes a path, and a mapping that is required for markdown and optional for json, checked as types since they do nothing at runtime', () => {
    const annotation = createAnnotation();

    expectTypeOf(annotation.__generate_md__).parameter(0).toEqualTypeOf<{
      path: string;
      mapping: (meta: Meta & { id: Id }) => { title: string; description: string[] };
      frontmatter?: Record<string, unknown>;
      toc?: boolean;
    }>();
    expectTypeOf(annotation.__generate_json__).parameter(0).toEqualTypeOf<{
      path: string;
      mapping?: (meta: Meta & { id: Id }) => Record<string, unknown>;
      variant?: never;
    }>();

    // @ts-expect-error: path is required
    annotation.__generate_json__({});
    // @ts-expect-error: there is no mode, each format has its own method
    expect(() => annotation.__generate__({ mode: 'json', path: 'docs/user.json' })).toThrow();
  });

  it('requires a mapping function for markdown, whatever the meta holds, and none for json', () => {
    const annotation = annotate({
      namespace: 'user',
      meta: z.object({ label: z.string(), help: z.string().nullable() }),
      enums: false,
      fallback: { help: null },
      schema: User,
    });
    annotation.defineMeta({ label: titles });

    // @ts-expect-error: markdown always needs a mapping
    annotation.__generate_md__({ path: './user.md' });

    annotation.__generate_md__({
      path: './user.md',
      mapping: (meta) => ({ title: meta.label, description: meta.help ? [meta.help] : [] }),
    });
    annotation.__generate_json__({ path: 'docs/user.json' });
  });

  it('calls the markdown mapping with one meta, and takes back a title and an array of description paragraphs', () => {
    const annotation = createAnnotation();

    annotation.__generate_md__({
      path: './user.md',
      mapping: (meta) => {
        expectTypeOf(meta).toEqualTypeOf<Meta & { id: Id }>();

        return { title: meta.title, description: [meta.id, meta.description ?? 'No description yet'] };
      },
    });

    annotation.__generate_md__({
      path: './user.md',
      // @ts-expect-error: description is an array of paragraphs, not a single string
      mapping: (meta) => ({ title: meta.title, description: meta.description }),
    });
  });

  it('takes an optional mapping function for json, which turns one meta into the object written for it', () => {
    const annotation = createAnnotation();

    annotation.__generate_json__({
      path: 'docs/user.json',
      mapping: (meta) => {
        expectTypeOf(meta).toEqualTypeOf<Meta & { id: Id }>();

        return { key: meta.id, label: meta.title };
      },
    });
  });

  it('takes optional front matter for markdown only, as an object', () => {
    const annotation = createAnnotation();

    annotation.__generate_md__({ path: './user.md', mapping: toMarkdown });
    annotation.__generate_md__({
      path: './user.md',
      mapping: toMarkdown,
      frontmatter: { title: 'User', sidebar_position: 2, tags: ['users'] },
    });

    // @ts-expect-error: front matter is an object, not a YAML string
    annotation.__generate_md__({ path: './user.md', mapping: toMarkdown, frontmatter: 'title: User' });
    // @ts-expect-error: json has no front matter
    annotation.__generate_json__({ path: 'docs/user.json', frontmatter: { title: 'User' } });
  });

  it('takes an optional toc boolean for markdown only, which is false by default', () => {
    const annotation = createAnnotation();

    annotation.__generate_md__({ path: './user.md', mapping: toMarkdown, toc: true });
    annotation.__generate_md__({ path: './user.md', mapping: toMarkdown, toc: false });

    // @ts-expect-error: toc is a boolean
    annotation.__generate_md__({ path: './user.md', mapping: toMarkdown, toc: 'yes' });
    // @ts-expect-error: json has no table of contents
    annotation.__generate_json__({ path: 'docs/user.json', toc: true });
  });

  it('can be called more than once on the same annotation, once per file', () => {
    const annotation = createWithVariant();

    expect(annotation.__generate_md__({ path: './user.md', mapping: toMarkdown })).toBeUndefined();
    expect(annotation.__generate_md__({ path: 'docs/user.md', mapping: toMarkdown })).toBeUndefined();
    expect(annotation.__generate_json__({ path: 'docs/user.json' })).toBeUndefined();
    expect(annotation.__generate_json__({ path: 'docs/user-email-only.json', variant: 'email-only' })).toBeUndefined();
  });

  it('takes an optional variant for json, one of the names given to defineAllVariants, checked as a type since it does nothing at runtime', () => {
    const annotation = createWithVariant();

    expectTypeOf(annotation.__generate_json__).parameter(0).toHaveProperty('variant').toEqualTypeOf<'email-only' | undefined>();
    // @ts-expect-error: 'missing' is not one of its variants
    annotation.__generate_json__({ path: 'docs/user-missing.json', variant: 'missing' });
  });

  it('returns void, so client code has nothing to use from it', () => {
    expectTypeOf(createAnnotation().__generate_md__).returns.toBeVoid();
    expectTypeOf(createAnnotation().__generate_json__).returns.toBeVoid();
  });
});
