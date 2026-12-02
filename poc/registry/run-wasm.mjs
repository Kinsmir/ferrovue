// Instantiate a registry cdylib built for wasm32 and print what it registered (expect 102), with
// no help from the host: no wasm-bindgen, no constructor call.
import { readFileSync } from "node:fs";
const { instance } = await WebAssembly.instantiate(readFileSync(process.argv[2]), {});
console.log(Object.keys(instance.exports).join(","), "=>", instance.exports.registered());
