"use client";

import { useState } from "react";
import { ArrowUpRight, AtSign, Check, Copy, Globe, ImageOff, Inbox, ServerCrash } from "lucide-react";
import { shortAddress, timeAgo } from "../utils/format";
import type { ChainConfig, Lead } from "../types/types";

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked (non-secure context) */
    }
  }
  return (
    <button
      onClick={copy}
      aria-label={copied ? "Address copied" : "Copy contract address"}
      className="rounded p-1 text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-zinc-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
    >
      {copied ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
    </button>
  );
}

function Logo({ src, name }: { src: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="grid size-9 place-items-center rounded-full bg-zinc-800 text-zinc-500">
        {src ? <ImageOff className="size-4" /> : <span className="text-xs font-semibold">{name.slice(0, 1).toUpperCase()}</span>}
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={`${name} logo`}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="size-9 rounded-full bg-zinc-800 object-cover"
    />
  );
}

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 8 }, (_, i) => (
        <tr key={i} className="border-t border-zinc-800/70">
          {Array.from({ length: 7 }, (_, j) => (
            <td key={j} className="px-4 py-4">
              <div className="h-4 w-full max-w-[8rem] animate-pulse rounded bg-zinc-800" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

interface Props {
  leads: Lead[];
  chain: ChainConfig;
  loading: boolean;
  error: string | null;
  now: number;
  filtered: boolean;
}

export default function LeadsTable({ leads, chain, loading, error, now, filtered }: Props) {
  const head = "px-4 py-3 text-left text-xs font-medium text-zinc-500";
  const mono = "font-[family-name:var(--font-mono)]";

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/40">
      {error && (
        <div className="flex items-center gap-2 border-b border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          <ServerCrash className="size-4 shrink-0" />
          {error}. Showing the last successful result; it retries automatically.
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[60rem] text-sm">
          <thead className="bg-zinc-900/80">
            <tr>
              <th className={head}>Time deployed</th>
              <th className={head}>Logo</th>
              <th className={head}>Project</th>
              <th className={head}>Contract</th>
              <th className={head}>Twitter / X</th>
              <th className={head}>Website</th>
              <th className={head}>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading && leads.length === 0 && <SkeletonRows />}
            {leads.map((lead) => (
              <tr key={lead.id} className="border-t border-zinc-800/70 transition-colors hover:bg-zinc-800/30">
                <td
                  className={`whitespace-nowrap px-4 py-3 text-zinc-400 ${
                    lead.hasWebsite ? "" : "shadow-[inset_2px_0_0_0_rgb(52,211,153)]"
                  }`}
                >
                  {timeAgo(lead.deployedAt, now)}
                </td>
                <td className="px-4 py-3"><Logo src={lead.imageUrl} name={lead.name} /></td>
                <td className="px-4 py-3" title={`Fields decoded via: ${lead.source}`}>
                  <div className="font-semibold text-zinc-100">{lead.name}</div>
                  <div className={`${mono} text-xs text-zinc-500`}>{lead.symbol ? `$${lead.symbol}` : "no symbol"}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1">
                    <span className={`${mono} text-xs text-zinc-300`}>{shortAddress(lead.address)}</span>
                    <CopyButton value={lead.address} />
                    <a
                      href={`${chain.explorerUrl}${chain.addressPath}${lead.address}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Open in block explorer"
                      className="rounded p-1 text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-zinc-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
                    >
                      <ArrowUpRight className="size-3.5" />
                    </a>
                  </div>
                </td>
                <td className="px-4 py-3">
                  {lead.twitter ? (
                    <a href={lead.twitter.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-zinc-300 hover:text-emerald-300">
                      <AtSign className="size-3.5" />
                      {lead.twitter.handle}
                    </a>
                  ) : (
                    <span className="text-zinc-600">{lead.twitterRaw ? "Invalid" : "None"}</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {lead.websiteUrl ? (
                    <a href={lead.websiteUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-zinc-300 hover:text-emerald-300">
                      <Globe className="size-3.5" />
                      {new URL(lead.websiteUrl).hostname.replace(/^www\./, "")}
                    </a>
                  ) : (
                    <span className="text-zinc-600">{lead.websiteRaw ? `Invalid: ${lead.websiteRaw.slice(0, 24)}` : "None"}</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {lead.hasWebsite ? (
                    <span className="inline-flex rounded-full bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-400 ring-1 ring-zinc-700">Has Website</span>
                  ) : (
                    <span className="inline-flex rounded-full bg-emerald-400/10 px-2.5 py-1 text-xs font-medium text-emerald-300 ring-1 ring-emerald-400/30">Missing Website</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!loading && leads.length === 0 && !error && (
        <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
          <Inbox className="size-8 text-zinc-600" />
          <p className="font-medium text-zinc-300">No leads match</p>
          <p className="max-w-sm text-sm text-zinc-500">
            {filtered ? "Clear the search or turn off the missing-website filter to see every contract." : "No verified contracts came back for this network yet."}
          </p>
        </div>
      )}
    </div>
  );
}
