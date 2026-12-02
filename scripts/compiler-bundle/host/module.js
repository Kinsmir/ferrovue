export function createRequire() {
  const unavailable = () => {
    throw new Error("types imported from a package are read by the compiler on Node: install Node 22 or later");
  };
  return Object.assign(unavailable, { resolve: unavailable });
}
export default { createRequire };
