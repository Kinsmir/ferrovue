import { configFileOf, loadConfig } from "../../packages/ferrovue/src/config.ts";
import { generate } from "../../packages/ferrovue/src/compiler.ts";
import { formatRefusal, formatWarning, isRefusal } from "../../packages/ferrovue/src/diagnostics.ts";
import { type GenError } from "../../packages/ferrovue/src/errors.ts";
import { inputsOf } from "../../packages/ferrovue/src/inputs.ts";

/** What compiling a project gives `ferrovue-build`: the generated files by name, or the refusals,
 * the warnings either way, and the files and directories whose change calls for another run. */
export type Compiled =
  | { ok: true; files: Record<string, string>; warnings: string[]; inputs: string[] }
  | { ok: false; error: string; warnings: string[]; inputs: string[] };

/** Compile the project in `root`, an absolute path, reading its configuration from
 * `ferrovue.config.json` or `[package.metadata.ferrovue]`. */
export function compileProject(root: string): Compiled {
  const warnings: string[] = [];
  const warn = (w: GenError): void => {
    warnings.push(formatWarning(w));
  };
  const configFile = configFileOf(root);
  let config = null;
  try {
    config = loadConfig(root, undefined, warn);
    const files = Object.fromEntries(generate(root, config, new Map(), { warn }));
    return { ok: true, files, warnings, inputs: inputsFor(root, configFile, config) };
  } catch (e) {
    if (!isRefusal(e)) throw e;
    return { ok: false, error: formatRefusal(e), warnings, inputs: inputsFor(root, configFile, config) };
  }
}

function inputsFor(root: string, configFile: string, config: Parameters<typeof inputsOf>[2]): string[] {
  const inputs = inputsOf(root, configFile, config);
  return [...inputs.files, ...inputs.dirs.map((d) => d.dir)];
}
