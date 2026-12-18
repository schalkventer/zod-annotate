# Annotate

Dec 17, 2026 · @Schalk Venter

zod-annotate attaches the text people see for each field of a Zod object schema, plus notes for developers. The UI, the docs and the mock data then all read from one definition. Its main export is `annotate`. Mocks come from a separate entry point, `zod-annotate/mock`, so none of their code ships with your app. A CLI that ships with the package, run once as a build step, writes annotations to markdown or JSON files. Design notes: Doc.

## Example

A user schema and its meta schema, with a title for every field, descriptions for some, and an email-only variant with an override, generated to markdown and JSON. Mock data has a section of its own, under Mocking.

```typescript
import { z } from "zod";
import { annotate, type AnnotationId, type AnnotationVariant } from "zod-annotate";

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
  }).nullable()
});

const annotation = annotate({
    // the Zod schema being annotated: the root must always be a z.object()
    schema: User,

    // the shape of the meta every id gets, as a Zod object schema; defineMeta, the fallback
    // and every variant's meta are checked against it, as types and at runtime
    meta: z.object({
        title: z.string(),
        description: z.string().nullable(),
    }),

    // the id of the annotation itself, and the start of every other id ('user.profile.name');
    // its meta is set in defineMeta, like every other id
    namespace: 'user',

    // optional: the string between the parts of an id; '.' by default, as in 'user.profile.name'
    separator: '.',
    
    // used for any meta property that defineMeta leaves out for an id; 
    // a property with no fallback is required for every id
    fallback: {
        description: null,
    },
})

// every id defineMeta takes, starting with the namespace itself: 'user' | 'user.id' | 'user.segment' | ... | 'user.profile.address.country'
type Identifier = AnnotationId<typeof annotation>;

const TITLES: Record<Identifier , string> = {
      'user': 'User',
      'user.id': 'ID',
      'user.segment': 'Segment',
      'user.profile': 'Profile',
      'user.profile.name': 'Name',
      'user.profile.email': 'Email',
      'user.profile.age': 'Age',
      'user.profile.address': 'Address',
      'user.profile.address.city': 'City',
      'user.profile.address.country': 'Country'
    }

const DESCRIPTIONS: Partial<Record<Identifier , string>> = {
      'user': 'A person using the app',
      'user.id': 'The unique identifier for the user',
      'user.profile': 'The profile information of the user',
    }

annotation.defineMeta({
    title: TITLES,
    description: DESCRIPTIONS,
})

// any value of the schema, such as one from your API; mock data has a section of its own, under Mocking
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

const userWithoutProfile: z.infer<typeof User> = { ...user, profile: null };

annotation.getMeta();
// only the leaves (ids with no children), as a flat array in schema order

annotation.getMeta({ parents: true });
// every id, parents included, starting with the annotation itself ('user')

annotation.getMeta({ depth: 0 });
// with no id, depth 0 is the annotation itself: { id: 'user', title: 'User', description: '...' }

annotation.getMeta('user');
// same as getMeta({ depth: 0 }): the namespace is the id of the annotation itself

annotation.getMeta({ depth: 1 });
// with no id, depth counts from the root: [user.id, user.segment], or [user.id, user.segment, user.profile] with parents: true

annotation.getMeta({ id: 'user.profile.name' });
// get direct match as single item

annotation.getMeta('user.profile.name');
// same as getMeta({ id: 'user.profile.name' }): a plain string is shorthand for { id }

annotation.getMeta({ id: 'user.profile.name', depth: 0 });
// same as getMeta({ id: 'user.profile.name' }): depth defaults to 0

annotation.getMeta({ id: 'user.profile', depth: 1 });
// direct children that are leaves: [name, email, age]; add parents: true to include address

annotation.getMeta({ id: 'user.profile', depth: 2 });
// get children of children only as array: address.city, address.country


annotation.getSchema();
// the full schema

annotation.getSchema('user');
// same as getSchema(): the namespace gives the full schema

annotation.getSchema({ id: 'user.profile.email' });
// z.email()

annotation.getSchema('user.profile.email');
// same as getSchema({ id: 'user.profile.email' }): a plain string is shorthand for { id }

annotation.getSchema({ id: 'user.profile', depth: 1 });
// direct children that are leaves: [name, email, age]; add parents: true to include address

annotation.getSchema({ id: 'user.profile', depth: 2 });
// children of children only as array: [city, country]

annotation.getValue({ data: user, id: 'user.profile.name' });
// get value for specific identifier

annotation.getValue({ data: userWithoutProfile, id: 'user.profile.name', strict: false });
// profile is null here: null with strict false, throws by default (strict: true)

annotation.setValue({ data: user, id: 'user.profile.email', value: 'info@gmail.com' });
// returns new object

annotation.setValue({ data: user, id: 'user.profile.email', value: (x) => x.replace(/\.com/, '.co.za') });
// returns new object

annotation.setValue({ data: userWithoutProfile, id: 'user.profile.email', value: 'info@gmail.com', strict: false });
// profile is null here: with strict false, creates a profile holding only the email (not checked against the schema); throws by default



// the type of one variant of this annotation, so a variant can be written anywhere and passed in;
// 'as const' keeps the variant name a literal, so getVariant() can type its id
const EMAIL_ONLY = {
    variant: 'email-only',
    // leaves or parents: a parent picks every leaf under it, such as 'user.profile.address'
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
} as const satisfies AnnotationVariant<typeof annotation>;

// every variant at once, in one call: a second call throws. It returns the same annotation,
// typed with the variant names, so use what it returns
export const withVariants = annotation.defineAllVariants([EMAIL_ONLY]);

withVariants.variant('email-only').getMeta({ id: 'user.profile', depth: 1 });
// get direct children as array

withVariants.variant('email-only').getMeta('user');
// the variant's own meta: { id: 'user', title: 'Email only', description: '...' }

withVariants.variant('email-only').getSchema({ id: 'user.profile.email' });
// z.email(), the same schema as the base annotation

withVariants.variant('email-only').setValue({ data: user, id: 'user.profile.email', value: 'info@gmail.com' });
// returns a new object; fields outside the pick stay as they were

withVariants.variant('email-only').setValue({ data: user, id: 'user.profile.email', value: (x) => x.replace(/\.com/, '.co.za') });
// returns a new object, the same way

withVariants.getVariant();
// meta of every variant as array: [{ id: 'email-only', title: 'Email only', description: '...' }]

withVariants.getVariant('email-only');
// meta of one variant: { id: 'email-only', title: 'Email only', description: '...' }

withVariants.variant('email-only').getSchema();
// the variant schema: only id and profile.email, with profile still nullable

withVariants.__generate_md__({
    // the file it writes, file name included: './' or '../' is relative to this file;
    // a folder name or '/' is relative to the folder the CLI runs in
    path: './user.md',
    // required: turns one meta into the title and the description paragraphs
    // the markdown shows, one paragraph per string in description
    mapping: (meta) => ({
        title: meta.title,
        description: meta.description ? [meta.description] : [],
    }),
    // optional: written as YAML front matter at the top of the file
    frontmatter: { title: 'User', sidebar_position: 2 },
    // optional: a table of contents under the title, linking to every heading; false by default
    toc: true,
});
// does nothing at runtime; marks this annotation for the zod-annotate CLI, which writes it as markdown to ./user.md, next to this file

withVariants.__generate_json__({ path: 'docs/user.json' });
// the same annotation as json: the CLI writes every meta as one array to docs/user.json, relative to the folder the CLI runs in;
// mapping is optional here, a function that turns each meta into the object written for it,
// such as (meta) => ({ key: meta.id, label: meta.title }); without it, each meta is written as it is

withVariants.__generate_json__({ path: 'docs/user-email-only.json', variant: 'email-only' });
// optional variant: writes the meta of that variant instead of the base, the same as
// variant('email-only').getMeta({ parents: true }); call it once per file, for the base and each variant
```

