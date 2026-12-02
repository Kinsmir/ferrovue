// Instantiate a registry cdylib built for wasm32 and print what it registered (expect 102).
import { readFileSync } from "node:fs";
const { instance } = await WebAssembly.instantiate(readFileSync(process.argv[2]), {});
if (instance.exports.__wasm_call_ctors) instance.exports.__wasm_call_ctors();
console.log(instance.exports.registered());
