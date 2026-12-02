// node:crypto for an embedded engine: only createHash("sha256") over strings, hex digest.
export function createHash(alg) {
  if (alg !== "sha256") throw new Error(`hash ${alg} is not available in the embedded compiler`);
  let data = "";
  const h = { update(s) { data += String(s); return h; }, digest(enc) { if (enc !== "hex") throw new Error("hex only"); return globalThis.ferrovueHost.sha256(data); } };
  return h;
}
export default { createHash };
