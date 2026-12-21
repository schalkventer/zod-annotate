import { z } from "zod";

/** A value as indented JSON. What JSON has no form for is written as the closest thing it has, such as a string for a bigint. */
export function printJson(value: unknown): string {
  const toJson = (_key: string, child: unknown) => {
    if (typeof child === "bigint") return String(child);

    return child instanceof Map || child instanceof Set ? [...child] : child;
  };

  return JSON.stringify(value, toJson, 2) ?? "null";
}

/** Writes a Zod schema back as the code that makes it, as far as Zod tells what it was made of. */
export function printSchema(schema: z.core.$ZodType, parents: readonly unknown[] = []): string {
  if (parents.includes(schema)) return "/* recursive */";

  const print = (inner: z.core.$ZodType) => printSchema(inner, [...parents, schema]);

  if (schema instanceof z.ZodOptional) return `${print(schema.unwrap())}.optional()`;
  if (schema instanceof z.ZodExactOptional) return `${print(schema.unwrap())}.exactOptional()`;
  if (schema instanceof z.ZodNullable) return `${print(schema.unwrap())}.nullable()`;
  if (schema instanceof z.ZodNonOptional) return `${print(schema.unwrap())}.nonoptional()`;
  if (schema instanceof z.ZodReadonly) return `${print(schema.unwrap())}.readonly()`;
  if (schema instanceof z.ZodDefault) return `${print(schema.unwrap())}.default(${printValue(schema.def.defaultValue)})`;
  if (schema instanceof z.ZodPrefault) return `${print(schema.unwrap())}.prefault(${printValue(schema.def.defaultValue)})`;
  if (schema instanceof z.ZodCatch) return `${print(schema.unwrap())}.catch(/* ... */)`;

  if (schema instanceof z.ZodString || schema instanceof z.ZodStringFormat) return printString(schema);
  if (schema instanceof z.ZodNumber) return printNumber(schema);
  if (schema instanceof z.ZodDate) return printDate(schema);

  if (schema instanceof z.ZodEnum) return `z.enum(${printEnum(schema.def.entries)})`;

  if (schema instanceof z.ZodLiteral) {
    const values = schema.def.values.map(printValue);

    return `z.literal(${values.length === 1 ? values[0] : printList("[", values, "]")})`;
  }

  if (schema instanceof z.ZodDiscriminatedUnion) {
    return `z.discriminatedUnion(${printValue(schema.def.discriminator)}, ${printList("[", schema.options.map(print), "]")})`;
  }

  if (schema instanceof z.ZodXor) return `z.xor(${printList("[", schema.options.map(print), "]")})`;
  if (schema instanceof z.ZodUnion) return `z.union(${printList("[", schema.options.map(print), "]")})`;
  if (schema instanceof z.ZodIntersection) return `z.intersection(${print(schema.def.left)}, ${print(schema.def.right)})`;

  if (schema instanceof z.ZodArray) {
    // only the length matters here, so the items are left out of the JSON schema
    const { minItems, maxItems } = jsonSchemaOf(schema.clone({ ...schema.def, element: z.any() }));

    return `z.array(${print(schema.element)})${printLength(minItems, maxItems)}`;
  }

  if (schema instanceof z.ZodTuple) {
    const items = `[${schema.def.items.map(print).join(", ")}]`;

    return schema.def.rest ? `z.tuple(${items}, ${print(schema.def.rest)})` : `z.tuple(${items})`;
  }

  if (schema instanceof z.ZodObject) return printObject(schema, print);

  if (schema instanceof z.ZodRecord) {
    const kind = schema.def.partial ? "partialRecord" : schema.def.mode === "loose" ? "looseRecord" : "record";

    return `z.${kind}(${print(schema.keyType)}, ${print(schema.valueType)})`;
  }

  if (schema instanceof z.ZodMap) return `z.map(${print(schema.keyType)}, ${print(schema.valueType)})`;
  if (schema instanceof z.ZodSet) return `z.set(${print(schema.def.valueType)})`;
  if (schema instanceof z.ZodPromise) return `z.promise(${print(schema.unwrap())})`;
  if (schema instanceof z.ZodLazy) return `z.lazy(() => ${print(schema.unwrap())})`;
  if (schema instanceof z.ZodCodec) return `z.codec(${print(schema.def.in)}, ${print(schema.def.out)}, /* ... */)`;

  if (schema instanceof z.ZodPipe) {
    if (schema.def.out instanceof z.ZodTransform) return `${print(schema.def.in)}.transform(/* ... */)`;
    if (schema.def.in instanceof z.ZodTransform) return `z.preprocess(/* ... */, ${print(schema.def.out)})`;

    return `${print(schema.def.in)}.pipe(${print(schema.def.out)})`;
  }

  // what is left either takes no arguments, such as z.boolean(), or holds code that can't be printed
  const name = typeOf(schema).replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase());
  const hasArguments = ["custom", "function", "templateLiteral", "transform", "success"].includes(name);

  return `${printCall(schema, name)}(${hasArguments ? "/* ... */" : ""})`;
}

