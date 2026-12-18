import { faker } from "@faker-js/faker";

/** Gets today's date, so a seeded mock gives the same dates on any day. */
type Generator = (today: Date) => unknown;

const COMPANY = "(company|business|organi[sz]ation|employer|firm|brand|vendor|supplier|manufacturer)";
const PRODUCT = "(product|item|article)";

/**
 * Field names, each with the Faker generator that fits it. A pattern is matched against the end of
 * the words of the parent key and the key together, so 'company name' covers both `companyName` and
 * `name` under `company`. The first match wins, so narrow patterns come before wide ones.
 */
const GENERATORS: readonly (readonly [pattern: string, generate: Generator])[] = [
  // phone and internet
  ["e ?mails?( address)?", () => faker.internet.email()],
  ["(phone|mobile|cell|telephone|tel|fax|whatsapp)( ?phone)?( (number|no|nr))?", phones],
  ["(user|login|screen|nick) ?name|login|handle", () => faker.internet.username()],
  ["pass ?(word|phrase)", () => faker.internet.password()],
  ["ip ?(v ?4)?( address)?", () => faker.internet.ipv4()],
  ["ip ?v ?6( address)?", () => faker.internet.ipv6()],
  ["mac( address)?", () => faker.internet.mac()],
  ["user ?agent", () => faker.internet.userAgent()],
  ["domain( ?name)?|host ?name", () => faker.internet.domainName()],
  ["avatar|(profile|user) (photo|picture|image|pic)", () => faker.image.avatar()],
  ["(avatar|photo|picture|image|thumbnail|logo|icon|banner|cover)( (url|src|uri|link))?", () => faker.image.url()],
  ["url|uri|web ?site|web ?page|home ?page|link|href", () => faker.internet.url()],
  ["slug", () => faker.lorem.slug()],
  ["emoji", () => faker.internet.emoji()],
  ["colou?r", () => faker.color.human()],

  // companies
  [`${COMPANY}( ?name)?`, () => faker.company.name()],
  ["catch ?phrase|slogan|tag ?line", () => faker.company.catchPhrase()],

  // people
  ["(first|given|fore) ?name", () => faker.person.firstName()],
  ["middle ?name", () => faker.person.middleName()],
  ["(last|family|sur) ?name", () => faker.person.lastName()],
  ["job ?title|occupation|profession|position", () => faker.person.jobTitle()],
  ["salutation|honorific", () => faker.person.prefix()],
  ["gender", () => faker.person.gender()],
  ["sex", () => faker.person.sex()],
  ["bio|biography|about( me)?", () => faker.person.bio()],
  ["age", () => faker.number.int({ min: 18, max: 80 })],
  ["birth ?(date|day)|date of birth|dob|born( (at|on))?", (today) => faker.date.birthdate({ refDate: today })],

  // addresses
  ["street( ?(address|line|name))?|address( line)?", () => faker.location.streetAddress()],
  ["apartment|apt|suite|flat", () => faker.location.secondaryAddress()],
  ["(city|town|suburb|municipality)( ?name)?", () => faker.location.city()],
  ["country ?(code|iso)", () => faker.location.countryCode()],
  ["(country|nation|nationality)( ?name)?", () => faker.location.country()],
  ["county", () => faker.location.county()],
  ["(state|province)( ?name)?", () => faker.location.state()],
  ["(zip|post|postal)( ?code)?", () => faker.location.zipCode()],
  ["lat|latitude", () => faker.location.latitude()],
  ["lng|lon|long|longitude", () => faker.location.longitude()],
  ["time ?zone|tz", () => faker.location.timeZone()],
  ["(preferred )?language", () => faker.location.language().name],

  // commerce
  [`${PRODUCT}( ?(name|title))?`, () => faker.commerce.productName()],
  [`${PRODUCT} description`, () => faker.commerce.productDescription()],
  ["department|category", () => faker.commerce.department()],
  ["material", () => faker.commerce.productMaterial()],
  ["isbn", () => faker.commerce.isbn()],
  ["price|cost|amount|(sub ?)?total|balance|fee|salary", () => faker.commerce.price()],
  ["currency ?symbol", () => faker.finance.currencySymbol()],
  ["currency( ?code)?", () => faker.finance.currencyCode()],
  ["quantity|qty|count|stock", () => faker.number.int({ min: 1, max: 100 })],
  ["(credit )?card (number|no)", () => faker.finance.creditCardNumber()],
  ["iban", () => faker.finance.iban()],
  ["bic|swift( code)?", () => faker.finance.bic()],
  ["account (number|no)", () => faker.finance.accountNumber()],

  // dates
  ["(due|end|expiry|expiration|delivery|renewal) ?(date|at|on|time)|(expires|ends)( (at|on))?|deadline", (today) => faker.date.future({ refDate: today })],
  ["month", () => faker.date.month()],
  ["week ?day", () => faker.date.weekday()],
  ["year", (today) => faker.date.past({ years: 20, refDate: today }).getFullYear()],
  // not any word that ends in 'date' or 'time', such as 'candidate', 'update' or 'runtime'
  ["(start|end|created?|updated|modified|published?|order|date)?(date|time|timestamp)|last ?update|.+ (at|on)", (today) => faker.date.past({ refDate: today })],

  // the widest last
  ["(full |display |legal |contact |profile |user )?name|(first |last )?author", () => faker.person.fullName()],
  ["u?uid|guid|id", () => [faker.string.uuid(), faker.number.int({ min: 1, max: 100_000 })]],
];

const MATCHERS = GENERATORS.map(([pattern, generate]) => [new RegExp(`(^| )(${pattern})$`), generate] as const);

/** Values that fit the name of a field, best first; empty when no name matches. */
export function valuesForName(key: string, parentKey: string, today: Date): unknown[] {
  const own = wordsOf(key);
  const parent = wordsOf(parentKey);
  // `name` under `user` is the name of a person, while `userName` is a username
  const name = own === "name" && /(^| )user$/.test(parent) ? own : `${parent} ${own}`.trim();
  const match = MATCHERS.find(([pattern]) => pattern.test(name));

  if (!match) return [];

  const value = match[1](today);

  return (Array.isArray(value) ? value : [value]).flatMap(formsOf);
}

/** `addresses` to `address` and `companies` to `company`, for the items of a list. */
export function singular(key: string): string {
  return key.replace(/ies$/i, "y").replace(/(ss|x|ch|sh)es$/i, "$1").replace(/([^s])s$/i, "$1");
}

/** `firstName`, `first_name` and `first-name` all give 'first name'; a number at the end, as in `address2`, is dropped. */
function wordsOf(key: string): string {
  return key
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .replace(/[^a-z\d]+/gi, " ")
    .replace(/(?<!v) ?\d+ ?$/i, "")
    .trim()
    .toLowerCase();
}

function phones(): string[] {
  return [faker.phone.number(), faker.phone.number({ style: "international" })];
}

/** The other ways a schema may ask for the same value, such as a date as an ISO string. */
function formsOf(value: unknown): unknown[] {
  if (value instanceof Date) {
    const iso = value.toISOString();

    return [value, iso, iso.slice(0, 10), iso.slice(11, 19), value.getTime()];
  }

  if (typeof value === "number") return [value, Math.round(value), String(value)];

  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return [value, Number(value), Math.round(Number(value))];
  }

  return [value];
}