`meta` on `annotate` is a Zod object schema for the meta every id gets, such as a `title` and a `description`. The meta type comes from it, so `annotate` takes no type argument, and TypeScript infers the schema, the namespace and the separator from the call, which keeps every id narrow. `defineMeta`, the `fallback`, and each variant’s `meta` and `overrides` are checked against it, as types and at runtime.

`separator` on `annotate` is optional: the string between the parts of every id, `'.'` by default. With `separator: '/'`, ids read `'user/profile/name'`, and `AnnotationId` and every id that comes back are typed that way. It throws if it is empty, or if it appears in the namespace or in a key of the schema, since an id could then be read more than one way.

Every `id` that comes back is typed as narrowly as it can be, never as a plain `string`: a literal for one id, such as `'user.profile.name'` from `getMeta('user.profile.name')`, and a union of literals for an array, such as the ids at that depth. That goes for the meta `getMeta` returns, on the annotation and on a variant, and for the meta a `mapping` function receives. A variant’s own id is the literal name passed to `getVariant('email-only')`. `getVariant()` with no name types each id as a union of the names passed to `defineAllVariants`.

`defineAllVariants` takes every variant at once, as an array, and can be called only once: a second call throws, and on the annotation it returns it is a type error too. Each variant has a unique `variant` name, the ids it picks, its own `meta`, and optional `overrides`. It returns the same annotation, typed with the variant names, so `variant()` and `getVariant()` on it take only those names: any other is a type error and throws. TypeScript can’t change the type of the annotation it was called on, so use what it returns. `getVariant()` lists the variants in the order they were given. Without `defineAllVariants`, an annotation has no variants, and `getVariant()` returns an empty array.

