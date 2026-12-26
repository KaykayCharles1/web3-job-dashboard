import { NextRequest, NextResponse } from "next/server";
import { checkTeamAccess } from "@/utils/teamAuth";

export const dynamic = "force-dynamic";
export const maxDuration = 30; // the throttle below can queue calls for a moment

const BASE = "https://api.blockscout.com";
const ALLOWED_CHAINS = new Set(["1", "8453", "4663", "5042"]);
const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

/**
 * Chains that should use a chain's own free Blockscout host instead of the PRO API
 * (no key, lower limits). Base needs a paid PRO plan. After testing
 * https://base.blockscout.com/api/v2/smart-contracts in your browser, you can
 * enable it by uncommenting the line below.
 */
const FREE_INSTANCE_HOSTS: Record<string, string> = {
  // "8453": "https://base.blockscout.com",
};

// How long each kind of response is reused (milliseconds).
const TTL = { list: 60_000, status: 120_000, detail: 24 * 60 * 60_000, error: 30_000 };
const MAX_CACHE_ENTRIES = 2000;
const MIN_GAP_MS = 250; // about 4 upstream calls per second (the free plan allows 5)

interface Entry {
  expires: number;
  status: number;
  body: unknown;
}

const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<Entry>>();
let nextSlot = 0;

/** Spaces upstream calls out so bursts never exceed the plan's requests-per-second limit. */
async function throttle() {
  const now = Date.now();
  const start = Math.max(now, nextSlot);
  nextSlot = start + MIN_GAP_MS;
  if (start > now) await new Promise((resolve) => setTimeout(resolve, start - now));
}

async function fetchUpstream(url: URL, ttlOk: number): Promise<Entry> {
  await throttle();
  try {
    const res = await fetch(url, { cache: "no-store" });
    const body = await res.json().catch(() => ({ error: "Blockscout returned a non-JSON response" }));
    return { expires: Date.now() + (res.ok ? ttlOk : TTL.error), status: res.status, body };
  } catch (e) {
    const reason = e instanceof Error ? e.message : "network error";
    const code = (e as { cause?: { code?: string } }).cause?.code;
    return {
      expires: Date.now() + 5_000,
      status: 502,
      body: { error: `Could not reach Blockscout (${reason}${code ? `: ${code}` : ""})` },
    };
  }
}

async function cached(key: string, url: URL, ttlOk: number): Promise<{ entry: Entry; hit: boolean }> {
  const existing = cache.get(key);
  if (existing && existing.expires > Date.now()) return { entry: existing, hit: true };

  let pending = inflight.get(key);
  if (!pending) {
    pending = fetchUpstream(url, ttlOk)
      .then((fresh) => {
        // Provider failing (credits gone, outage) but we hold an older good answer: keep serving it.
        const result =
          fresh.status >= 400 && existing?.status === 200 ? { ...existing, expires: Date.now() + TTL.error } : fresh;
        if (!cache.has(key) && cache.size >= MAX_CACHE_ENTRIES) {
          const oldest = cache.keys().next().value;
          if (oldest !== undefined) cache.delete(oldest);
        }
        cache.set(key, result);
        return result;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, pending);
  }
  return { entry: await pending, hit: false };
}

function upstreamUrl(chain: string, path: string, apiKey: string): URL {
  const free = FREE_INSTANCE_HOSTS[chain];
  if (free) return new URL(`${free}${path}`);
  const url = new URL(`${BASE}/${chain}${path}`);
  url.searchParams.set("apikey", apiKey);
  return url;
}

export async function GET(req: NextRequest) {
  const access = checkTeamAccess(req);
  if (access === "unconfigured") {
    return NextResponse.json({ error: "TEAM_ACCESS_CODE is not set on the server" }, { status: 500 });
  }
  if (access === "denied") {
    return NextResponse.json({ error: "Wrong or missing team code" }, { status: 401 });
  }

  const apiKey = process.env.BLOCKSCOUT_PRO_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "BLOCKSCOUT_PRO_API_KEY is not set" }, { status: 500 });
  }

  const params = req.nextUrl.searchParams;
  const chain = params.get("chain") ?? "";
  const action = params.get("action") ?? "";
  if (!ALLOWED_CHAINS.has(chain)) {
    return NextResponse.json({ error: "Unsupported chain" }, { status: 400 });
  }

  let path: string;
  let ttl: number;
  let address = "";
  switch (action) {
    case "list":
      path = "/api/v2/smart-contracts/"; // default order is newest verified first
      ttl = TTL.list;
      break;
    case "status":
      path = "/api/v2/main-page/indexing-status";
      ttl = TTL.status;
      break;
    case "detail":
      address = (params.get("address") ?? "").toLowerCase();
      if (!ADDRESS_RE.test(address)) {
        return NextResponse.json({ error: "Invalid address" }, { status: 400 });
      }
      path = `/api/v2/smart-contracts/${address}`;
      ttl = TTL.detail;
      break;
    default:
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }

  const { entry, hit } = await cached(`${chain}:${action}:${address}`, upstreamUrl(chain, path, apiKey), ttl);
  return NextResponse.json(entry.body, { status: entry.status, headers: { "x-cache": hit ? "HIT" : "MISS" } });
}