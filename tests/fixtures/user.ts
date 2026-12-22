import { z } from "zod";
import { annotate, type AnnotationId, type AnnotationVariant } from "zod-annotate";

const IDS = [
    'f0cbb3e5-7ca2-46c1-b272-a9343ad52106',
    'f3cfebeb-a9d4-4be4-9ca8-93a47bebbc0d',
    '86ac8923-a838-4b53-bd93-399f280d7bb1',
    'f760e502-55d9-47ea-8251-6e61e051776a',
    '34423fd6-b402-48ab-b659-c926a6ca23a4',
    '678459bb-8d2e-4eb3-9b28-e1a24540bfa2',
    'fec42bac-1f32-4df2-bc15-23c8f86366d2',
    '33bdbf18-2cdf-4110-8746-4967412a648d',
    '2e0b1a9a-8104-4398-a130-e0f1c668ec5f',
    '78bb2aab-4779-4817-b86b-9747aa4472d6',
    'cb5e757f-e90c-4b3c-aeab-aae56db9b86e',
    '860da05f-e49a-4942-a3db-423dccb41e41',
    '771886dc-98f9-4def-8ded-53768c7bca92',
    '3349e102-755f-4250-aab8-a45cfb1941a5',
    '77f08b31-7645-4f47-a156-46e024203d0b',
    '08314ad0-1334-4bb1-8952-23815806ff22',
    '858490a5-51b9-483f-a26c-f421bb409c42',
    '9d66e351-001d-4066-ab42-6ee7479d8158',
    'd7b25d19-11d9-461b-a966-4fce11addf4e',
    'd13fa192-e343-444d-aa07-48d2bd930831',
] as const

