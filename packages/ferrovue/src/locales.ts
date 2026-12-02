import { statSync } from "node:fs";
import { basename, join, posix } from "node:path";
import { failIn } from "./locate.ts";
import { listDir, readJsonFile } from "./files.ts";

/** A locale file: its path from the project's root, the keys its messages sit under (none for a
 * `<locale>.json`, `["inbox"]` for `<locale>/inbox.json`), and its parsed JSON. */
export interface LocaleFile {
  file: string;
  under: string[];
  data: unknown;
}

/** A locale's name and the files its messages come from. */
export interface LocaleSource {
  name: string;
  files: LocaleFile[];
}

const KEY = "i18n.messages";

/** Whether vue-i18n's path parser reads a key inside a nested object, joined to its parents' keys
 * with dots, as that one segment: one that holds a `.`, a bracket, a quote or a line break is
 * reached by no dotted key, as vue-i18n resolves keys. */
export function pathSegment(key: string): boolean {
  return /^[^[\]."'\t\n\r\u00a0\ufeff\u2028\u2029]+$/.test(key);
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** The `.json` files of `dir`, then its folders but those whose names start with `.`, each in
 * sorted order, refusing them as `listDir` does. */
function entriesOf(root: string, dir: string, keepFile: (name: string) => boolean): { n: string; folder: boolean }[] {
  return listDir(root, dir, KEY, (n) => (n.endsWith(".json") && keepFile(n)) || (!n.startsWith(".") && isDirectory(join(root, dir, n))))
    .map((n) => ({ n, folder: isDirectory(join(root, dir, n)) }))
    .toSorted((a, b) => Number(a.folder) - Number(b.folder) || (a.n < b.n ? -1 : a.n > b.n ? 1 : 0));
}

function domainFiles(root: string, dir: string, under: string[]): LocaleFile[] {
  return entriesOf(root, dir, (n) => !n.startsWith(".")).flatMap(({ n, folder }) => {
    const path = posix.join(dir, n);
    const key = folder ? n : basename(n, ".json");
    if (!pathSegment(key)) {
      failIn(path, "FV1418", `the messages of \`${path}\` would sit under the key \`${key}\`, which holds a character vue-i18n's keys cannot reach a message through: name it with no \`.\`, bracket, quote or line break`);
    }
    if (!folder) return [{ file: path, under: [...under, key], data: readJsonFile(root, path, { invalid: "FV1401" }) }];
    return domainFiles(root, path, [...under, key]);
  });
}

function claims(f: LocaleFile): string[][] {
  if (f.under.length > 0) return [f.under];
  return f.data && typeof f.data === "object" && !Array.isArray(f.data) ? Object.keys(f.data).map((k) => [k]) : [];
}

function startsWith(path: string[], prefix: string[]): boolean {
  return prefix.length <= path.length && prefix.every((p, i) => p === path[i]);
}

function refuseClashes(files: LocaleFile[]): void {
  const seen: { path: string[]; file: string }[] = [];
  for (const f of files) {
    const own = claims(f);
    for (const path of own) {
      const other = seen.find((s) => startsWith(path, s.path) || startsWith(s.path, path));
      if (other) {
        const shorter = other.path.length <= path.length ? other.path : path;
        failIn(f.file, "FV1415", `the messages under \`${shorter.join(".")}\` come from both ${other.file} and ${f.file}: keep each key in one file`);
      }
    }
    for (const path of own) seen.push({ path, file: f.file });
  }
}

/** The locales of the `i18n.messages` directory `dir`: a `<locale>.json` and a `<locale>/` folder of
 * `<domain>.json` files each give the locale `<locale>`, whose messages from `<locale>/<domain>.json`
 * sit under the key `<domain>`, and from `<locale>/<group>/<domain>.json` under `<group>.<domain>`.
 * Two files that give messages under the same key are refused (FV1415). */
export function localeSources(root: string, dir: string): LocaleSource[] {
  const byName = new Map<string, LocaleFile[]>();
  const add = (name: string, files: LocaleFile[]): void => {
    byName.set(name, [...(byName.get(name) ?? []), ...files]);
  };
  for (const { n, folder } of entriesOf(root, dir, () => true)) {
    const path = posix.join(dir, n);
    if (!folder) add(basename(n, ".json"), [{ file: path, under: [], data: readJsonFile(root, path, { invalid: "FV1401" }) }]);
    else add(n, domainFiles(root, path, []));
  }
  const names = [...byName.keys()].toSorted();
  return names.map((name) => {
    const files = byName.get(name)!;
    refuseClashes(files);
    return { name, files };
  });
}

/** A locale's messages as vue-i18n's `createI18n` takes them: its files merged into one object,
 * each `<domain>.json` under its key. */
export function localeObject(source: LocaleSource): unknown {
  const [only] = source.files;
  if (source.files.length === 1 && only!.under.length === 0) return only!.data;
  const messages: Record<string, unknown> = {};
  const put = (at: Record<string, unknown>, k: string, value: unknown): void => {
    Object.defineProperty(at, k, { value, enumerable: true, writable: true, configurable: true });
  };
  for (const f of source.files) {
    if (f.under.length === 0) {
      if (f.data && typeof f.data === "object" && !Array.isArray(f.data)) for (const [k, v] of Object.entries(f.data)) put(messages, k, v);
      continue;
    }
    let at = messages;
    for (const k of f.under.slice(0, -1)) {
      if (!Object.hasOwn(at, k)) put(at, k, {});
      at = at[k] as Record<string, unknown>;
    }
    put(at, f.under.at(-1)!, f.data);
  }
  return messages;
}

/** Every locale's messages as vue-i18n's `createI18n` takes them, by locale. */
export function localeMessages(root: string, dir: string): Record<string, unknown> {
  return Object.fromEntries(localeSources(root, dir).map((s) => [s.name, localeObject(s)]));
}
