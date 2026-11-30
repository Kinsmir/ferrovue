import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach } from "vitest";
import { generate } from "../src/compiler.ts";

export const roots: string[] = [];

export const CONFIG = { components: "components", out: "out" };

export const compile = (project: string) => generate(project, CONFIG);

export function island(source: string, others: Record<string, string> = {}): string {
  const made = mkdtempSync(join(tmpdir(), "ferrovue-"));
  roots.push(made);
  const dir = join(made, "components");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "X.vue"), source);
  for (const [name, text] of Object.entries(others)) writeFileSync(join(dir, `${name}.vue`), text);
  return made;
}

afterEach(() => {
  for (const made of roots.splice(0)) rmSync(made, { recursive: true, force: true });
});

/** The source of a component of `script` and `template`. */
export const sfc = (script: string, template: string): string => `<script setup lang="ts">\n${script}\n</script>\n<template>${template}</template>\n`;

/** The body of the `try_render` the compiler writes for a component of `script` and `template`. */
export function rendered(script: string, template: string, others: Record<string, string> = {}): string {
  const out = compile(island(sfc(script, template), others)).get("x.rs")!;
  return /pub fn try_render[\s\S]*?\n}\n/.exec(out)![0];
}

/** Each refusal of a component of `script` and `template`, as its code and message. */
export function refusals(script: string, template: string, others: Record<string, string> = {}): string[] {
  try {
    compile(island(sfc(script, template), others));
  } catch (e) {
    const all = (e as { errors?: unknown[] }).errors ?? [e];
    return all.map((one) => {
      const { code, what } = one as { code?: string; what?: string };
      if (code === undefined) throw one;
      return `${code} ${what}`;
    });
  }
  throw new Error("compiled without an error");
}

/** Where each refusal of a component of `script` and `template` points, as its line and column. */
export function refusedAt(script: string, template: string, others: Record<string, string> = {}): string[] {
  try {
    compile(island(sfc(script, template), others));
  } catch (e) {
    const all = (e as { errors?: unknown[] }).errors ?? [e];
    return all.map((one) => {
      const { at } = one as { at?: { line?: number; column?: number } | null };
      if (at === undefined) throw one;
      return `${at?.line}:${at?.column}`;
    });
  }
  throw new Error("compiled without an error");
}
