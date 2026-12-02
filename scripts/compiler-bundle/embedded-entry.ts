import { compileProject } from "./compile.ts";

(globalThis as { ferrovueCompile?: (root: string) => string }).ferrovueCompile = (root) => JSON.stringify(compileProject(root));
