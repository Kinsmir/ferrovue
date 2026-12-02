import { resolve } from "node:path";
import { compileProject } from "./compile.ts";

const [root] = process.argv.slice(2);
if (root === undefined) {
  process.stderr.write("usage: ferrovue-compiler <project root>\n");
  process.exit(2);
}
process.stdout.write(JSON.stringify(compileProject(resolve(root))));
