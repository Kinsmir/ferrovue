const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function bytesOf(data) {
  return typeof data === "string" ? Array.from(Buffer.from(data)) : Array.from(data);
}
function base64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : "=") + (i + 2 < bytes.length ? B64[n & 63] : "=");
  }
  return s;
}
module.exports = (algorithm) => () => {
  let data = [];
  return {
    update(d) {
      data = data.concat(bytesOf(d));
      return this;
    },
    digest(encoding) {
      const hex = globalThis.ferrovueHost.hash(algorithm, data.map((b) => b.toString(16).padStart(2, "0")).join(""));
      const bytes = hex.match(/../g).map((h) => parseInt(h, 16));
      if (encoding === "hex") return hex;
      if (encoding === "base64") return base64(bytes);
      if (encoding === undefined) return Uint8Array.from(bytes);
      throw new Error(`a ${encoding} digest of ${algorithm} is not available to the embedded compiler`);
    },
  };
};