function printCall(schema: z.core.$ZodType, name: string): string {
  const isCoerced = schema instanceof z.ZodType && "coerce" in schema.def && schema.def.coerce === true;

  return isCoerced ? `z.coerce.${name}` : `z.${name}`;
}

function typeOf(schema: z.core.$ZodType): string {
  return schema instanceof z.ZodType ? schema.def.type : "custom";
}

/** The formats whose name in Zod is not the name of the function that makes them. */
const FORMATS: Readonly<Record<string, string>> = {
  datetime: "iso.datetime",
  date: "iso.date",
  time: "iso.time",
  duration: "iso.duration",
  safeint: "int",
  currency_code: "currencyCode",
};

/** The formats Zod makes with z.stringFormat() itself; any other one is the user's own. */
const BUILT_IN_CUSTOM_FORMATS = ["hostname", "hex", "currency_code"];

function printString(schema: z.ZodString | z.ZodStringFormat): string {
  const { minLength, maxLength, pattern, allOf = [] } = jsonSchemaOf(schema);
  const start = schema instanceof z.ZodStringFormat ? `z.${printStart(schema)}` : `${printCall(schema, "string")}()`;

  // formats added as a check, as in z.string().email()
  const formats = (schema.def.checks ?? []).flatMap((check) => (check instanceof z.ZodStringFormat ? [check.def] : []));

  // a format has a pattern of its own, which its name already says
  const ownPatterns = [
    schema instanceof z.ZodStringFormat ? jsonSchemaOf(schema.clone({ ...schema.def, checks: [] })).pattern : undefined,
    ...formats.map((def) => def.pattern?.source),
  ];
  const patterns = [pattern, ...allOf.map((part) => part.pattern)].flatMap((source) =>
    source === undefined || ownPatterns.includes(source) ? [] : [`.regex(/${source}/)`],
  );

  return [start, ...formats.map((def) => `.${printFormat(def).replace(/^iso\./, "")}`), printLength(minLength, maxLength), ...patterns].join("");
}

function printStart(schema: z.ZodStringFormat): string {
  const { format } = schema.def;

  if (!(schema instanceof z.ZodCustomStringFormat) || BUILT_IN_CUSTOM_FORMATS.includes(format)) return printFormat(schema.def);

  const [, algorithm, encoding] = /^(md5|sha1|sha256|sha384|sha512)_(hex|base64|base64url)$/.exec(format) ?? [];

  if (!algorithm) return `stringFormat(${printValue(format)}, /* ... */)`;

  return `hash(${printValue(algorithm)}${encoding === "hex" ? "" : `, { enc: ${printValue(encoding)} }`})`;
}

function printFormat(def: z.core.$ZodStringFormatDef): string {
  if (def.format === "uuid" && "version" in def && typeof def.version === "string") return `uuid${def.version}()`;

  return `${FORMATS[def.format] ?? def.format}()`;
}

