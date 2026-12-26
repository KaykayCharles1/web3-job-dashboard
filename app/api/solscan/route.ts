import { NextRequest, NextResponse } from "next/server";
import { checkTeamAccess } from "@/utils/teamAuth";

export const dynamic = "force-dynamic";

/**
 * Server-side proxy so SOLSCAN_API_KEY (in .env.local) never reaches the browser.
 * Helius alternative: replace the fetch below with a DAS call
 * (https://mainnet.helius-rpc.com/?api-key=$HELIUS_API_KEY) and map the result
 * to the same { data: SolscanToken[] } shape.
 */
export async function GET(req: NextRequest) {
  const access = checkTeamAccess(req);
  if (access === "unconfigured") return NextResponse.json({ error: "TEAM_ACCESS_CODE is not set on the server" }, { status: 500 });
  if (access === "denied") return NextResponse.json({ error: "Wrong or missing team code" }, { status: 401 });
  
  const key = process.env.SOLSCAN_API_KEY; // ← paste your key in .env.local
  if (!key) return NextResponse.json({ error: "SOLSCAN_API_KEY is not set" }, { status: 500 });

  // Solscan only accepts fixed page sizes (10/20/30/40/60/100).
  const pageSize = req.nextUrl.searchParams.has("ping") ? 10 : 60;
  const url = `https://pro-api.solscan.io/v2.0/token/list?sort_by=created_time&sort_order=desc&page=1&page_size=${pageSize}`;

  try {
    const res = await fetch(url, { headers: { token: key }, cache: "no-store" });
    return NextResponse.json(await res.json(), { status: res.status });
  } catch {
    return NextResponse.json({ error: "Solscan request failed" }, { status: 502 });
  }
}
