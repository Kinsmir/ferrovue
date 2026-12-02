// node:fs for an embedded engine: the host (Rust) provides ferrovueHost with sync file access.
const h = () => globalThis.ferrovueHost;
const err = (code, p) => Object.assign(new Error(`${code}: ${p}`), { code });
export function readFileSync(p, _enc) { const t = h().read(String(p)); if (t === null || t === undefined) throw err("ENOENT", p); return t; }
export function existsSync(p) { return h().kind(String(p)) !== ""; }
export function statSync(p, o) { const k = h().kind(String(p)); if (!k) { if (o && o.throwIfNoEntry === false) return undefined; throw err("ENOENT", p); } return { isFile: () => k === "file", isDirectory: () => k === "dir", mtimeMs: 0 }; }
export function readdirSync(p, o) { const l = h().list(String(p)); if (l === null || l === undefined) throw err("ENOENT", p); const names = JSON.parse(l); if (o && o.withFileTypes) return names.map(([n, k]) => ({ name: n, isFile: () => k === "file", isDirectory: () => k === "dir", isSymbolicLink: () => false })); return names.map(([n]) => n); }
export function realpathSync(p) { return String(p); }
realpathSync.native = realpathSync;
const no = (n) => () => { throw new Error(`fs.${n} is not available in the embedded compiler`); };
export const mkdirSync = no("mkdirSync"), writeFileSync = no("writeFileSync"), mkdtempSync = no("mkdtempSync"), rmSync = no("rmSync"), symlinkSync = no("symlinkSync"), watch = no("watch");
export default { readFileSync, existsSync, statSync, readdirSync, realpathSync, mkdirSync, writeFileSync };
