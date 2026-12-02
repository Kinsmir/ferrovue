/** The scenarios the benchmarks time: `ssr.bench.ts` times Vue's `renderToString` on each,
 * `crates/ferrovue/benches` the generated renderer on the same props, and `hydrate.bench.ts` the
 * browser hydrating what both write. */

interface TreeProps {
  label: string;
  children: TreeProps[];
}

function treeNode(label: string, depth: number): TreeProps {
  return { label, children: depth < 8 ? [0, 1].map((i) => treeNode(`${label}.${i}`, depth + 1)) : [] };
}

export const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

export const SCENARIOS: { name: string; component: string; props: Record<string, unknown>; route?: string }[] = [
  {
    name: "small",
    component: "Nav",
    props: { href: "/users/me", label: "Me & you", note: "3 new" },
    route: "/users/me",
  },
  {
    name: "list",
    component: "Lists",
    props: {
      words: range(1000).map((i) => (i % 10 === 0 ? `<word ${i}>` : `word ${i}`)),
      numbers: range(1000).map((i) => i * 7),
      groups: range(100).map((i) => ({
        name: `group ${i}`,
        members: range(10).map((j) => `member ${i}.${j}`),
        ...(i % 2 === 0 ? { lead: `lead ${i}` } : {}),
      })),
    },
  },
  {
    name: "tree",
    component: "Tree",
    props: { ...treeNode("n", 1) },
  },
  {
    name: "page",
    component: "Dashboard",
    props: {
      heading: "Dashboard <beta>",
      panels: range(20).map((i) => ({ title: `Panel ${i}`, ...(i % 2 === 0 ? { count: i } : {}) })),
      words: range(10).map((i) => `tag ${i}`),
      footer: "Updated & synced",
      total: 42,
    },
  },
  {
    name: "computed",
    component: "ComputedChain",
    props: {
      rows: range(2000).map((i) => ({ id: i, name: `row ${i}`, score: (i * 37) % 100, tags: [`t${i % 7}`, `x${i % 3}`] })),
      query: "1",
      min: 20,
      details: true,
      stats: false,
    },
  },
  {
    name: "watch",
    component: "DeepWatch",
    props: {
      title: "Forest",
      branches: range(200).map((i) => ({
        name: `branch ${i}`,
        leaves: range(20).map((j) => ({ label: `leaf ${i}.${j}`, values: range(10).map((k) => i + j + k) })),
      })),
    },
  },
];
