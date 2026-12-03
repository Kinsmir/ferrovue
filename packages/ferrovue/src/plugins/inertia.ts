import { readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { type Component, type N } from "../model.ts";
import { rustStr, snake } from "../rust-syntax.ts";
import { fail, failIn } from "../locate.ts";
import { GenError } from "../errors.ts";
import { CONFIG_FILE } from "../config.ts";
import { ctx } from "../context.ts";
import { header } from "../rust.ts";
import { refuseOutsideProject } from "../files.ts";
import { takesSlots } from "../children.ts";
import { paramsOf, type Plugin, runOf, scopeOf, slotFieldsOf } from "../plugin.ts";
import { inertiaLink } from "./inertia-link.ts";

interface Layout {
  names: string[];
  at: N;
}

interface InertiaRun {
  /** The pages folder, relative to the project's root. */
  dir: string | null;
  /** The page of each page component, by the component's file: `Users/Show`. */
  pages: Map<string, string>;
  /** The layouts every page renders inside unless it names its own. */
  layout: string[];
  /** The layouts a page names in `defineOptions({ layout })`. */
  own: Map<Component, Layout>;
  /** The components that set `inheritAttrs: true`. */
  inheriting: Map<Component, N>;
}

function pageFiles(root: string, dir: string, under = ""): string[] {
  let entries;
  try {
    entries = readdirSync(join(root, dir, under), { withFileTypes: true });
  } catch {
    throw new GenError("FV2101", `cannot read the Inertia pages folder \`${dir}\``, { file: dir });
  }
  return entries
    .filter((e) => !e.name.startsWith("."))
    .flatMap((e) => {
      const rel = under ? `${under}/${e.name}` : e.name;
      if (e.isDirectory()) return pageFiles(root, dir, rel);
      return e.isFile() && e.name.endsWith(".vue") ? [rel] : [];
    })
    .toSorted();
}

/** The component name of the page `Users/Show`: its segments joined, each capitalised. */
function componentName(page: string): string {
  return page
    .split("/")
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join("");
}

function layoutNames(comp: Component, value: N, imports: Map<string, string>): string[] {
  const one = (n: N): string => {
    if (n.type === "Identifier" && imports.has(n.name)) return imports.get(n.name)!;
    return fail(comp, "FV2102", "a page's `layout` is a layout component it imports, or an array of them, outermost first", n);
  };
  if (value.type === "ArrayExpression") return value.elements.map((e: N) => one(e));
  return [one(value)];
}

function optionsOf(st: N): N | null {
  const call = st.type === "ExpressionStatement" ? st.expression : null;
  if (call?.type === "CallExpression" && call.callee.type === "Identifier" && call.callee.name === "defineOptions") return call.arguments[0] ?? null;
  return st.type === "ExportDefaultDeclaration" ? st.declaration : null;
}

function refuseContext(comp: Component, what: string, at?: N): void {
  const params = paramsOf(comp);
  if (params.length || slotFieldsOf(comp).length) {
    fail(comp, "FV2104", `${what} ${comp.name} takes more than its props (${params.map((p) => `\`${p.name.replace(/^fv_/, "")}\``).join(", ") || "a plugin's slot"}), which an Inertia page and its layouts cannot be given yet`, at);
  }
  const inheriting = runOf(inertia).inheriting.get(comp);
  if (inheriting) {
    fail(comp, "FV2105", `${what} ${comp.name} sets \`inheritAttrs: true\`, so the page's other props would reach its root as attributes: remove it, and Inertia keeps them off`, inheriting);
  }
}

