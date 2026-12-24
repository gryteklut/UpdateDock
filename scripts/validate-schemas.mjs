#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function load(rel) {
  return JSON.parse(readFileSync(join(root, rel), "utf8"));
}

function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exitCode = 1;
  } else {
    console.log("OK:", msg);
  }
}

function typeOf(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function validate(schema, data, path = "$") {
  if (schema.const !== undefined && data !== schema.const) {
    throw new Error(`${path} expected const ${schema.const}`);
  }
  if (schema.enum && !schema.enum.includes(data)) {
    throw new Error(`${path} expected one of ${schema.enum.join(", ")}`);
  }
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    const actual = typeOf(data);
    const ok = types.some((t) => (t === "integer" ? actual === "number" && Number.isInteger(data) : t === actual));
    if (!ok) throw new Error(`${path} expected ${types.join("|")}, got ${actual}`);
  }
  if (typeof data === "string") {
    if (schema.minLength && data.length < schema.minLength) throw new Error(`${path} too short`);
    if (schema.maxLength && data.length > schema.maxLength) throw new Error(`${path} too long`);
    if (schema.pattern && !new RegExp(schema.pattern).test(data)) throw new Error(`${path} pattern mismatch`);
  }
  if (typeof data === "number") {
    if (schema.minimum !== undefined && data < schema.minimum) throw new Error(`${path} < minimum`);
    if (schema.maximum !== undefined && data > schema.maximum) throw new Error(`${path} > maximum`);
  }
  if (Array.isArray(data) && schema.items) {
    data.forEach((item, i) => validate(schema.items, item, `${path}[${i}]`));
  }
  if (data && typeof data === "object" && !Array.isArray(data) && schema.properties) {
    for (const key of schema.required ?? []) {
      if (!(key in data)) throw new Error(`${path} missing ${key}`);
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(data)) {
        if (!(key in schema.properties) && !(schema.$defs && key in schema.$defs)) {
          // additionalProperties false only applies to declared properties
          if (!(key in schema.properties)) throw new Error(`${path} unexpected ${key}`);
        }
      }
    }
    for (const [key, sub] of Object.entries(schema.properties)) {
      if (key in data) {
        const resolved = sub.$ref ? schema.$defs?.[sub.$ref.split("/").pop()] : sub;
        validate(resolved ?? sub, data[key], `${path}.${key}`);
      }
    }
  }
}

const configSchema = load("worker/config.schema.json");
const stateSchema = load("worker/state.schema.json");
const config = load("worker/config.json");
const sample = load("worker/sample-state.json");
const wauModConfig = load("wau-mod/config.json");

try {
  validate(configSchema, config);
  assert(true, "config.json matches config.schema.json");
} catch (err) {
  assert(false, `config.json: ${err.message}`);
}

try {
  validate(stateSchema, sample);
  assert(true, "sample-state.json matches state.schema.json");
} catch (err) {
  assert(false, `sample-state.json: ${err.message}`);
}

try {
  validate(configSchema, wauModConfig);
  assert(true, "wau-mod/config.json matches config.schema.json");
} catch (err) {
  assert(false, `wau-mod/config.json: ${err.message}`);
}

if (process.exitCode) process.exit(process.exitCode);
