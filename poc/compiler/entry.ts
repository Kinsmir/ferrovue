// PoC entry for a standalone compiler: compile one project into a given directory and print what
// it read, so a build script can tell Cargo when to run again. Not a product interface.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadConfig, CONFIG_FILE } from "../../packages/ferrovue/src/config.ts";
import { generate } from "../../packages/ferrovue/src/compiler.ts";
import { inputsOf } from "../../packages/ferrovue/src/inputs.ts";
import { formatRefusal, isRefusal } from "../../packages/ferrovue/src/diagnostics.ts";

const [rootArg, outArg] = process.argv.slice(2);
if (!rootArg || !outArg) {
  console.error("usage: ferrovue-build <project root> <out dir>");
  process.exit(2);
}
const root = resolve(rootArg);
const out = resolve(outArg);
const config = { ...loadConfig(root, undefined, (w) => console.error(String(w.message ?? w))) };
try {
  const files = generate(root, config);
  mkdirSync(out, { recursive: true });
  for (const [name, text] of files) writeFileSync(join(out, name), text);
  const inputs = inputsOf(root, CONFIG_FILE, config);
  console.log(JSON.stringify({ files: [...files.keys()], inputs: [...inputs.files, ...inputs.dirs.map((d) => d.dir)] }));
} catch (e) {
  if (!isRefusal(e)) throw e;
  console.error(formatRefusal(e));
  process.exit(1);
}
