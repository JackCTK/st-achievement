/**
 * Keeps the Android response models (ctk-apps Models.kt) in step with the API's
 * protobuf schemas (src/proto/*.proto).
 *
 *   bun scripts/check-android-models.ts [path/to/Models.kt]          # check
 *   bun scripts/check-android-models.ts [path/to/Models.kt] --write  # fix
 *
 * For every `@Serializable data class X(...)` whose name equals a proto message:
 *  - each constructor property exists in the message and carries the same
 *    `@ProtoNumber(n)` (kotlinx protobuf numbers fields by annotation, not name);
 *  - the Kotlin type fits the proto type (Int/Long <-> int32, Double <-> double,
 *    List <-> repeated, nested class <-> nested message);
 *  - EVERY property has a default (proto3 omits default values on the wire and
 *    kotlinx throws MissingFieldException for a missing property without one);
 *  - `List<Int>`/`List<Double>` are `@ProtoPacked` (protobufjs packs proto3
 *    repeated scalars).
 * `--write` inserts/fixes the annotations and adds missing defaults. Nullability
 * mismatches are only warnings. Exits 1 when check mode finds errors.
 *
 * Reads another repository, so it is a developer tool, not part of `bun test`.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import protobuf from "protobufjs";

const args = process.argv.slice(2);
const write = args.includes("--write");
const modelsPath =
  args.find((a) => !a.startsWith("--")) ??
  "C:/Coding/ctk-apps/app/src/main/java/cc/ctkplayground/steamtracker/data/Models.kt";

// ---------- proto side ----------

const PROTO_DIR = new URL("../src/proto/", import.meta.url);
const root = new protobuf.Root();
for (const file of readdirSync(PROTO_DIR).filter((f) => f.endsWith(".proto")).sort()) {
  protobuf.parse(readFileSync(new URL(file, PROTO_DIR), "utf8"), root);
}
root.resolveAll();

const messages = new Map<string, protobuf.Type>();
const duplicateNames: string[] = [];
(function collect(ns: protobuf.NamespaceBase) {
  for (const nested of ns.nestedArray) {
    if (nested instanceof protobuf.Type) {
      if (messages.has(nested.name)) duplicateNames.push(nested.name);
      messages.set(nested.name, nested);
    }
    if ("nestedArray" in nested) collect(nested as protobuf.NamespaceBase);
  }
})(root);

// ---------- Kotlin side ----------

type Annotation = { name: string; args: string };
type Param = {
  start: number;
  end: number;
  raw: string;
  annotations: Annotation[];
  name: string;
  type: string;
  defaultValue: string | null;
};
type KClass = { name: string; params: Param[] };

function matchingParen(src: string, open: number): number {
  let depth = 0;
  let inString = false;
  for (let i = open; i < src.length; i++) {
    const c = src[i]!;
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return i;
  }
  throw new Error("Unbalanced parentheses");
}

function splitTopLevel(body: string, base: number): Array<{ start: number; end: number; text: string }> {
  const parts: Array<{ start: number; end: number; text: string }> = [];
  let depth = 0;
  let inString = false;
  let from = 0;
  for (let i = 0; i <= body.length; i++) {
    const c = body[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === "(" || c === "<" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === ">" || c === "]" || c === "}") depth--;
    if ((c === "," && depth === 0) || i === body.length) {
      const text = body.slice(from, i);
      if (text.trim()) parts.push({ start: base + from, end: base + i, text });
      from = i + 1;
    }
  }
  return parts;
}

function parseParam(part: { start: number; end: number; text: string }): Param {
  let rest = part.text.trim();
  const annotations: Annotation[] = [];
  for (;;) {
    const m = /^@(\w+)/.exec(rest);
    if (!m) break;
    let end = m[0].length;
    let args = "";
    if (rest[end] === "(") {
      const close = matchingParen(rest, end);
      args = rest.slice(end + 1, close);
      end = close + 1;
    }
    annotations.push({ name: m[1]!, args });
    rest = rest.slice(end).trimStart();
  }
  const decl = /^(?:val|var)\s+(\w+)\s*:\s*/.exec(rest);
  if (!decl) throw new Error(`Cannot parse constructor parameter: ${part.text.trim()}`);
  rest = rest.slice(decl[0].length);
  // The type ends at the first top-level "=".
  let depth = 0;
  let eq = -1;
  for (let i = 0; i < rest.length; i++) {
    const c = rest[i];
    if (c === "<" || c === "(") depth++;
    else if (c === ">" || c === ")") depth--;
    else if (c === "=" && depth === 0) {
      eq = i;
      break;
    }
  }
  const type = (eq === -1 ? rest : rest.slice(0, eq)).trim();
  const defaultValue = eq === -1 ? null : rest.slice(eq + 1).trim();
  return { ...part, raw: part.text, annotations, name: decl[1]!, type, defaultValue };
}

