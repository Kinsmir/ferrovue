#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, readdirSync, watch, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { relativePath } from "./paths.ts";
import { type Config, CONFIG_FILE, configFileOf, loadConfig, outDir } from "./config.ts";
import { type GenError } from "./errors.ts";
import { generate, isGenerated, VERSION, write } from "./compiler.ts";
import { helpText, parseArgs } from "./args.ts";
import { unifiedDiff } from "./diff.ts";
import { type Diagnostic, diagnose, diagnoseAll, formatRefusal, formatWarning, isRefusal } from "./diagnostics.ts";
import { affects, type Inputs, inputsOf } from "./inputs.ts";
import { renderDiff } from "./render-diff.ts";

const root = process.cwd();

const SCHEMA_URL = `https://cdn.jsdelivr.net/npm/ferrovue@${VERSION}/schema.json`;

let json = false;
let warnings: Diagnostic[] = [];

function warn(warning: GenError): void {
  if (json) warnings.push(diagnose(warning, "warning"));
  else console.error(formatWarning(warning));
}

function emit(result: Record<string, unknown> & { diagnostics?: Diagnostic[] }): void {
  const { diagnostics = [], ...rest } = result;
  console.log(JSON.stringify({ diagnostics: [...warnings, ...diagnostics], ...rest }));
  warnings = [];
}

const load = (configPath?: string): Config => loadConfig(root, configPath, warn);

function report(e: unknown): void {
  if (!isRefusal(e)) throw e;
  if (json) emit({ diagnostics: diagnoseAll(e) });
  else console.error(formatRefusal(e));
}

function initProject(targetRoot: string, configPath?: string): number {
  const configFile = configPath ? resolve(targetRoot, configPath) : join(targetRoot, CONFIG_FILE);
  if (existsSync(configFile)) {
    console.error(`error: configuration file already exists: ${relativePath(targetRoot, configFile) || CONFIG_FILE}`);
    return 1;
  }
  const defaultComponents = "components";

  mkdirSync(dirname(configFile), { recursive: true });
  const config = { $schema: SCHEMA_URL, components: defaultComponents };
  writeFileSync(configFile, JSON.stringify(config, null, 2) + "\n");
  console.log(`created ${relativePath(targetRoot, configFile) || CONFIG_FILE}`);

  const compDir = join(targetRoot, defaultComponents);
  mkdirSync(compDir, { recursive: true });

  const helloVue = join(compDir, "Hello.vue");
  if (!existsSync(helloVue)) {
    writeFileSync(
      helloVue,
      `<script setup lang="ts">
defineProps<{ name: string }>();
</script>

<template>
  <p>Hello, {{ name }}!</p>
</template>
`,
    );
    console.log(`created ${defaultComponents}/Hello.vue`);
  }

  const buildScript = join(targetRoot, "build.rs");
  const steps = ["Run `cargo add --build ferrovue-build`"];
  if (existsSync(buildScript)) {
    steps.push("Call `ferrovue_build::compile();` in the `main` of build.rs");
  } else {
    writeFileSync(buildScript, "fn main() {\n    ferrovue_build::compile();\n}\n");
    console.log("created build.rs");
  }
  steps.push("Declare `ferrovue::include_components!();` at the crate root, and render `components::hello`");
  steps.push("Run `cargo build`, which compiles the components");
  console.log(`\nNext steps:\n${steps.map((step, i) => `  ${i + 1}. ${step}`).join("\n")}`);
  return 0;
}

function check(config: Config, showDiff = false): number {
  const out = outDir(config);
  const want = generate(root, config, new Map(), { warn });
  const dir = join(root, out);
  let have: string[] = [];
  try {
    have = readdirSync(dir).filter((f) => f.endsWith(".rs"));
  } catch {
  }
  const stale = [...want.keys()].filter((name) => {
    try {
      return readFileSync(join(dir, name), "utf8") !== want.get(name);
    } catch {
      return true;
    }
  });
  const extra = have.filter((name) => !want.has(name));
  if (json) {
    emit({ out, stale: stale.map((name) => `${out}/${name}`), notGenerated: extra.map((name) => `${out}/${name}`) });
    return stale.length || extra.length ? 1 : 0;
  }
  if (stale.length || extra.length) {
    const committed = (name: string): string => {
      try {
        return readFileSync(join(dir, name), "utf8");
      } catch {
        return "";
      }
    };
    for (const name of stale) {
      console.error(`stale: ${out}/${name}`);
      if (showDiff) console.error(unifiedDiff(`${out}/${name}`, committed(name), want.get(name)!));
    }
    for (const name of extra) {
      const foreign = isGenerated(join(dir, name)) ? "" : ` (not written by ferrovue, so \`ferrovue\` leaves it: move it out of ${out})`;
      console.error(`not generated: ${out}/${name}${foreign}`);
      if (showDiff) console.error(unifiedDiff(`${out}/${name}`, committed(name), ""));
    }
    console.error("run `ferrovue` to regenerate");
    return 1;
  }
  console.log(`${out} is up to date`);
  return 0;
}

