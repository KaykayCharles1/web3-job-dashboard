export type ChainId = "robinhood" | "arc" | "ethereum" | "base" | "solana";

export interface ChainConfig {
  id: ChainId;
  label: string;
  kind: "evm" | "solana";
  /** The standard numeric EVM identity code for the network. Optional for non-EVM. */
  chainId?: number; 
  explorerUrl: string;
  /** Path segment between explorerUrl and the address. */
  addressPath: string;
}

export type ConnectionState = "checking" | "online" | "syncing" | "offline";
export interface ChainStatus {
  state: ConnectionState;
  latencyMs?: number;
  detail?: string;
}

export interface ConstructorFields {
  name?: string;
  symbol?: string;
  imageUri?: string;
  twitter?: string;
  website?: string;
}

export type DecodeSource = "blockscout" | "abi" | "heuristic" | "metadata" | "none";

export interface Lead {
  id: string;
  chainId: ChainId;
  address: string;
  /** ISO timestamp. On EVM this is the verification time (see hook notes). */
  deployedAt: string;
  name: string;
  symbol: string;
  imageUrl: string | null;
  twitter: { handle: string; url: string } | null;
  twitterRaw: string;
  websiteUrl: string | null;
  websiteRaw: string;
  hasWebsite: boolean;
  source: DecodeSource;
}

/* ---- Raw API payload shapes (subset of what we read) ---- */
export interface BlockscoutListItem {
  address: { hash: string; name?: string | null };
  verified_at?: string;
  has_constructor_args?: boolean;
}
export interface BlockscoutDetail {
  name?: string | null;
  abi?: unknown;
  constructor_args?: string | null;
  decoded_constructor_args?: unknown;
  verified_at?: string;
}
export interface SolscanToken {
  address?: string;
  token_address?: string;
  name?: string;
  symbol?: string;
  icon?: string;
  created_time?: number; // unix seconds
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
}


export type BookmarkStatus = "to_contact" | "contacted" | "replied" | "passed";
export interface Bookmark {
  leadId: string;
  lead: Lead;
  status: BookmarkStatus;
  note: string;
  savedAt: string;
  updatedAt: string;
}