function parseKotlin(src: string): KClass[] {
  const classes: KClass[] = [];
  const header = /@Serializable\s+data class (\w+)\s*\(/g;
  for (let m = header.exec(src); m; m = header.exec(src)) {
    const open = m.index + m[0].length - 1;
    const close = matchingParen(src, open);
    const params = splitTopLevel(src.slice(open + 1, close), open + 1).map(parseParam);
    classes.push({ name: m[1]!, params });
  }
  return classes;
}

type KType = { base: string; nullable: boolean; list: boolean };

function kotlinType(type: string): KType {
  let t = type.trim();
  const nullable = t.endsWith("?");
  if (nullable) t = t.slice(0, -1);
  const list = /^List<.*>$/.test(t);
  if (list) t = t.slice(5, -1).trim().replace(/\?$/, "");
  return { base: t, nullable, list };
}

const INTEGERS = new Set(["int32", "uint32", "sint32", "fixed32", "sfixed32", "int64", "uint64", "sint64", "fixed64", "sfixed64"]);
const PACKABLE_KOTLIN = new Set(["Int", "Long", "Double", "Boolean"]);

function compatible(k: KType, field: protobuf.Field, hasCustomSerializer: boolean): boolean {
  if (k.list !== field.repeated) return false;
  switch (k.base) {
    case "Int":
    case "Long":
      return INTEGERS.has(field.type);
    case "Double":
      return field.type === "double" || field.type === "float";
    case "String":
      return field.type === "string";
    case "Boolean":
      return field.type === "bool";
    case "JsonElement":
      return hasCustomSerializer && field.type === "double";
    default:
      return field.resolvedType instanceof protobuf.Type && field.resolvedType.name === k.base;
  }
}

function defaultFor(k: KType): string {
  if (k.nullable) return "null";
  if (k.list) return "emptyList()";
  switch (k.base) {
    case "Int":
    case "Long":
      return "0";
    case "Double":
      return "0.0";
    case "String":
      return '""';
    case "Boolean":
      return "false";
    default:
      return `${k.base}()`;
  }
}

// ---------- check / write ----------

const original = readFileSync(modelsPath, "utf8");
const classes = parseKotlin(original);
const errors: string[] = [];
const warnings: string[] = [];
const edits: Array<{ start: number; end: number; text: string }> = [];
const matched = new Set<string>();

for (const klass of classes) {
  const message = messages.get(klass.name);
  if (!message) continue;
  matched.add(klass.name);

  for (const param of klass.params) {
    const where = `${klass.name}.${param.name}`;
    const field = message.fields[param.name];
    if (!field) {
      errors.push(`${where}: no such field in ${message.fullName}`);
      continue;
    }
    const k = kotlinType(param.type);
    const custom = param.annotations.some((a) => a.name === "Serializable" && a.args.includes("with"));
    if (!compatible(k, field, custom)) {
      errors.push(
        `${where}: Kotlin ${param.type}${custom ? " (custom serializer)" : ""} does not fit proto ${field.repeated ? "repeated " : ""}${field.type}`,
      );
    }

    const number = param.annotations.find((a) => a.name === "ProtoNumber");
    const wantsPacked = field.repeated && PACKABLE_KOTLIN.has(k.base);
    const packed = param.annotations.some((a) => a.name === "ProtoPacked");
    const needsDefault = param.defaultValue === null;
    const numberOk = number !== undefined && Number(number.args) === field.id;
    const packedOk = wantsPacked === packed;

    if (!numberOk) errors.push(`${where}: @ProtoNumber should be ${field.id}${number ? ` (is ${number.args})` : " (missing)"}`);
    if (!packedOk) errors.push(`${where}: ${wantsPacked ? "missing @ProtoPacked" : "unexpected @ProtoPacked"}`);
    if (needsDefault) errors.push(`${where}: no default value`);

    const optional = Boolean(field.options?.proto3_optional);
    const isMessage = field.resolvedType instanceof protobuf.Type;
    if (!field.repeated && !isMessage) {
      if (optional && !k.nullable) warnings.push(`${where}: proto is optional but Kotlin ${param.type} is not nullable`);
      if (!optional && k.nullable) warnings.push(`${where}: Kotlin ${param.type} is nullable but proto field is not optional (absent decodes as null)`);
    }

    if (write && (!numberOk || !packedOk || needsDefault)) {
      const leading = /^\s*/.exec(param.raw)![0];
      let body = param.raw
        .trim()
        .replace(/@ProtoNumber\(\s*\d+\s*\)\s*/g, "")
        .replace(/@ProtoPacked\s*/g, "");
      if (needsDefault) body = `${body} = ${defaultFor(k)}`;
      const prefix = `@ProtoNumber(${field.id}) ${wantsPacked ? "@ProtoPacked " : ""}`;
      edits.push({ start: param.start, end: param.end, text: `${leading}${prefix}${body}` });
    }
  }
}

const requiredHeader: Array<[string, string]> = [
  ["@file:OptIn(ExperimentalSerializationApi::class)", "missing `@file:OptIn(ExperimentalSerializationApi::class)` (ProtoNumber/ProtoPacked are experimental)"],
  ["import kotlinx.serialization.ExperimentalSerializationApi", "missing import kotlinx.serialization.ExperimentalSerializationApi"],
  ["import kotlinx.serialization.protobuf.ProtoNumber", "missing import kotlinx.serialization.protobuf.ProtoNumber"],
  ["import kotlinx.serialization.protobuf.ProtoPacked", "missing import kotlinx.serialization.protobuf.ProtoPacked"],
];
const headerMissing = requiredHeader.filter(([needle]) => !original.includes(needle));
for (const [, message] of headerMissing) errors.push(`file: ${message}`);

if (write) {
  let out = original;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    out = out.slice(0, edit.start) + edit.text + out.slice(edit.end);
  }
  if (headerMissing.some(([n]) => n.startsWith("@file:"))) {
    out = `@file:OptIn(ExperimentalSerializationApi::class)\n\n${out}`;
  }
  const imports = headerMissing.map(([n]) => n).filter((n) => n.startsWith("import "));
  if (imports.length) {
    const first = out.search(/^import /m);
    out = out.slice(0, first) + imports.join("\n") + "\n" + out.slice(first);
  }
  if (out !== original) writeFileSync(modelsPath, out);
  console.log(`--write: updated ${edits.length} parameter(s)${out !== original ? "" : " (no changes)"}.`);
}

