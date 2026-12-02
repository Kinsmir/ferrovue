export function createHash(algorithm) {
  if (algorithm !== "sha256") throw new Error(`the hash ${algorithm} is not available to the embedded compiler`);
  let data = "";
  const hash = {
    update(s) {
      data += String(s);
      return hash;
    },
    digest(encoding) {
      const hex = globalThis.ferrovueHost.sha256(data);
      if (encoding === "hex") return hex;
      throw new Error(`a ${encoding} digest is not available to the embedded compiler`);
    },
  };
  return hash;
}
export default { createHash };