/** The render of the first visit: the page inside its layouts, each given the visit's props. */
function renderPage(comp: Component, layouts: Component[]): string {
  const lines = ["    let page: Props = fv::inertia::props_of(props)?;"];
  const slots = (c: Component): string => (takesSlots(c) ? `, ${c === comp ? "" : `super::${c.module}::`}Slots::default()` : "");
  if (!layouts.length) {
    lines.push(`    try_render(out, &page${slots(comp)})?;`, "    Ok(())");
    return lines.join("\n");
  }
  lines.push("    let fv_refused = std::cell::Cell::new(None);");
  layouts.forEach((l, i) => lines.push(`    let layout_${i}: super::${l.module}::Props = fv::inertia::props_of(props)?;`));
  let inner = "fv_page";
  lines.push(`    let fv_page = |out: &mut String| {
        if let Err(e) = try_render(out, &page${slots(comp)}) {
            fv_refused.set(Some(e));
        }
    };`);
  const slotsOf = (l: Component, content: string): string => {
    if (!takesSlots(l)) return "";
    const fields = l.slotNames.map((n) => `${snake(n)}: ${n === "default" ? `Some(fv::render::Slot::new(&${content}))` : "None"}`);
    return `, super::${l.module}::Slots { ${fields.join(", ")} }`;
  };
  for (let i = layouts.length - 1; i > 0; i--) {
    const l = layouts[i]!;
    lines.push(`    let fv_layout_${i} = |out: &mut String| {
        if let Err(e) = super::${l.module}::try_render(out, &layout_${i}${slotsOf(l, inner)}) {
            fv_refused.set(Some(e));
        }
    };`);
    inner = `fv_layout_${i}`;
  }
  const outer = layouts[0]!;
  lines.push(`    super::${outer.module}::try_render(out, &layout_0${slotsOf(outer, inner)})?;`);
  lines.push("    match fv_refused.take() {\n        Some(e) => Err(e.into()),\n        None => Ok(()),\n    }");
  return lines.join("\n");
}

function pageItems(comp: Component): string | null {
  const run = runOf(inertia);
  const page = run.pages.get(comp.file);
  if (page === undefined) return null;
  const own = run.own.get(comp);
  const layouts = (own?.names ?? run.layout).map((name) => {
    const l = ctx.components.get(name);
    if (!l) {
      if (own) fail(comp, "FV2103", `the layout ${name} is not a component ferrovue compiles: put it in the components folder`, own.at);
      return failIn(CONFIG_FILE, "FV2103", `the layout \`${name}\` in \`inertia.layout\` is not a component ferrovue compiles: name one of the components folder`);
    }
    return l;
  });
  refuseContext(comp, "the page", own?.at);
  for (const l of layouts) {
    refuseContext(l, "the layout", own?.at);
    if (l.slotShapes.has("default") || l.passesSlotIds) {
      fail(l, "FV2106", `the layout ${l.name}'s default slot ${l.passesSlotIds ? "takes the slot scope ids of `:slotted()` styles" : "passes props"}, which the page Inertia puts in it does not read: use a plain \`<slot />\``);
    }
  }
  return `
/// The page's name in Inertia's protocol, which the client's \`resolve\` looks up.
pub const PAGE: &str = ${rustStr(page)};

/// The page with these props, for [\`fv::inertia::Inertia::render\`]: the first visit renders it
/// on the server${layouts.length ? `, inside ${layouts.map((l) => l.name).join(" and ")}` : ""}.
pub fn page(props: &Props<'_>) -> fv::inertia::Page<'static> {
    fv::inertia::Page::new(PAGE, props).with_render(render_page)
}

/// Write the page's first visit${layouts.length ? " inside its layouts" : ""} from the props the visit sends, as Inertia's
/// \`createInertiaApp\` renders it.
///
/// # Errors
///
/// When the props are not the page's${layouts.length ? " and its layouts'" : ""}, or a render refuses them.
pub fn render_page(out: &mut String, props: &fv::inertia::PageProps) -> Result<(), fv::inertia::Error> {
${renderPage(comp, layouts)}
}
`;
}