// ---------- report ----------

const kotlinOnly = classes.map((c) => c.name).filter((n) => !matched.has(n));
const protoOnly = [...messages.keys()].filter((n) => !matched.has(n));
const protoFieldsNotInKotlin: string[] = [];
for (const klass of classes) {
  const message = messages.get(klass.name);
  if (!message) continue;
  for (const field of message.fieldsArray) {
    if (!klass.params.some((p) => p.name === field.name)) protoFieldsNotInKotlin.push(`${klass.name}.${field.name}`);
  }
}

console.log(`\nChecked ${matched.size} class(es) against ${messages.size} message(s) in ${modelsPath}`);
if (duplicateNames.length) console.log(`Duplicate message names across packages: ${[...new Set(duplicateNames)].join(", ")}`);
console.log(`\nKotlin classes with no message (JSON-only request bodies etc.): ${kotlinOnly.join(", ") || "none"}`);
console.log(`\nProto messages with no Kotlin class: ${protoOnly.join(", ") || "none"}`);
console.log(`\nProto fields the Kotlin class does not declare (skipped when decoding): ${protoFieldsNotInKotlin.join(", ") || "none"}`);
if (warnings.length) console.log(`\nWarnings (${warnings.length}):\n  ${warnings.join("\n  ")}`);

if (errors.length && !write) {
  console.log(`\nERRORS (${errors.length}):\n  ${errors.join("\n  ")}`);
  process.exit(1);
}
console.log(write ? "\nDone. Re-run without --write to verify." : "\nOK: Android models match the protobuf schemas.");
