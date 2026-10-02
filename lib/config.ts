/**
 * ─── WHERE TO PASTE YOUR LIVE KEYS ───────────────────────────────────────────
 * 1. Set NEXT_PUBLIC_USE_MOCK=false in .env.local (or change the default below).
 * 2. Paste Blockscout keys below or into .env.local. Blockscout works without a
 *    key at low rates; a key raises the limit (sent as ?apikey=...).
 * 3. Solscan key: SOLSCAN_API_KEY in .env.local (server only, used by
 *    app/api/solscan/route.ts so the key never reaches the browser).
 *    Helius alternative: swap the fetch inside that route handler.
 *
 * NEXT_PUBLIC_* values are visible in the browser. For production, proxy the
 * Blockscout calls through a route handler like the Solscan one.
 */
export const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK !== "false";

export const BLOCKSCOUT_API_KEY = process.env.BLOCKSCOUT_PRO_API_KEY ?? "";
export const SOLSCAN_API_KEY = process.env.SOLSCAN_API_KEY ?? "";

export const LEAD_LIMIT = 50;
