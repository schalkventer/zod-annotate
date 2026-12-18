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