function pagesSource(): string {
  const run = runOf(inertia);
  const entries = [...ctx.components.values()]
    .filter((c) => run.pages.has(c.file))
    .map((c) => [run.pages.get(c.file)!, c.module] as const)
    .toSorted(([a], [b]) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  return `${header(run.dir!, "the pages")}
//! The Inertia pages, by name, for [\`ferrovue::inertia::App::with_pages\`]: a page named by
//! string renders on the server too.

/// Every page, sorted by name.
pub static PAGES: &[ferrovue::inertia::PageEntry] = &[
${entries.map(([name, module]) => `    ferrovue::inertia::PageEntry::new(${rustStr(name)}, super::${module}::render_page),`).join("\n")}
];
`;
}

/** The components of `@inertiajs/vue3` a template may use, by the name it imports them as. */
interface InertiaScope {
  components: Map<string, string>;
}

/** What `@inertiajs/vue3` exports that the server does not run: usable in event handlers alone. */
const CLIENT_ONLY = new Set(["router", "useForm", "useHttp", "usePoll", "usePrefetch", "useRemember", "useFormContext", "createForm", "http", "progress", "config", "socketId"]);

export const inertia: Plugin<InertiaRun, InertiaScope> = {
  name: "inertia",
  configure(config, root) {
    const run: InertiaRun = { dir: null, pages: new Map(), layout: [], own: new Map(), inheriting: new Map() };
    const settings = config.inertia;
    if (!settings) return run;
    const dir = settings.pages.replace(/\/+$/, "");
    if (`${dir}/`.startsWith(ctx.componentsDir) || ctx.componentsDir.startsWith(`${dir}/`)) {
      failIn(CONFIG_FILE, "FV2101", `\`inertia.pages\` (\`${dir}\`) and \`components\` share files: keep the pages in a folder of their own`);
    }
    refuseOutsideProject(root, dir, "inertia.pages");
    run.dir = dir;
    for (const rel of pageFiles(root, dir)) run.pages.set(`${dir}/${rel}`, rel.slice(0, -".vue".length));
    run.layout = settings.layout === undefined ? [] : typeof settings.layout === "string" ? [settings.layout] : settings.layout;
    return run;
  },
  components: () =>
    [...runOf(inertia).pages].map(([file, page]) => ({ file, name: componentName(page) })),
  compiled(comp, _code, script) {
    const run = runOf(inertia);
    if (!run.dir) return;
    const imports = new Map<string, string>();
    for (const st of script) {
      if (st.type !== "ImportDeclaration" || !st.source.value.endsWith(".vue")) continue;
      for (const sp of st.specifiers) if (sp.type === "ImportDefaultSpecifier") imports.set(sp.local.name, basename(st.source.value, ".vue"));
    }
    for (const st of script) {
      const options = optionsOf(st);
      if (options?.type !== "ObjectExpression") continue;
      for (const p of options.properties) {
        if (p.type !== "ObjectProperty" || p.computed) continue;
        const key = p.key.name ?? p.key.value;
        if (key === "inheritAttrs" && p.value.type === "BooleanLiteral" && p.value.value) run.inheriting.set(comp, p.value);
        if (key === "layout" && run.pages.has(comp.file)) run.own.set(comp, { names: layoutNames(comp, p.value, imports), at: p.value });
      }
    }
  },
  scope: () => ({ components: new Map() }),
  scriptImport(s, st, from) {
    if (from !== "@inertiajs/vue3") return false;
    const { components } = scopeOf(inertia, s);
    for (const sp of st.specifiers) {
      const name: string | null = sp.type === "ImportSpecifier" ? (sp.imported.name ?? sp.imported.value) : null;
      if (name !== null && /^[A-Z]/.test(name) && !CLIENT_ONLY.has(name)) components.set(sp.local.name, name);
      else s.clientOnly.set(sp.local.name, `\`${name ?? "the default export"}\` from @inertiajs/vue3 does not run on the server`);
    }
    return true;
  },
  component(s, e, n) {
    const t = n.arguments[0];
    const local = t.type === "Identifier" ? t.name : t.type === "MemberExpression" && t.object.name === "$setup" ? (t.computed ? t.property.value : t.property.name) : t.type === "CallExpression" && t.callee.name === "_unref" ? t.arguments[0]?.name : undefined;
    const name = local === undefined ? undefined : scopeOf(inertia, s).components.get(local);
    if (name === undefined) return false;
    if (name !== "Link") fail(s.comp, "FV2116", `\`<${name}>\` from @inertiajs/vue3 renders by rules ferrovue does not follow yet: keep it out of server-rendered components`, n);
    inertiaLink(s, e, n);
    return true;
  },
  items: pageItems,
  modules: () => (runOf(inertia).dir && runOf(inertia).pages.size ? [["inertia_pages.rs", pagesSource()]] : []),
};
