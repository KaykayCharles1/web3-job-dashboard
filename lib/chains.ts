import type { ChainConfig } from "../types/types";

/**
 * Global Chain Configuration mapped to the Universal Blockscout Pro API
 * 
 * EVM chains hit the central endpoint, distinguished by their official network chainId.
 * Solana remains independent via Solscan's dedicated pipeline endpoints.
 */
export const CHAINS: ChainConfig[] = [
  {
    id: "robinhood",
    label: "Robinhood Chain",
    kind: "evm",
    chainId: 4663, // The official EVM identity code for Robinhood's mainnet network
    explorerUrl: "http://robinhoodchain.blockscout.com",
    addressPath: "/address/",
  },
  {
    id: "arc",
    label: "Arc Network",
    kind: "evm",
    chainId: 5042, // The official EVM identity code for Arc mainnet network
    explorerUrl: "https://explorer.arc.io",
    addressPath: "/address/",
  },
  {
    id: "base",
    label: "Base",
    kind: "evm",
    chainId: 8453, // The global mainnet chain ID for the Base L2 network
    explorerUrl: "https://base.blockscout.com",
    addressPath: "/address/",
  },
  {
    id: "ethereum",
    label: "Ethereum",
    kind: "evm",
    chainId: 1, // The foundational global mainnet chain ID for Ethereum L1
    explorerUrl: "https://eth.blockscout.com",
    addressPath: "/address/",
  },
  {
    id: "solana",
    label: "Solana",
    kind: "solana",
    explorerUrl: "https://solscan.io",
    addressPath: "/token/",
  },
];

export const getChain = (id: string) => CHAINS.find((c) => c.id === id) ?? CHAINS[0];
