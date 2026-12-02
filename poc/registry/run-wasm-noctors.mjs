// The same, without calling __wasm_call_ctors: what a host that doesn't know about them sees.
import { readFileSync } from "node:fs";
const { instance } = await WebAssembly.instantiate(readFileSync(process.argv[2]), {});
console.log(Object.keys(instance.exports).join(","), "=>", instance.exports.registered());
