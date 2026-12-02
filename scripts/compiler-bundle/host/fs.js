const host = () => globalThis.ferrovueHost;
const missing = (p) => Object.assign(new Error(`ENOENT: no such file or directory, '${p}'`), { code: "ENOENT" });
const entry = (name, kind) => ({ name, isFile: () => kind === "file", isDirectory: () => kind === "dir", isSymbolicLink: () => false });
export function readFileSync(p) {
  const text = host().read(String(p));
  if (text === null || text === undefined) throw missing(p);
  return text;
}
export function existsSync(p) {
  return host().kind(String(p)) !== "";
}
export function statSync(p, options) {
  const kind = host().kind(String(p));
  if (!kind) {
    if (options && options.throwIfNoEntry === false) return undefined;
    throw missing(p);
  }
  return { isFile: () => kind === "file", isDirectory: () => kind === "dir", isSymbolicLink: () => false, mtimeMs: 0 };
}
export function readdirSync(p, options) {
  const listed = host().list(String(p));
  if (listed === null || listed === undefined) throw missing(p);
  const entries = JSON.parse(listed);
  return options && options.withFileTypes ? entries.map(([name, kind]) => entry(name, kind)) : entries.map(([name]) => name);
}
export function realpathSync(p) {
  const real = host().realpath(String(p));
  if (real === null || real === undefined) throw missing(p);
  return real;
}
realpathSync.native = realpathSync;
const unavailable = (name) => () => {
  throw new Error(`fs.${name} is not available to the embedded compiler`);
};
export const mkdirSync = unavailable("mkdirSync");
export const writeFileSync = unavailable("writeFileSync");
export const rmSync = unavailable("rmSync");
export const mkdtempSync = unavailable("mkdtempSync");
export const symlinkSync = unavailable("symlinkSync");
export const watch = unavailable("watch");
export default { readFileSync, existsSync, statSync, readdirSync, realpathSync, mkdirSync, writeFileSync, rmSync, mkdtempSync, symlinkSync, watch };