`AnnotationVariant<typeof annotation>` is the type of one variant of that annotation, so a variant can be written somewhere else and passed in. Write it with `as const satisfies AnnotationVariant<typeof annotation>`: `as const` keeps the variant name a literal, so `getVariant()` can still type its id. With a plain type annotation instead, the name is typed `string`.

`pick` takes leaves and parents: a parent picks every leaf under it, such as `'user.profile.address'` for the city and the country. A parent and any of its children in the same pick are merged.

A parent is a field that holds a `z.object()`, also when it is wrapped in `.nullable()` or `.optional()`, such as `profile`: each of its keys gets an id of its own. Every other field is a leaf, arrays included, even an array of objects. `getSchema` returns a parent’s schema as it was written, so `getSchema('user.profile')` is the object with its `.nullable()`, and `getSchema({ id: 'user.profile', depth: 1 })` returns the schemas of its children.

## Generated files

`__generate_md__` and `__generate_json__` do nothing unless the CLI is running. The CLI that ships with zod-annotate writes one file for each call. Run it once as a step in your build, such as `npx zod-annotate src`. You point it at a folder, and it scans the script files in that folder and its subfolders (`.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs` and `.cjs`) for calls to `__generate_md__` or `__generate_json__`. It skips `node_modules`, `.git`, build output such as `dist`, `build` and `coverage`, and test files such as `*.test.ts` and `*.spec.ts`, since tests make these calls too. To scan fewer files, pass a glob with `--glob`, relative to the folder, such as `npx zod-annotate src --glob "**/*.schema.ts"`: only the files that match are scanned, with the same folders and test files still skipped. `--glob` can be passed more than once, and a file that matches any of them is scanned. It traces each call back to the annotation it was made on, builds that annotation, writes its file, then exits. It has no watch mode and no config file. A path that starts with `./` or `../` is relative to the file that makes the call, and any other path is relative to the folder the CLI runs in, so run it from the project root. It loads those files in Node, so it stubs CSS and other asset imports as empty modules, and components can be imported as long as nothing renders when the file loads. Code that touches `window` or `document` as soon as it is imported still fails, so keep that out of the files that hold annotations. For the three calls at the end of the example, it writes these.

`__generate_md__` needs a `mapping`: a function that takes one meta and returns `{ title, description }`, where `description` is an array of strings and each string becomes its own paragraph. Under the title, the file has an H2 called Structure, which starts with the namespace id and its description, then has one heading per id nested by depth, and an H2 called Variants, with an H3 for each variant. A variant shows its title and description, then only the ids it overrides, as they read with the override. Markdown stops at H6, so an id nested deeper than that gets its title as a line of bold text instead, as a stand-in heading; bold text has no anchor, so the table of contents leaves those ids out. Every leaf, meaning any field that is not a parent, such as a string, number, boolean or array, also shows its Zod schema, such as `z.email()`, in a code block of its own under its description, in Structure and in Variants. The options of an enum or a union are always written one per line, and when there are more than 7, only the first 6 are shown, then a comment with how many are left out, such as `// +6 more...` `__generate_md__` also takes an optional `frontmatter` object, which is written as YAML front matter at the top of the file, and an optional `toc` boolean: with `toc: true`, a table of contents under the title links to every id and every variant. `toc` is false by default. For `__generate_json__`, `mapping` is optional: a function that takes one meta and returns the object written for it, such as `(meta) => ({ key: meta.id, label: meta.title })`. Without it, each meta is written as it is. `__generate_json__` also takes an optional `variant`, one of the names passed to `defineAllVariants`: the file then holds the meta of that variant instead of the base, the same as `variant(name).getMeta({ parents: true })`. It can be called as often as needed, once per file, so the base and each variant can each get a file of their own.

