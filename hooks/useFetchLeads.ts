"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LEAD_LIMIT, USE_MOCK } from "../lib/config";
import { CHAINS, getChain } from "../lib/chains";
import { extractLeadFields } from "../utils/decoder";
import { normalizeTwitter, normalizeWebsite, resolveImage } from "../utils/format";
import { apiFetch } from "../utils/api";
import { buildMockBlockscout, buildMockSolscan } from "../utils/mock";
import type {
  BlockscoutDetail, BlockscoutListItem, ChainConfig, ChainId, ChainStatus,
  ConstructorFields, DecodeSource, Lead, SolscanToken,
} from "../types/types";

/* ───────────── helpers ───────────── */
const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => { clearTimeout(t); reject(new DOMException("Aborted", "AbortError")); }, { once: true });
  });

async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const res = await apiFetch(url, { signal });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      if (body?.error) detail = String(body.error);
    } catch {
      /* not JSON */
    }
    throw new Error(`${res.status} ${detail}`);
  }
  return res.json() as Promise<T>;
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await fn(items[i]);
      }
    }),
  );
  return results;
}

const str = (v: unknown) => (typeof v === "string" ? v : undefined);

function buildLead(p: {
  chainId: ChainId; address: string; deployedAt: string; contractName?: string | null;
  fields: ConstructorFields; source: DecodeSource;
}): Lead {
  const websiteUrl = normalizeWebsite(p.fields.website);
  return {
    id: `${p.chainId}:${p.address}`,
    chainId: p.chainId,
    address: p.address,
    deployedAt: p.deployedAt,
    name: p.fields.name || p.contractName || "Unnamed contract",
    symbol: p.fields.symbol ?? "",
    imageUrl: resolveImage(p.fields.imageUri),
    twitter: normalizeTwitter(p.fields.twitter),
    twitterRaw: p.fields.twitter ?? "",
    websiteUrl,
    websiteRaw: p.fields.website ?? "",
    hasWebsite: websiteUrl !== null,
    source: p.source,
  };
}

function leadFromBlockscout(chain: ChainConfig, item: any, detail: any): Lead {
  const { fields, source } = extractLeadFields({
    decodedArgs: detail.decoded_constructor_args,
    abi: detail.abi,
    constructorArgsHex: detail.constructor_args || detail.constructorArguments,
  });
  return buildLead({
    chainId: chain.id,
    address: item.address?.hash || item.address || "",
    deployedAt: detail.verified_at || new Date().toISOString(),
    contractName: detail.name || detail.contractName,
    fields,
    source,
  });
}

const detailCache = new Map<string, BlockscoutDetail>();

async function fetchEvmLeads(chain: ChainConfig, signal: AbortSignal): Promise<Lead[]> {
  let items: any[] = [];
  let loadDetail: (item: any) => Promise<any | null>;

  if (USE_MOCK) {
    await sleep(350 + Math.random() * 450, signal);
    const mock = buildMockBlockscout(chain.id, Date.now());
    items = mock.items;
    loadDetail = async (it) => mock.details[it.address.hash] ?? null;
  } else {
    const list = await getJson<{ items: BlockscoutListItem[] }>(
      `/api/blockscout?chain=${chain.chainId}&action=list`, signal
    );
    
    // Skip contracts with no constructor args: there is nothing to decode, and it saves a request each.
    items = (list.items ?? []).filter((it) => it.has_constructor_args);

    loadDetail = async (it) => {
      const cacheKey = `${chain.chainId}:${it.address.hash}`;
      const known = detailCache.get(cacheKey);
      if (known) return known;
      try {
        const detail = await getJson<BlockscoutDetail>(
          `/api/blockscout?chain=${chain.chainId}&action=detail&address=${it.address.hash}`,
          signal,
        );
        detailCache.set(cacheKey, detail);
        return detail;
      } catch {
        return null;
      }
    };
  }

  const top = items.slice(0, LEAD_LIMIT);
  const details = await mapWithConcurrency(top, 6, loadDetail); 
  return top.flatMap((item, i) => (details[i] ? [leadFromBlockscout(chain, item, details[i]!)] : []));
}

async function fetchSolanaLeads(chain: ChainConfig, signal: AbortSignal): Promise<Lead[]> {
  let tokens: SolscanToken[];
  if (USE_MOCK) {
    await sleep(350 + Math.random() * 450, signal);
    tokens = buildMockSolscan(Date.now()).data;
  } else {
    tokens = (await getJson<{ data: SolscanToken[] }>("/api/solscan", signal)).data || [];
  }
  return tokens.flatMap((t) => leadFromSolscan(chain, t) ?? []).slice(0, LEAD_LIMIT);
}

