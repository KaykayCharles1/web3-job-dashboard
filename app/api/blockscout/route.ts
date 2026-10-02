import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Server-side proxy so BLOCKSCOUT_PRO_API_KEY (in .env.local) never reaches the browser.
 * Usage from the client:
 *   /api/blockscout?chain=8453&action=list
 *   /api/blockscout?chain=8453&action=detail&address=0x...
 *   /api/blockscout?chain=8453&action=status
 */
const BASE = "https://api.blockscout.com";

// Only these networks (Ethereum, Base, Robinhood, Arc) can be queried.
const ALLOWED_CHAINS = new Set(["1", "8453", "4663", "5042"]);
const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

export async function GET(req: NextRequest) {
  const key = process.env.BLOCKSCOUT_PRO_API_KEY;
  if (!key) {
    return NextResponse.json({ error: "BLOCKSCOUT_PRO_API_KEY is not set" }, { status: 500 });
  }

  const params = req.nextUrl.searchParams;
  const chain = params.get("chain") ?? "";
  const action = params.get("action") ?? "";

  if (!ALLOWED_CHAINS.has(chain)) {
    return NextResponse.json({ error: "Unsupported chain" }, { status: 400 });
  }

  let path: string;
  switch (action) {
    case "list":
      path = "/api/v2/smart-contracts/"; // default order is newest verified first
      break;
    case "status":
      path = "/api/v2/main-page/indexing-status";
      break;
    case "detail": {
      const address = params.get("address") ?? "";
      if (!ADDRESS_RE.test(address)) {
        return NextResponse.json({ error: "Invalid address" }, { status: 400 });
      }
      path = `/api/v2/smart-contracts/${address}`;
      break;
    }
    default:
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }

  const url = new URL(`${BASE}/${chain}${path}`);
  url.searchParams.set("apikey", key);

  try {
    const res = await fetch(url, { cache: "no-store" });
    const data = await res.json().catch(() => ({ error: "Blockscout returned a non-JSON response" }));
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: "Blockscout request failed" }, { status: 502 });
  }
}