`./user.md`, next to the example file:

````markdown
---
title: User
sidebar_position: 2
---

# User

- [Structure](#structure)
  - [ID](#id)
  - [Segment](#segment)
  - [Profile](#profile)
    - [Name](#name)
    - [Email](#email)
    - [Age](#age)
    - [Address](#address)
      - [City](#city)
      - [Country](#country)
- [Variants](#variants)
  - [Email only](#email-only)

## Structure

`user`

A person using the app

### ID

`user.id`

The unique identifier for the user

```ts
z.string()
```

### Segment

`user.segment`

```ts
z.enum([
  'ex5y6',
  '8r6ph',
  'z2aqp',
  'mlwg9',
  'pcg2p',
  '88ftz',
  // +6 more...
])
```

### Profile

`user.profile`

The profile information of the user

#### Name

`user.profile.name`

```ts
z.string()
```

#### Email

`user.profile.email`

```ts
z.email()
```

#### Age

`user.profile.age`

```ts
z.number().int()
```

#### Address

`user.profile.address`

##### City

`user.profile.address.city`

```ts
z.string()
```

##### Country

`user.profile.address.country`

```ts
z.string()
```

## Variants

### Email only

Just enough to contact the user

Overrides:

#### Email

`user.profile.email`

This is the only value that is required

```ts
z.email()
```
````

`docs/user.json`, relative to the folder the CLI runs in. It holds every meta as one array, the same as `getMeta({ parents: true })`, since this call has no mapping:

```json
[
  { "id": "user", "title": "User", "description": "A person using the app" },
  { "id": "user.id", "title": "ID", "description": "The unique identifier for the user" },
  { "id": "user.segment", "title": "Segment", "description": null },
  { "id": "user.profile", "title": "Profile", "description": "The profile information of the user" },
  { "id": "user.profile.name", "title": "Name", "description": null },
  { "id": "user.profile.email", "title": "Email", "description": null },
  { "id": "user.profile.age", "title": "Age", "description": null },
  { "id": "user.profile.address", "title": "Address", "description": null },
  { "id": "user.profile.address.city", "title": "City", "description": null },
  { "id": "user.profile.address.country", "title": "Country", "description": null }
]
```

`docs/user-email-only.json`, relative to the folder the CLI runs in. It holds the meta of the email-only variant, the same as `variant('email-only').getMeta({ parents: true })`:

```json
[
  { "id": "user", "title": "Email only", "description": "Just enough to contact the user" },
  { "id": "user.id", "title": "ID", "description": "The unique identifier for the user" },
  { "id": "user.profile", "title": "Profile", "description": "The profile information of the user" },
  { "id": "user.profile.email", "title": "Email", "description": "This is the only value that is required" }
]
```

## Mocking

Mock data has an entry point of its own, `zod-annotate/mock`, so none of it ships with your app. The annotation has no mock methods, and only files that import `zod-annotate/mock`, such as tests, stories and fixtures, pull in the mock code, Faker included. Keep mocks in files of their own, such as `user.mock.ts`, which the app never imports.

```typescript
// user.mock.ts: imported only by tests, stories and the like, never by the app
import { defineMocks } from "zod-annotate/mock";
import { withVariants } from "./user";

// the mocks of one annotation, laid out like it: the base first, then each variant by name;
// it changes nothing on the annotation and returns an object of its own
export const userMocks = defineMocks(withVariants, {
    // optional: mocks of the base by name, each built from the default mock for the same seed;
    // one named 'default' replaces the generated default, and the others then build on it
    mocks: {
        empty: (x) => ({ ...x, profile: null }),
    },
    // optional: mocks of each variant, by variant name, each built from that variant's default mock;
    // one named like a base mock, such as 'empty', replaces it on that variant only
    variants: {
        'email-only': {
            gmail: (x) => ({ ...x, profile: { email: 'info@gmail.com' } }),
        },
    },
});

userMocks.mock();
// same as mock('default'): generated by Faker, meeting every Zod check, random on every call,
// and never null or undefined where a value is possible; each field gets a Faker generator that
// fits its name, so profile.name is a full name, profile.email an email and address.city a city

userMocks.mock('default', 42);
// same seed, same data

userMocks.mock('empty');
// random

userMocks.mock('empty', 42);
// built from the default mock for seed 42

userMocks.variant('email-only').mock();
// the base default mock, trimmed to the pick: { id: '...', profile: { email: '...' } }

userMocks.variant('email-only').mock('empty', 42);
// any base mock works the same way, and a null parent stays null: { id: '...', profile: null }

userMocks.variant('email-only').mock('gmail');
// a mock of this variant only: { id: '...', profile: { email: 'info@gmail.com' } }
```

`defineMocks(annotation, { mocks, variants })` takes an annotation, with its variants if it has any, and returns an object laid out like it: `mock(name?, seed?)` for the base, and `variant(name).mock(name?, seed?)` for each variant. Both `mocks` and `variants` are optional, and `variants` takes only the names passed to `defineAllVariants`. Mock and variant names are typed: a name that was not given is a type error and throws. Each call returns an object of its own and changes nothing on the annotation.

The default mock is generated from the schema by zod-schema-faker, which is built on `@faker-js/faker`, so it meets every Zod check, such as `.min()`, `.max()`, `.length()`, `.int()` or `z.email()`. Without a seed it is random on every call. With one, Faker is seeded with it, so the same seed always gives the same data, which keeps snapshots stable. A nullable or optional field always gets a value, so nulls are left to named mocks. `@faker-js/faker` and zod-schema-faker are optional peer dependencies, needed only for `zod-annotate/mock`: install them as dev dependencies next to zod-annotate. The main entry never imports them, so they never reach your app’s bundle.

Each field first gets a Faker generator that fits its name, so the data reads like real data rather than lorem ipsum: `city` or `town` gets a city, `email` an email, `firstName` a first name, `company` a company name, `phone` a phone number, and so on across people, companies, addresses, the internet, commerce and dates. Names are matched loosely: camelCase, snake\_case and kebab-case are split into words, common synonyms count, such as `surname` for a last name or `postCode` for a zip code, and the parent key adds context, so `name` under `company` is a company name and `name` under `profile` a full name. A matched value is used only when it meets every Zod check on the field. When it would break one, such as `.length(3)` or an enum, the value comes from the schema instead, as it does for a field with no match.

Each mock in `mocks` gets the default mock for the same seed and returns the mock, checked against the schema, as a type error and at runtime. One named `'default'` replaces the generated default, and the others then build on it.

`variant(name).mock(name?, seed?)` builds the base mock with that name and seed, then keeps only what the variant picks; a parent that is null stays null. So every base mock works on every variant. A variant’s own mocks, under its name in `variants`, each get the variant’s default mock for the same seed and are checked against the variant schema, as a type error and at runtime. One named like a base mock, such as `'default'` or `'empty'`, replaces it for that variant only. A variant’s own `'default'` gets the base default mock, trimmed to the pick.

## Vitest Tests

The behavior the package must have, taken from the example. Each test’s name says what it expects.

```typescript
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

  it('gives the namespace id the meta from defineMeta, with the same rules as every other id', () => {
    const annotation = createBare();
    annotation.defineMeta({ title: titles });

    expect(annotation.getMeta('user')).toEqual({ id: 'user', title: 'User', description: null });
  });

  it('joins the parts of every id with the separator, a dot by default, as a type and at runtime', () => {
    const slashed = annotate({ namespace: 'user', meta: Meta, separator: '/', fallback: { description: null }, schema: User });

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
    expect(annotation.getSchema({ id: 'user' })).toBe(User);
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
  it('returns the schema passed to annotate when given no identifier', () => {
    expect(createAnnotation().getSchema()).toBe(User);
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

    expect(schema.parse({ id: '1', profile: { email: 'info@gmail.com', name: 'Ann' } })).toEqual({
      id: '1',
      profile: { email: 'info@gmail.com' },
    });
    expect(schema.safeParse({ id: '1', profile: {} }).success).toBe(false);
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

describe('variant mocks', () => {
  it('trims the base mock with the same name and seed to the pick', () => {
    const mocks = defineMocks(createWithVariant());
    const base = mocks.mock('default', 42);

    expect(mocks.variant('email-only').mock('default', 42)).toEqual({
      id: base.id,
      profile: { email: base.profile.email },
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

    expect(mocks.variant('email-only').mock('empty', 42)).toEqual({ id: mocks.mock('empty', 42).id, profile: null });
  });
});

describe('__generate_md__ and __generate_json__', () => {
  const toMarkdown = (meta: Meta & { id: Id }) => ({
    title: meta.title,
    description: meta.description ? [meta.description] : [],
  });

  it('does nothing at runtime, only marking the annotation for the zod-annotate CLI to write into a file', () => {
    const annotation = createWithVariant();
    const meta = annotation.getMeta({ parents: true });
    const variants = annotation.getVariant();

    expect(annotation.__generate_md__({ path: './user.md', mapping: toMarkdown })).toBeUndefined();
    expect(annotation.__generate_json__({ path: 'docs/user.json' })).toBeUndefined();
    expect(annotation.getMeta({ parents: true })).toEqual(meta);
    expect(annotation.getVariant()).toEqual(variants);
    expect(annotation.getSchema()).toBe(User);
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
    annotation.__generate__({ mode: 'json', path: 'docs/user.json' });
  });

  it('requires a mapping function for markdown, whatever the meta holds, and none for json', () => {
    const annotation = annotate({
      namespace: 'user',
      meta: z.object({ label: z.string(), help: z.string().nullable() }),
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
```

## Open questions

- The layout of the markdown file is a first guess. How a leaf’s Zod schema is printed is open too, for schemas that are long or hold parts that don’t print as code, such as refinements and transforms. Left for now, to solve when it becomes an issue.
- A field that holds a list of objects, such as `addresses: z.array(z.object({ city: z.string(), country: z.string() }))`, is a leaf for now: it gets one id and one schema block, and nothing inside the list gets an id of its own. Whether the fields of its items should get ids, such as `user.addresses.city`, is left open.

## Build instructions

Instructions for the AI that builds this package. Everything above is the spec: build zod-annotate, its `zod-annotate/mock` entry and its CLI exactly as described, ready to publish to npm.

### 1. Read the spec first

- This doc is both the spec and the README. Read all of it before writing any code: the Example, Generated files, Mocking, Vitest Tests and Open questions.
- The design notes doc linked in the intro is the second reference. Read it too if you have it; if you don’t, this doc is the whole spec.
- The code blocks under Generated files are the exact files the CLI must write for the example.
- The items under Open questions are not decided yet: build nothing for them, and flag them if they block you.

### 2. Implementation

- Implement everything this doc describes: `annotate` and every method on it, `AnnotationId`, `AnnotationVariant`, `defineMocks` from `zod-annotate/mock`, and the `zod-annotate` CLI.
- Put the provided tests, from the Vitest Tests block, in `tests/annotate.test.ts` and make them all pass. Never weaken or remove a test to make it pass. The tests import `zod-annotate` and `zod-annotate/mock` by package name: in `vitest.config.ts`, point those two names at `src/index.ts` and `src/mock.ts`, with exact-match aliases so `zod-annotate` never catches `zod-annotate/mock`. The tests then run against the current source, with no build first.
- Keep the public API exactly as specified: names, signatures and return types.
- Put strong TypeScript inference, type safety and editor autocompletion first. Avoid `any`, needless type assertions and unsafe casts wherever possible.
- Use Zod’s public APIs only, never its private internals.
- Add tests where coverage has gaps.
- Flag any contradiction between the prose, the example and the tests, rather than quietly changing the intended API.

### 3. Entry points

The package has three entry points, each built on its own:

- `zod-annotate` (`src/index.ts`): `annotate` and its types. It must run in the browser and in Node, so it never imports `fs`, `path` or anything else Node-only, and never imports Faker.
- `zod-annotate/mock` (`src/mock.ts`): `defineMocks`. It runs in the browser and in Node, for tests and stories. It is the only entry that imports `@faker-js/faker` and zod-schema-faker.
- The `zod-annotate` CLI (`src/cli.ts`): Node only, listed under `bin` in `package.json`. All file writing lives here.

### 4. The CLI

- `npx zod-annotate <folder> [--glob <pattern>]...` takes the folder as a positional argument, scans the script files in it and its subfolders, writes one file for each `__generate_md__` or `__generate_json__` call, then exits. Script files are `.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs` and `.cjs`. It always skips `node_modules`, `.git`, `dist`, `build`, `coverage` and test files (`*.test.*` and `*.spec.*`). `--glob` narrows the scan to the files that match it, relative to the folder: it can be passed more than once, a file that matches any of them is scanned, and the skips still apply. Match globs with Node’s own `fs.glob` or `path.matchesGlob` if they are stable in every Node version the package supports; otherwise use one small glob matcher, such as picomatch, allowed like the loader. It has no watch mode and no config file.
- It finds those files with a plain text search for `__generate_md__(` or `__generate_json__(`, with no parser, then imports each one in Node.
- It imports TypeScript with a loader such as jiti. That loader is a runtime dependency, allowed on purpose despite the rule against needless dependencies. CSS and other asset imports are stubbed as empty modules, through Node’s module hooks or the loader’s own options, so files that import components still load.
- `__generate_md__` and `__generate_json__` do nothing unless the CLI is running. Before it imports anything, the CLI switches on a hook: a function on `globalThis` under a `Symbol.for('zod-annotate')` key, and each call hands its annotation and options to that hook. This hook is one of the two allowed exceptions to avoiding global mutable state.
- A call only registers. The CLI builds and writes every file once all imports have finished, so each annotation is written as it stands at the end, with every `defineMeta` and `defineAllVariants` applied, wherever in the file the call sits.
- A path that starts with `./` or `../` is relative to the file that made the call. Find that file from the call site, such as its stack trace, which jiti keeps pointing at the source, not from the file the CLI happened to import. Any other path is relative to the folder the CLI runs in, `process.cwd()`, not to the folder it scans or to the nearest `package.json`.
- Each call writes one file. Two calls that would write the same file are an error, and the CLI exits with a non-zero code. So does a file that fails to import, with a message that names it; code that touches `window` or `document` on import is the usual cause.
- Test the CLI end to end: run it on the example and compare what it writes with the `./user.md`, `docs/user.json` and `docs/user-email-only.json` blocks under Generated files. Also test that it skips `node_modules`, build output and test files, and that `--glob` scans only the files that match.

### 5. Mocks

- `defineMocks` uses zod-schema-faker for values from the schema, and the default `faker` instance from `@faker-js/faker` for the generators picked by field name. The tests spy on that default instance.
- Each `mock` call seeds that instance first, with the seed given or with a random one when there is none, so one call’s seed never carries into the next. This seeding is the second allowed exception to avoiding global mutable state.
- Name matching is a table of name patterns, each mapped to a Faker generator, across people, companies, addresses, the internet, phone numbers, commerce and dates. Match on the words of the key, with camelCase, snake\_case and kebab-case split apart, synonyms included and the parent key as context. Check every matched value against the field’s schema, and fall back to zod-schema-faker when it fails.
- `@faker-js/faker` and zod-schema-faker are optional peer dependencies: a project only installs them to use `zod-annotate/mock`.

### 6. Technology stack

Use a modern, minimal TypeScript library stack:

- TypeScript, in strict mode.
- Zod, as a peer dependency and a dev dependency.
- tsdown, for bundling and type declarations.
- Vitest, for unit and type tests.
- Oxlint, for linting.
- publint, to validate the package.
- Are the Types Wrong?, to validate type declarations and module resolution.
- npm, for packages.
- GitHub Actions, for CI and publishing.

Use current stable versions that work together. Build for the latest Zod release only, Zod 4 as this is written: check it with `npm view zod version`, put that exact version in `devDependencies`, and put it with a `^` in `peerDependencies`. Don’t support Zod 3 or older Zod 4 releases. Use Zod 4’s own APIs throughout, such as `z.email()` rather than the deprecated `z.string().email()`, and import from `zod`, never `zod/v3`. Avoid needless dependencies and tooling.

### 7. Project structure

Follow this structure, adapting it where that helps:

```text
zod-annotate/
├── .github/
│   └── workflows/
│       ├── ci.yml
│       └── publish.yml
├── src/
│   ├── index.ts
│   ├── annotate.ts
│   ├── types.ts
│   ├── mock.ts
│   └── cli.ts
├── tests/
│   ├── annotate.test.ts
│   ├── cli.test.ts
│   └── fixtures/
├── .gitignore
├── LICENSE
├── README.md
├── package.json
├── package-lock.json
├── tsconfig.json
├── tsdown.config.ts
└── vitest.config.ts
```

Add no other files or abstractions unless they serve a clear purpose.

### 8. Package configuration

`package.json` has:

- The name `zod-annotate`, version `0.1.0`, the MIT license and public publish access.
- ESM only: no CommonJS unless it turns out to be required.
- A description and keywords.
- Explicit `exports` for `.` and `./mock`, each with its own types, and a `bin` entry for the CLI.
- Generated type declarations.
- A `files` allowlist with only what needs to ship.
- `zod` as a peer dependency, never bundled, so projects use their own copy.
- `@faker-js/faker` and zod-schema-faker as optional peer dependencies, marked optional in `peerDependenciesMeta`, and as dev dependencies for the tests.
- The CLI’s TypeScript loader as a regular dependency.

Imports work the usual way:

```typescript
import { annotate } from "zod-annotate";
import { defineMocks } from "zod-annotate/mock";
```

### 9. Build configuration

Use tsdown to:

- Bundle the three entries, `src/index.ts`, `src/mock.ts` and `src/cli.ts`, with a Node shebang on the CLI.
- Generate type declarations and source maps.
- Generate and keep up to date the package `exports`.
- Clean `dist/` before every build, and write everything there.
- Keep the main and mock entries working in the browser and in Node, and tree-shakable.

### 10. npm scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Watch mode |
| `npm run build` | Build the package |
| `npm test` | Run all tests |
| `npm run test:watch` | Watch tests |
| `npm run typecheck` | Type-check the project |
| `npm run lint` | Lint the source code |
| `npm run check` | Run all quality checks |
| `npm run validate` | Validate the built package |

`prepublishOnly` runs the checks and the build, so a broken package can never be published.

### 11. Testing

Besides the provided tests, use type-level tests with `expectTypeOf` where they fit. Check:

- Runtime behavior.
- Type inference and return types.
- That invalid arguments are compile-time errors.
- Nested schemas, where specified.
- The CLI output, against the Generated files blocks.
- That the packed package installs and works in a separate TypeScript project, through all three entry points.

### 12. Continuous integration

A GitHub Actions workflow runs on every push and pull request:

1. Install dependencies with `npm ci`.
2. Lint.
3. Type-check.
4. Run all tests.
5. Build.
6. Validate the built package and its type exports with publint and Are the Types Wrong?

### 13. Publishing

A separate GitHub Actions workflow publishes with npm Trusted Publishing over OIDC, never a long-lived npm token. It:

- Runs when a tag matching `v*` is pushed.
- Uses a supported Node.js version and npm CLI version.
- Has the `id-token: write` permission.
- Has dependency caching turned off.
- Checks that the Git tag matches the version in `package.json`.
- Runs every quality check, then builds and publishes to the public npm registry.

Never publish the package or push a release tag without my explicit permission. Document the manual steps I need to take on npmjs.com to register the package and set up Trusted Publishing.

### 14. Documentation

Make `README.md` from this doc: keep the intro, Example, Generated files and Mocking, and leave out Vitest Tests, Open questions and these Build instructions. Add:

- Installation, including the optional peer dependencies for mocks.
- Basic and advanced usage.
- API documentation for every public export, the mock entry and the CLI.
- The supported Zod versions.
- Local development, testing, and release and publishing.
- The license.

Every example must match the real implementation.

### 15. Architecture

- Keep the implementation small and focused.
- Prefer simple functions to classes, unless a class clearly helps, and composition to inheritance.
- Keep the public API small and deliberate.
- Avoid global mutable state, apart from the two exceptions above: the CLI hook and the Faker seed.
- Avoid needless runtime dependencies.
- Keep the package tree-shakable.
- Put developer experience and type safety first.
- No monorepo, and no needless architectural complexity.

### 16. Before you finish

- Make sure every test passes, the provided ones and your own.
- Make sure strict TypeScript compiles, lint passes and the build succeeds.
- Validate the package with publint and Are the Types Wrong?
- Inspect the output of `npm pack --dry-run`.
- Install the packed package in a separate temporary project and test it there, including the CLI and `zod-annotate/mock`.
- Check whether the name `zod-annotate` is free on npm, without claiming it or publishing.

Then give a short summary of:

1. What was built.
2. The architectural decisions made.
3. Any departures from this spec.
4. The results of every check.
5. The manual steps left before the first npm release.

Build the package and its tooling in the current repository; don’t stop at instructions or example code. Ask if anything is unclear.