function leadFromSolscan(chain: ChainConfig, t: SolscanToken): Lead | null {
  const address = t.address ?? t.token_address;
  if (!address) return null;
  const meta = t.metadata ?? {};
  const ext = (meta.extensions ?? {}) as Record<string, unknown>;
  const fields: ConstructorFields = {
    name: t.name ?? str(meta.name),
    symbol: t.symbol ?? str(meta.symbol),
    imageUri: t.icon ?? str(meta.image),
    website: str(meta.website) ?? str(t.website) ?? str(ext.website),
    twitter: str(meta.twitter) ?? str(t.twitter) ?? str(ext.twitter),
  };
  return buildLead({
    chainId: chain.id,
    address,
    deployedAt: new Date((t.created_time ?? Date.now() / 1000) * 1000).toISOString(),
    fields,
    source: "metadata",
  });
}

async function fetchLeads(chainId: ChainId, signal: AbortSignal): Promise<Lead[]> {
  const chain = getChain(chainId);
  const leads = chain.kind === "solana" ? await fetchSolanaLeads(chain, signal) : await fetchEvmLeads(chain, signal);
  return leads.sort((a, b) => +new Date(b.deployedAt) - +new Date(a.deployedAt)).slice(0, LEAD_LIMIT);
}

interface LeadsState { leads: Lead[]; loading: boolean; error: string | null; updatedAt: number | null }

export function useFetchLeads(chainId: ChainId, refreshMs = 120_000) {
  const [state, setState] = useState<LeadsState>({ leads: [], loading: true, error: null, updatedAt: null });
  const runRef = useRef<(silent: boolean) => Promise<void>>(async () => {});

  useEffect(() => {
    const ctrl = new AbortController();
    const run = async (silent: boolean) => {
      if (!silent) setState({ leads: [], loading: true, error: null, updatedAt: null });
      else setState((s) => ({ ...s, loading: true }));
      try {
        const leads = await fetchLeads(chainId, ctrl.signal);
        if (!ctrl.signal.aborted) setState({ leads, loading: false, error: null, updatedAt: Date.now() });
      } catch (e) {
        if (ctrl.signal.aborted) return;
        setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : "Could not load leads" }));
      }
    };
    runRef.current = run;
    run(false);
    const id = setInterval(() => run(true), refreshMs);
    return () => { ctrl.abort(); clearInterval(id); };
  }, [chainId, refreshMs]);

  const refresh = useCallback(() => runRef.current(true), []);
  return { ...state, refresh };
}

async function pingChain(chain: ChainConfig, signal: AbortSignal): Promise<ChainStatus> {
  if (USE_MOCK) {
    await sleep(150 + Math.random() * 300, signal);
    const latencyMs = 40 + Math.round(Math.random() * 90);
    return chain.id === "arc"
      ? { state: "syncing", latencyMs, detail: "87% indexed" }
      : { state: "online", latencyMs };
  }
  const started = performance.now();
  try {
    if (chain.kind === "solana") {
      await getJson("/api/solscan?ping=1", signal);
      return { state: "online", latencyMs: Math.round(performance.now() - started) };
    }
    const s = await getJson<{ finished_indexing?: boolean; indexed_blocks_ratio?: string | number }>(
      `/api/blockscout?chain=${chain.chainId}&action=status`, signal);

    const latencyMs = Math.round(performance.now() - started);
    if (s.finished_indexing === false) {
      const pct = Math.round(Number(s.indexed_blocks_ratio ?? 0) * 100);
      return { state: "syncing", latencyMs, detail: `${pct}% indexed` };
    }
    return { state: "online", latencyMs };
  } catch {
    return { state: "offline" };
  }
}

export function useChainStatuses(intervalMs = 300_000) {
  const [statuses, setStatuses] = useState<Record<ChainId, ChainStatus>>(
    () => Object.fromEntries(CHAINS.map((c) => [c.id, { state: "checking" }])) as Record<ChainId, ChainStatus>,
  );

  useEffect(() => {
    const ctrl = new AbortController();
    const check = () =>
      CHAINS.forEach(async (chain) => {
        try {
          const status = await pingChain(chain, ctrl.signal);
          if (!ctrl.signal.aborted) setStatuses((s) => ({ ...s, [chain.id]: status }));
        } catch { /* aborted */ }
      });
    check();
    const id = setInterval(check, intervalMs);
    return () => { ctrl.abort(); clearInterval(id); };
  }, [intervalMs]);

  return statuses;
}
