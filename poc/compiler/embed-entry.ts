// PoC entry for an embedded JS engine: no file writes, returns the generated files and inputs.
import { loadConfig, CONFIG_FILE } from "../../packages/ferrovue/src/config.ts";
import { generate } from "../../packages/ferrovue/src/compiler.ts";
import { inputsOf } from "../../packages/ferrovue/src/inputs.ts";
import { formatRefusal, isRefusal } from "../../packages/ferrovue/src/diagnostics.ts";

(globalThis as any).ferrovueCompile = (root: string): string => {
  const warnings: string[] = [];
  const config = loadConfig(root, undefined, (w: any) => warnings.push(String(w.message ?? w)));
  try {
    const files = Object.fromEntries(generate(root, config));
    const inputs = inputsOf(root, CONFIG_FILE, config);
    return JSON.stringify({ ok: true, files, warnings, inputs: [...inputs.files, ...inputs.dirs.map((d) => d.dir)] });
  } catch (e) {
    if (!isRefusal(e)) return JSON.stringify({ ok: false, error: String((e as any)?.message) + "\n" + String((e as any)?.stack ?? e) });
    return JSON.stringify({ ok: false, error: formatRefusal(e) });
  }
};
