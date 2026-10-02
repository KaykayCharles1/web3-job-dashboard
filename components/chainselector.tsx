"use client";

import type { ChainConfig, ChainId, ChainStatus, ConnectionState } from "../types/types";

const DOT: Record<ConnectionState, string> = {
  checking: "bg-zinc-600 animate-pulse",
  online: "bg-emerald-400",
  syncing: "bg-amber-400 animate-pulse",
  offline: "bg-red-500",
};
const LABEL: Record<ConnectionState, string> = {
  checking: "Checking",
  online: "Online",
  syncing: "Syncing",
  offline: "Offline",
};

interface Props {
  chains: ChainConfig[];
  active: ChainId;
  onChange: (id: ChainId) => void;
  statuses: Record<ChainId, ChainStatus>;
}

export default function ChainSelector({ chains, active, onChange, statuses }: Props) {
  return (
    <div role="tablist" aria-label="Blockchain network" className="flex gap-2 overflow-x-auto pb-1">
      {chains.map((chain) => {
        const st = statuses[chain.id];
        const selected = chain.id === active;
        const detail = [LABEL[st.state], st.detail, st.latencyMs ? `${st.latencyMs}ms` : null].filter(Boolean).join(" · ");
        return (
          <button
            key={chain.id}
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(chain.id)}
            className={`group flex min-w-[9.5rem] shrink-0 flex-col items-start gap-1 rounded-lg border px-4 py-2.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${
              selected
                ? "border-emerald-400/50 bg-emerald-400/[0.07] text-zinc-50"
                : "border-zinc-800 bg-zinc-900/50 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
            }`}
          >
            <span className="text-sm font-semibold">{chain.label}</span>
            <span className="flex items-center gap-1.5 text-xs text-zinc-500">
              <span className={`size-1.5 rounded-full ${DOT[st.state]}`} />
              {detail}
            </span>
          </button>
        );
      })}
    </div>
  );
}