const User = z.object({
  id: z.enum(IDS),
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

    // optional: whether every option of a z.enum() gets an id of its own, such as 'user.segment.ex5y6'; true by default.
    // Turned off here, since the options are codes with no text to show for them
    enums: false,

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

const SEGMENTS = {
    'f0cbb3e5-7ca2-46c1-b272-a9343ad52106': 'ex5y6',
    'f3cfebeb-a9d4-4be4-9ca8-93a47bebbc0d': '8r6ph',
    '86ac8923-a838-4b53-bd93-399f280d7bb1': 'z2aqp',
    'f760e502-55d9-47ea-8251-6e61e051776a': 'mlwg9',
    '34423fd6-b402-48ab-b659-c926a6ca23a4': 'pcg2p',
    '678459bb-8d2e-4eb3-9b28-e1a24540bfa2': '88ftz',
    'fec42bac-1f32-4df2-bc15-23c8f86366d2': 'a5f9v',
    '33bdbf18-2cdf-4110-8746-4967412a648d': 'y6d1z',
    '2e0b1a9a-8104-4398-a130-e0f1c668ec5f': '51c4m',
    '78bb2aab-4779-4817-b86b-9747aa4472d6': 'zx7q9',
    'cb5e757f-e90c-4b3c-aeab-aae56db9b86e': 'q4x5n',
    '860da05f-e49a-4942-a3db-423dccb41e41': '9dl4r',
    '771886dc-98f9-4def-8ded-53768c7bca92': '8r6ph',
    '3349e102-755f-4250-aab8-a45cfb1941a5': 'ex5y6',
    '77f08b31-7645-4f47-a156-46e024203d0b': 'mlwg9',
    '08314ad0-1334-4bb1-8952-23815806ff22': 'a5f9v',
    '858490a5-51b9-483f-a26c-f421bb409c42': 'zx7q9',
    '9d66e351-001d-4066-ab42-6ee7479d8158': '88ftz',
    'd7b25d19-11d9-461b-a966-4fce11addf4e': '51c4m',
    'd13fa192-e343-444d-aa07-48d2bd930831': '9dl4r',
} as const

const PROFILES = {
    'f0cbb3e5-7ca2-46c1-b272-a9343ad52106': null,
    'f3cfebeb-a9d4-4be4-9ca8-93a47bebbc0d': null,
    '86ac8923-a838-4b53-bd93-399f280d7bb1': null,
    'f760e502-55d9-47ea-8251-6e61e051776a': null,
    '34423fd6-b402-48ab-b659-c926a6ca23a4': null,
    '771886dc-98f9-4def-8ded-53768c7bca92': null,
    '3349e102-755f-4250-aab8-a45cfb1941a5': null,
    '77f08b31-7645-4f47-a156-46e024203d0b': null,
    '08314ad0-1334-4bb1-8952-23815806ff22': null,
    '858490a5-51b9-483f-a26c-f421bb409c42': null,
    '9d66e351-001d-4066-ab42-6ee7479d8158': null,
    'd7b25d19-11d9-461b-a966-4fce11addf4e': null,
    'd13fa192-e343-444d-aa07-48d2bd930831': null,
    'fec42bac-1f32-4df2-bc15-23c8f86366d2': null,
    '33bdbf18-2cdf-4110-8746-4967412a648d': null,
    '2e0b1a9a-8104-4398-a130-e0f1c668ec5f': null,

    '678459bb-8d2e-4eb3-9b28-e1a24540bfa2': {
        name: 'Thabo Mokoena',
        email: 'thabo.mokoena@example.com',
        age: 41,
        address: { city: 'Johannesburg', country: 'South Africa' },
    },

    '78bb2aab-4779-4817-b86b-9747aa4472d6': {
        name: 'Ingrid Solberg',
        email: 'ingrid.solberg@example.com',
        age: 29,
        address: { city: 'Bergen', country: 'Norway' },
    },

    'cb5e757f-e90c-4b3c-aeab-aae56db9b86e': {
        name: 'Mateo Rivas',
        email: 'mateo.rivas@example.com',
        age: 52,
        address: { city: 'Valparaíso', country: 'Chile' },
    },

    '860da05f-e49a-4942-a3db-423dccb41e41': {
        name: 'Priya Raman',
        email: 'priya.raman@example.com',
        age: 36,
        address: { city: 'Chennai', country: 'India' },
    },

}

// optional: sets the values ahead of time, by user id, so getValue takes a user id as data instead of the whole user;
// returns nothing, like defineMeta; setValue can't be called on an annotation that uses defineValues: it throws;
// runs the schema on every user straight away, and throws with the user id and the field if one doesn't fit or is missing
annotation.defineValues({
  // always the field called id, as a list: the schema needs one, or defineValues throws
  id: IDS,
  // every other field: a value per id in that list
  segment: SEGMENTS,
  profile: PROFILES,
})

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
// the full schema, with variant: z.null().optional() added to its root, which tells it apart from its variants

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

annotation.getValue({ data: '78bb2aab-4779-4817-b86b-9747aa4472d6', id: 'user.profile.name' });
// get value for specific identifier: 'Ingrid Solberg'

annotation.getValue({ data: 'f760e502-55d9-47ea-8251-6e61e051776a', id: 'user.profile.name', strict: false });
// the profile of this user is null: with strict: false it doesn't throw, it gives null, and so does any parent above
// the id that is null or undefined, with or without defineValues; by default (strict: true) it throws

annotation.getValue('f760e502-55d9-47ea-8251-6e61e051776a')
// with no id, the whole user: { id: 'f760e502-...', segment: 'mlwg9', profile: null }; a plain string is shorthand for { data }

annotation.getValue();
// with no arguments, every user as an array, in the order of IDS: [{ id: 'f0cbb3e5-...', segment: 'ex5y6', profile: null }, ...];
// only with defineValues, since there are no users to list without it

// without defineValues, the data is passed in on every call, and setValue can be used
const withoutValues = annotate({
    schema: User,
    meta: z.object({ title: z.string() }),
    namespace: 'user',
    enums: false,
})

withoutValues.defineMeta({ title: TITLES })

// any value of the schema, such as one from your API
const user: z.infer<typeof User> = {
    id: IDS[0],
    segment: 'ex5y6',
    profile: {
        name: 'Ana Dlamini',
        email: 'ana@example.com',
        age: 34,
        address: { city: 'Cape Town', country: 'South Africa' },
    },
};

const userWithoutProfile: z.infer<typeof User> = { ...user, profile: null };

withoutValues.getValue({ data: user, id: 'user.profile.name' });
// 'Ana Dlamini'

withoutValues.getValue({ data: userWithoutProfile, id: 'user.profile.address.city', strict: false });
// doesn't throw, it gives null: profile is null, two levels above city

withoutValues.setValue({ data: user, id: 'user.profile.email', value: 'info@gmail.com' });
// returns new object; value can also be a function that gets the current value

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

withVariants.variant('email-only').getValue({ data: '678459bb-8d2e-4eb3-9b28-e1a24540bfa2', id: 'user.profile.email' });
// 'thabo.mokoena@example.com': the same as on the base annotation, for an id the variant picks; setValue can't be called here either,
// since the values are defined ahead of time

withVariants.getVariant();
// meta of every variant as array: [{ id: 'email-only', title: 'Email only', description: '...' }]

withVariants.getVariant('email-only');
// meta of one variant: { id: 'email-only', title: 'Email only', description: '...' }

withVariants.variant();
// every variant by its name, each the same as variant(name): { 'email-only': { getMeta, getSchema, getValue, setValue } }

withVariants.variant('email-only').getSchema();
// the variant schema: only id and profile.email, with profile still nullable,
// and the name of the variant at its root, as variant: z.literal('email-only')

withVariants.getUnion();
// one z.discriminatedUnion() of every variant schema, told apart by variant, such as 'email-only'

withVariants.getUnion({ base: true });
// optional base: true adds the full schema first, for a value whose variant is null or left out

withVariants.getRecord();
// one z.object() with the name of every variant as key and its schema as value: { 'email-only': ... },
// so the value under 'email-only' holds variant: 'email-only' too

withVariants.getRecord({ base: true });
// optional base: true adds the full schema first, under 'user', the namespace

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
