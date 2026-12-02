import { describe, expect, it } from "vitest";
import { type Notice, noticesFile, packagesOf, unlisted } from "./bundle-compiler.ts";

const notice = (name: string, license: string): Notice => ({ name, version: "1.0.0", license, text: `${name} licence` });

describe("packagesOf", () => {
  it("finds each package a module comes from, scoped or not, nested or not", () => {
    const packages = packagesOf([
      "/repo/node_modules/.pnpm/postcss@8.5.33/node_modules/postcss/lib/postcss.js",
      "/repo/node_modules/.pnpm/postcss@8.5.33/node_modules/postcss/lib/parse.js",
      "C:\\repo\\node_modules\\@vue\\shared\\dist\\shared.cjs.js",
      "/repo/scripts/compiler-bundle/compile.ts",
      "\0ferrovue-stub:pug",
    ]);
    expect([...packages]).toEqual([
      ["/repo/node_modules/.pnpm/postcss@8.5.33/node_modules/postcss", "postcss"],
      ["C:/repo/node_modules/@vue/shared", "@vue/shared"],
    ]);
  });
});

describe("unlisted", () => {
  const field = "(MIT OR Apache-2.0) AND MIT AND ISC AND BSD-3-Clause";

  it("accepts licences the crate's field names", () => {
    expect(unlisted(field, [notice("a", "MIT"), notice("b", "ISC"), notice("c", "BSD-3-Clause")])).toEqual([]);
  });

  it("refuses a licence the field does not name", () => {
    expect(unlisted(field, [notice("a", "MIT"), notice("entities", "BSD-2-Clause")]).map((n) => n.name)).toEqual(["entities"]);
  });

  it("takes one licence of a choice, and every licence of a conjunction", () => {
    expect(unlisted(field, [notice("either", "(MIT OR CC0-1.0)")])).toEqual([]);
    expect(unlisted(field, [notice("both", "MIT AND CC0-1.0")]).map((n) => n.name)).toEqual(["both"]);
  });
});

describe("noticesFile", () => {
  it("lists every notice by name, with its version, licence and text", () => {
    const text = noticesFile([notice("postcss", "MIT"), notice("@vue/shared", "MIT")]);
    expect(text.indexOf("## @vue/shared 1.0.0 (MIT)")).toBeLessThan(text.indexOf("## postcss 1.0.0 (MIT)"));
    expect(text).toContain("```text\npostcss licence\n```");
  });
});
