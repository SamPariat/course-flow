import { readFileSync } from "node:fs";

interface ILocaleTree {
  [key: string]: string | ILocaleTree;
}

const LOCALES_DIR = new URL("../src/locales/", import.meta.url);
const PLACEHOLDER = /\{\{\s*([\w.]+)\s*\}\}/g;

function isTree(value: unknown): value is ILocaleTree {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  return Object.values(value).every(
    (entry: unknown): boolean => typeof entry === "string" || isTree(entry),
  );
}

function load(file: string): ILocaleTree {
  const parsed: unknown = JSON.parse(readFileSync(new URL(file, LOCALES_DIR), "utf8"));
  if (!isTree(parsed)) {
    throw new Error(`${file} must contain only nested objects and strings`);
  }
  return parsed;
}

function flatten(tree: ILocaleTree, prefix: string, out: Map<string, string>): Map<string, string> {
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix === "" ? key : `${prefix}.${key}`;
    if (typeof value === "string") {
      out.set(path, value);
    } else {
      flatten(value, path, out);
    }
  }
  return out;
}

function placeholders(text: string): string {
  return [...text.matchAll(PLACEHOLDER)]
    .map((match: RegExpMatchArray): string => match[1] ?? "")
    .sort()
    .join(",");
}

const en = flatten(load("en.json"), "", new Map<string, string>());
const hi = flatten(load("hi.json"), "", new Map<string, string>());
const problems: string[] = [];

for (const [key, text] of en) {
  const translated = hi.get(key);
  if (translated === undefined) {
    problems.push(`hi.json is missing "${key}"`);
  } else if (placeholders(text) !== placeholders(translated)) {
    problems.push(`"${key}" uses different {{placeholders}} in en.json and hi.json`);
  }
  if (text.trim() === "" || translated?.trim() === "") {
    problems.push(`"${key}" is empty`);
  }
}
for (const key of hi.keys()) {
  if (!en.has(key)) {
    problems.push(`hi.json has an extra key "${key}"`);
  }
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`i18n keys match: ${String(en.size)} keys in en.json and hi.json`);
