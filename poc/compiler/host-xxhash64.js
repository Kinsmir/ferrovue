// loader-utils xxhash64 (WebAssembly in the original) from the host, for an engine without wasm.
const toBytes = (d) => (typeof d === "string" ? Array.from(Buffer.from(d)) : Array.from(d));
const b64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function base64(bytes) { let s = ""; for (let i = 0; i < bytes.length; i += 3) { const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0); s += b64[(n >> 18) & 63] + b64[(n >> 12) & 63] + (i + 1 < bytes.length ? b64[(n >> 6) & 63] : "=") + (i + 2 < bytes.length ? b64[n & 63] : "="); } return s; }
const ALG = "xxhash64";
module.exports = () => {
  let data = [];
  return {
    update(d) { data = data.concat(toBytes(d)); return this; },
    digest(enc) {
      const hex = globalThis.ferrovueHost.hash(ALG, data.map((b) => b.toString(16).padStart(2, "0")).join(""));
      const bytes = hex.match(/../g).map((h) => parseInt(h, 16));
      if (enc === "hex") return hex;
      if (enc === "base64") return base64(bytes);
      if (enc === undefined) return Uint8Array.from(bytes);
      throw new Error(`xxhash64 digest ${enc} is not available in the embedded compiler`);
    },
  };
};
