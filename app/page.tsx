"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch, readTeamCode, saveTeamCode } from "@/utils/api";
import { RefreshCw, Radar, Search } from "lucide-react";
import ChainSelector from "@/components/chainselector";
import LeadsTable from "@/components/leadstable";
import TeamCodeGate from "@/components/teamcodegate";
import Toggle from "@/components/toggle";
import { useBookmarks } from "@/hooks/useBookmarks";
import { useChainStatuses, useFetchLeads } from "@/hooks/useFetchLeads";
import { CHAINS, getChain } from "@/lib/chains";
import { USE_MOCK } from "@/lib/config";
import type { ChainId } from "@/types/types";



type SortKey = "newest" | "oldest" | "name";
type View = "live" | "saved";

function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

function Dashboard() {
  const [view, setView] = useState<View>("live");
  const [chainId, setChainId] = useState<ChainId>("base");
  const [missingOnly, setMissingOnly] = useState(false);
  const [hasXOnly, setHasXOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("newest");

  const now = useNow(30_000);
  const chain = getChain(chainId);
  const statuses = useChainStatuses();
  const { leads, loading, error, updatedAt, refresh } = useFetchLeads(chainId);
  const bookmarks = useBookmarks();

  // The list the filters and sorting work on: live feed or saved projects.
  const source = useMemo(
    () => (view === "live" ? leads : bookmarks.items.map((b) => b.lead)),
    [view, leads, bookmarks.items],
  );

  // Leads you can actually pitch: no website, but reachable on X
  const reachableCount = useMemo(() => source.filter((l) => !l.hasWebsite && l.twitter).length, [source]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = source.filter((l) => {
      if (missingOnly && l.hasWebsite) return false;
      if (hasXOnly && !l.twitter) return false;
      if (!q) return true;
      return l.name.toLowerCase().includes(q) || l.symbol.toLowerCase().includes(q) || l.address.toLowerCase().includes(q);
    });
    const time = (iso: string) => +new Date(iso);
    return rows.sort((a, b) =>
      sort === "name" ? a.name.localeCompare(b.name) : sort === "oldest" ? time(a.deployedAt) - time(b.deployedAt) : time(b.deployedAt) - time(a.deployedAt),
    );
  }, [source, missingOnly, hasXOnly, query, sort]);

  const statLoading = view === "live" ? loading && leads.length === 0 : bookmarks.loading;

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
            {view === "live"
              ? `Freshly verified contracts on ${chain.label}, decoded for name, socials and website, so you can reach out before the project has a site.`
              : "Projects you and your team saved. Statuses are shared with everyone who has the team code."}
          </p>
        </div>
        <div className="text-right">
          <p className="text-3xl font-bold text-emerald-400">{statLoading ? "…" : reachableCount}</p>
          <p className="text-sm text-zinc-500">
            of {source.length} {view === "live" ? "launches" : "saved projects"} have no website but an X account
          </p>
        </div>
      </header>

      <div role="tablist" aria-label="View" className="mb-6 inline-flex rounded-lg border border-zinc-800 bg-zinc-900/60 p-1">
        {(["live", "saved"] as const).map((v) => (
          <button
            key={v}
            role="tab"
            aria-selected={view === v}
            onClick={() => setView(v)}
            className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 ${
              view === v ? "bg-emerald-400/10 text-emerald-300" : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {v === "live" ? "Live feed" : `Saved (${bookmarks.items.length})`}
          </button>
        ))}
      </div>

      {view === "live" && <ChainSelector chains={CHAINS} active={chainId} onChange={setChainId} statuses={statuses} />}

      {bookmarks.error && !bookmarks.locked && (
        <p className="mt-4 rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300">{bookmarks.error}</p>
      )}

      {view === "saved" && bookmarks.locked ? (
        <div className="mt-8">
          <TeamCodeGate onSubmit={bookmarks.unlock} error={bookmarks.error} />
        </div>
      ) : (
        <>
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

            <Toggle label="Show only projects missing websites" checked={missingOnly} onChange={setMissingOnly} />
            <Toggle label="Show only projects with an X account" checked={hasXOnly} onChange={setHasXOnly} />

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

            {view === "live" && (
              <button
                onClick={refresh}
                disabled={loading}
                className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 text-sm text-zinc-300 transition-colors hover:border-zinc-700 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
              >
                <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
                {updatedAt ? `Updated ${new Date(updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Refresh"}
              </button>
            )}
          </section>

          <LeadsTable
            leads={visible}
            loading={view === "live" ? loading : bookmarks.loading}
            error={view === "live" ? error : null}
            now={now}
            filtered={missingOnly || hasXOnly || query.trim() !== ""}
            savedIds={bookmarks.savedIds}
            onToggleSave={bookmarks.toggle}
            savedView={view === "saved"}
            statuses={bookmarks.statusById}
            onStatusChange={bookmarks.setStatus}
          />
        </>
      )}
    </main>
  );
}

export default function Page() {
  const [state, setState] = useState<"checking" | "locked" | "open">("checking");
  const [error, setError] = useState<string | null>(null);

  const check = useCallback(async () => {
    try {
      const res = await apiFetch("/api/auth");
      if (res.ok) {
        setState("open");
        setError(null);
        return;
      }
      setState("locked");
      setError(
        res.status === 500
          ? "The server is missing TEAM_ACCESS_CODE."
          : readTeamCode()
            ? "That team code was not accepted."
            : null,
      );
    } catch {
      setState("locked");
      setError("Could not reach the server.");
    }
  }, []);

  useEffect(() => {
    check();
  }, [check]);

  if (state === "checking") {
    return (
      <main className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <p className="text-zinc-500">Loading…</p>
      </main>
    );
  }
  if (state === "locked") {
    return (
      <main className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <TeamCodeGate
          error={error}
          onSubmit={(code) => {
            saveTeamCode(code);
            check();
          }}
        />
      </main>
    );
  }
  return <Dashboard />;
}