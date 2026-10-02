import type { BlockscoutDetail, BlockscoutListItem, ChainId, SolscanToken } from "../types/types";

/* Deterministic PRNG so the mock feed is stable per chain. */
function rng(seedKey: string) {
  let a = [...seedKey].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const A = ["Moon", "Pepe", "Alpha", "Nova", "Turbo", "Zen", "Quantum", "Ghost", "Solar", "Hyper", "Neko", "Orbit", "Blaze", "Pixel", "Cosmo", "Ember", "Frost", "Lunar", "Vapor", "Mango"];
const B = ["Cat", "Labs", "Swap", "Inu", "Finance", "Pad", "Bot", "DAO", "Coin", "Verse", "Punks", "Yield", "Guard", "Cash", "Fi"];
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

interface MockProject {
  address: string; name: string; symbol: string;
  image: string; twitter: string; website: string; minutesAgo: number;
}

function logo(letter: string, hue: number) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><rect width='64' height='64' rx='32' fill='hsl(${hue} 55% 42%)'/><text x='32' y='41' font-size='26' font-family='sans-serif' font-weight='700' text-anchor='middle' fill='white'>${letter}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function generateProjects(seedKey: string, kind: "evm" | "solana", count = 50): MockProject[] {
  const r = rng(seedKey);
  const pick = <T,>(arr: T[]) => arr[Math.floor(r() * arr.length)];
  let minutes = 0;
  return Array.from({ length: count }, () => {
    const a = pick(A), b = pick(B);
    const slug = `${a}${b}`.toLowerCase() + (r() < 0.3 ? Math.floor(r() * 99) : "");
    minutes += 1 + r() * 14;
    const w = r(), t = r(), i = r();
    const address =
      kind === "evm"
        ? "0x" + Array.from({ length: 40 }, () => "0123456789abcdef"[Math.floor(r() * 16)]).join("")
        : Array.from({ length: 44 }, () => B58[Math.floor(r() * B58.length)]).join("");
    return {
      address,
      name: `${a} ${b}`,
      symbol: (a.slice(0, 3) + b[0]).toUpperCase(),
      image: i < 0.3 ? "" : i < 0.42 ? "ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi" : logo(a[0], Math.floor(r() * 360)),
      twitter: t < 0.25 ? "" : t < 0.6 ? `https://x.com/${slug}` : t < 0.85 ? `@${slug}` : `https://twitter.com/${slug}`,
      website: w < 0.5 ? "" : w < 0.6 ? "n/a" : w < 0.68 ? `https://t.me/${slug}` : w < 0.76 ? `linktr.ee/${slug}` : `https://${slug}.xyz`,
      minutesAgo: minutes,
    };
  });
}

/** Minimal ABI encoder for (string, string, ...) so mock payloads exercise the real decoder. */
function encodeStrings(values: string[]): string {
  const enc = new TextEncoder();
  const num = (n: number) => n.toString(16).padStart(64, "0");
  const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  let head = "", tail = "";
  const headSize = values.length * 32;
  for (const v of values) {
    const bytes = enc.encode(v);
    head += num(headSize + tail.length / 2);
    const h = hex(bytes);
    tail += num(bytes.length) + (bytes.length ? h.padEnd(Math.ceil(h.length / 64) * 64, "0") : "");
  }
  return head + tail;
}

type Field = "name" | "symbol" | "image" | "twitter" | "website";
const VARIANTS: [string, Field][][] = [
  [["_name", "name"], ["_symbol", "symbol"], ["_imageURI", "image"], ["_socialX", "twitter"], ["_socialWebsite", "website"]],
  [["name", "name"], ["symbol", "symbol"], ["website", "website"], ["twitter", "twitter"], ["image", "image"]],
  [["_name", "name"], ["_symbol", "symbol"], ["_socialWebsite", "website"], ["_socialX", "twitter"], ["_imageURI", "image"]],
];

/** Blockscout-shaped payloads: GET /api/v2/smart-contracts and /api/v2/smart-contracts/{hash}. */
export function buildMockBlockscout(chainId: ChainId, now: number) {
  const projects = generateProjects(chainId, "evm");
  const items: BlockscoutListItem[] = [];
  const details: Record<string, BlockscoutDetail> = {};
  projects.forEach((p, i) => {
    const variant = VARIANTS[i % VARIANTS.length];
    const verified_at = new Date(now - p.minutesAgo * 60_000).toISOString();
    const noAbi = i % 7 === 0; // forces the heuristic decoder path
    const preDecoded = i % 3 === 0 && !noAbi; // exercises Blockscout's decoded_constructor_args path
    items.push({ address: { hash: p.address, name: null }, verified_at });
    details[p.address] = {
      name: `${p.name.replace(/\s/g, "")}Token`,
      verified_at,
      constructor_args: encodeStrings(variant.map(([, f]) => p[f])),
      abi: noAbi
        ? null
        : [
            { type: "constructor", inputs: variant.map(([n]) => ({ name: n, type: "string", internalType: "string" })) },
            { type: "function", name: "transfer", inputs: [] },
          ],
      decoded_constructor_args: preDecoded
        ? variant.map(([n, f]) => [p[f], { name: n, type: "string", internalType: "string" }])
        : undefined,
    };
  });
  return { items, details };
}

/** Solscan-shaped payload: GET /token/list?sort_by=created_time&sort_order=desc */
export function buildMockSolscan(now: number): { data: SolscanToken[] } {
  return {
    data: generateProjects("solana", "solana").map((p) => ({
      address: p.address,
      name: p.name,
      symbol: p.symbol,
      icon: p.image,
      created_time: Math.floor((now - p.minutesAgo * 60_000) / 1000),
      metadata: { website: p.website, twitter: p.twitter },
    })),
  };
}