function once(config: Config): void {
  const out = outDir(config);
  const { files, changed, removed } = write(root, config, { warn });
  if (json) return emit({ out, files, changed, removed });
  const what = changed.length || removed.length ? `${changed.length} changed, ${removed.length} removed` : "nothing changed";
  console.log(`${out}: ${files.length} files, ${what}`);
}

function diffRendered(against: string, test: string | undefined, configPath?: string): number {
  const project = dirname(resolve(root, configPath ?? CONFIG_FILE));
  let result: ReturnType<typeof renderDiff>;
  try {
    result = renderDiff(project, against, test === undefined ? undefined : [test]);
  } catch (e) {
    console.error(`error: ${e instanceof Error ? e.message : String(e)}`);
    return 2;
  }
  const { changes, same } = result;
  const text = changes.filter((c) => c.change === "text").length;
  if (json) {
    emit({ against, changes, same });
    return text ? 1 : 0;
  }
  for (const c of changes) {
    if (c.change === "text") console.log(c.diff);
    else console.log(`${c.fixture}: ${c.change === "markup" ? "the markup changed, and the text shows the same" : c.change === "added" ? "added" : "removed"}`);
  }
  const markup = changes.filter((c) => c.change === "markup").length;
  const others = changes.length - text - markup;
  console.log(`against ${against}: ${text} with other text, ${markup} with other markup and the same text, ${same} the same${others ? `, ${others} added or removed` : ""}`);
  return text ? 1 : 0;
}

function watchProject(configPath?: string): void {
  let inputs: Inputs;
  const run = (): void => {
    let config: Config | null = null;
    try {
      config = load(configPath);
      once(config);
    } catch (e) {
      if (isRefusal(e)) report(e);
      else console.error(`error: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      inputs = inputsOf(root, configFileOf(root, configPath), config);
    }
  };
  run();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const watcher = watch(root, { recursive: true }, (_event, name) => {
    if (!name || !affects(inputs, join(root, name))) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(run, 50);
  });
  watcher.on("error", (e) => {
    console.error(`error: stopped watching: ${e.message}`);
    process.exitCode = 1;
  });
  (json ? console.error : console.log)("watching for changes (Ctrl-C to stop)");
}

try {
  const parsed = parseArgs(process.argv.slice(2));
  if ("error" in parsed) {
    console.error(`error: ${parsed.error}`);
    process.exit(1);
  }
  const { command, options, spelt } = parsed;
  const configPath = options.get("--config") as string | undefined;
  const format = options.get("--format");
  if (format !== undefined && format !== "human" && format !== "json") {
    console.error(`error: '--format' is 'human' or 'json'`);
    process.exit(1);
  }
  json = format === "json";
  for (const w of parsed.warnings) warn(w);
  const conflict = (a: string, b: string): never => {
    console.error(`error: '${a}' does not combine with '${b}'`);
    return process.exit(1);
  };
  if (command === "init") {
    const other = ["--check", "--watch", "--diff"].find((o) => options.has(o));
    if (other !== undefined) conflict("init", spelt.get(other)!);
    if (json) conflict("init", "--format json");
  }
  if (command === "diff") {
    const other = ["--check", "--watch", "--diff"].find((o) => options.has(o));
    if (other !== undefined) conflict("diff", spelt.get(other)!);
    if (typeof options.get("--against") !== "string") {
      console.error("error: 'diff' requires '--against <ref>': the git branch, tag or commit to render the fixtures at");
      process.exit(1);
    }
  }
  for (const flag of ["--against", "--test"]) {
    if (options.has(flag) && command !== "diff") {
      console.error(`error: '${spelt.get(flag)!}' requires the 'diff' command`);
      process.exit(1);
    }
  }
  if (options.has("--check") && options.has("--watch")) conflict("--check", "--watch");
  if (options.has("--diff") && !options.has("--check")) {
    console.error("error: '--diff' requires '--check'");
    process.exit(1);
  }
  if (options.has("--diff") && json) {
    console.error("error: '--diff' writes text, and does not combine with '--format json'");
    process.exit(1);
  }
  if (options.has("--version")) {
    console.log(VERSION);
  } else if (options.has("--help")) {
    console.log(helpText());
  } else if (command === "init") {
    process.exitCode = initProject(root, configPath);
  } else if (command === "diff") {
    process.exitCode = diffRendered(options.get("--against") as string, options.get("--test") as string | undefined, configPath);
  } else if (options.has("--watch")) {
    watchProject(configPath);
  } else if (options.has("--check")) {
    process.exitCode = check(load(configPath), options.has("--diff"));
  } else {
    once(load(configPath));
  }
} catch (e) {
  report(e);
  process.exitCode = 1;
}
