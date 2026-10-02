"use client";

import { useEffect, useMemo, useState } from "react";
import { RefreshCw, Radar, Search } from "lucide-react";
import ChainSelector from "../components/chainselector";
import LeadsTable from "../components/leadstable";
import { useChainStatuses, useFetchLeads } from "../hooks/useFetchLeads";
import { CHAINS, getChain } from "../lib/chains";
import { USE_MOCK } from "../lib/config";
import type { ChainId } from "../types/types";

type SortKey = "newest" | "oldest" | "name";

function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export default function Page() {
  const [chainId, setChainId] = useState<ChainId>("base");
  const [missingOnly, setMissingOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("newest");

  const now = useNow(30_000);
  const chain = getChain(chainId);
  const statuses = useChainStatuses();
  const { leads, loading, error, updatedAt, refresh } = useFetchLeads(chainId);

  const missingCount = useMemo(() => leads.filter((l) => !l.hasWebsite).length, [leads]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = leads.filter((l) => {
      if (missingOnly && l.hasWebsite) return false;
      if (!q) return true;
      return l.name.toLowerCase().includes(q) || l.symbol.toLowerCase().includes(q) || l.address.toLowerCase().includes(q);
    });
    const time = (iso: string) => +new Date(iso);
    return rows.sort((a, b) =>
      sort === "name" ? a.name.localeCompare(b.name) : sort === "oldest" ? time(a.deployedAt) - time(b.deployedAt) : time(b.deployedAt) - time(a.deployedAt),
    );
  }, [leads, missingOnly, query, sort]);

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <Radar className="size-7 text-emerald-400" />
            <h1 className="text-3xl font-bold tracking-tight">Deploy Radar</h1>
            {USE_MOCK && (
              <span className="rounded-full bg-amber-400/10 px-2.5 py-1 text-xs font-medium text-amber-300 ring-1 ring-amber-400/30">Mock data</span>
            )}
          </div>
          <p className="mt-2 max-w-xl text-zinc-400">
            Freshly verified contracts on {chain.label}, decoded for name, socials and website, so you can reach out before the project has a site.
          </p>
        </div>
        <div className="text-right">
          <p className="text-3xl font-bold text-emerald-400">{loading && leads.length === 0 ? "…" : missingCount}</p>
          <p className="text-sm text-zinc-500">of {leads.length} launches have no website</p>
        </div>
      </header>

      <ChainSelector chains={CHAINS} active={chainId} onChange={setChainId} statuses={statuses} />

      <section className="my-6 flex flex-wrap items-center gap-3">
        <label className="relative min-w-[16rem] flex-1">
          <span className="sr-only">Search by project name or contract address</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search project name, symbol or contract hash"
            className="w-full rounded-lg border border-zinc-800 bg-zinc-900/60 py-2.5 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-400/60 focus:outline-none"
          />
        </label>

        <button
          role="switch"
          aria-checked={missingOnly}
          onClick={() => setMissingOnly((v) => !v)}
          className="flex items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 text-sm text-zinc-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
        >
          <span className={`relative h-5 w-9 rounded-full transition-colors ${missingOnly ? "bg-emerald-500" : "bg-zinc-700"}`}>
            <span className={`absolute top-0.5 size-4 rounded-full bg-white transition-all ${missingOnly ? "left-[1.125rem]" : "left-0.5"}`} />
          </span>
          Show only projects missing websites
        </button>

        <label className="flex items-center gap-2 text-sm text-zinc-400">
          Sort
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 text-zinc-200 focus:border-emerald-400/60 focus:outline-none"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="name">Name A to Z</option>
          </select>
        </label>

        <button
          onClick={refresh}
          disabled={loading}
          className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 text-sm text-zinc-300 transition-colors hover:border-zinc-700 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
        >
          <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
          {updatedAt ? `Updated ${new Date(updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Refresh"}
        </button>
      </section>

      <LeadsTable leads={visible} chain={chain} loading={loading} error={error} now={now} filtered={missingOnly || query.trim() !== ""} />
    </main>
  );
}