function printNumber(schema: z.ZodNumber): string {
  const { minimum, maximum, exclusiveMinimum, exclusiveMaximum, multipleOf } = jsonSchemaOf(schema);
  const format = formatOf(schema);
  const isInt = (schema.def.checks ?? []).some((check) => check instanceof z.ZodNumber && formatOf(check) === "safeint");

  // an integer format has limits of its own, which its name already says
  const own = jsonSchemaOf(schema.clone({ ...schema.def, checks: [] }));
  const ownLimits = [own.minimum, own.maximum, ...(isInt ? [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER] : [])];

  return [
    format ? `z.${FORMATS[format] ?? format}()` : `${printCall(schema, "number")}()`,
    isInt ? ".int()" : "",
    minimum === undefined || ownLimits.includes(minimum) ? "" : `.min(${minimum})`,
    exclusiveMinimum === undefined ? "" : exclusiveMinimum === 0 ? ".positive()" : `.gt(${exclusiveMinimum})`,
    maximum === undefined || ownLimits.includes(maximum) ? "" : `.max(${maximum})`,
    exclusiveMaximum === undefined ? "" : exclusiveMaximum === 0 ? ".negative()" : `.lt(${exclusiveMaximum})`,
    multipleOf === undefined ? "" : `.multipleOf(${multipleOf})`,
  ].join("");
}

function formatOf({ def }: z.ZodNumber): string | undefined {
  return "format" in def && typeof def.format === "string" ? def.format : undefined;
}

function printDate(schema: z.ZodDate): string {
  const min = schema.minDate ? `.min(${printValue(schema.minDate)})` : "";
  const max = schema.maxDate ? `.max(${printValue(schema.maxDate)})` : "";

  return `${printCall(schema, "date")}()${min}${max}`;
}

function printObject(schema: z.ZodObject, print: (inner: z.core.$ZodType) => string): string {
  const { catchall, shape } = schema.def;
  const fields = Object.entries(shape).map(([key, child]) => `${printKey(key)}: ${print(child)},`);
  const kind =
    catchall instanceof z.ZodNever ? "strictObject" : catchall instanceof z.ZodUnknown ? "looseObject" : "object";
  const rest = catchall && kind === "object" ? `.catchall(${print(catchall)})` : "";

  return `z.${kind}(${printLines("{", fields, "}")})${rest}`;
}

function printEnum(entries: z.core.util.EnumLike): string {
  // a TypeScript enum with numbers also maps each number back to its name
  const numbers = Object.values(entries).filter((value) => typeof value === "number");
  const names = Object.keys(entries).filter((key) => !numbers.includes(Number(key)));

  return names.every((name) => entries[name] === name)
    ? printList("[", names.map(printValue), "]")
    : printList("{", names.map((name) => `${printKey(name)}: ${printValue(entries[name])}`), "}");
}

function printLength(min: number | undefined, max: number | undefined): string {
  if (min !== undefined && min === max) return `.length(${min})`;

  return `${min === undefined ? "" : `.min(${min})`}${max === undefined ? "" : `.max(${max})`}`;
}

const MOST_OPTIONS = 7;

/** Options one per line; of a long list only the first few, then how many are left out. */
function printList(open: string, options: readonly string[], close: string): string {
  const isLong = options.length > MOST_OPTIONS;
  const shown = options.slice(0, isLong ? MOST_OPTIONS - 1 : undefined).map((option) => `${option},`);
  const rest = isLong ? [`// +${options.length - shown.length} more...`] : [];

  return printLines(open, [...shown, ...rest], close);
}

function printLines(open: string, lines: readonly string[], close: string): string {
  if (lines.length === 0) return open + close;

  return [open, ...lines.map((line) => `  ${line.replaceAll("\n", "\n  ")}`), close].join("\n");
}

function printKey(key: string): string {
  return /^[a-z_$][\w$]*$/i.test(key) ? key : printValue(key);
}

function printValue(value: unknown): string {
  if (typeof value === "string") {
    return `'${JSON.stringify(value).slice(1, -1).replaceAll('\\"', '"').replaceAll("'", "\\'")}'`;
  }

  if (typeof value === "bigint") return `${value}n`;
  if (value === undefined || value === null || typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof Date) return `new Date('${value.toISOString()}')`;

  if (Array.isArray(value)) return `[${value.map(printValue).join(", ")}]`;

  if (typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const fields = Object.entries(value).map(([key, child]) => `${printKey(key)}: ${printValue(child)}`);

    return fields.length > 0 ? `{ ${fields.join(", ")} }` : "{}";
  }

  return "/* ... */";
}

/** Zod only tells the limits set by checks such as .min() and .regex() through the JSON schema. */
function jsonSchemaOf(schema: z.core.$ZodType): z.core.JSONSchema.BaseSchema {
  return z.toJSONSchema(schema, { unrepresentable: "any", io: "input" });
}
