import type { ConstructorFields, DecodeSource } from "../types/types";

interface AbiParam { name?: string; type: string; components?: AbiParam[] }
interface NamedArg { name: string; value: unknown }

/* ───────────── 1. Name matching ───────────── */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

// Normalised (lowercase, no underscores) so `_socialX`, `socialX`, `social_x` all match.
const ALIASES: Record<keyof ConstructorFields, string[]> = {
  name: ["name", "tokenname", "projectname"],
  symbol: ["symbol", "tokensymbol", "ticker"],
  website: ["socialwebsite", "website", "websiteurl", "weburl", "homepage", "site", "socialsite"],
  twitter: ["socialx", "socialtwitter", "twitter", "twitterurl", "twitterlink", "twitterhandle", "x", "xurl", "xlink", "xhandle"],
  imageUri: ["imageuri", "image", "imageurl", "logo", "logouri", "logourl", "icon", "iconuri", "tokenimage"],
};

export function mapNamedArgs(args: NamedArg[]): ConstructorFields {
  const out: ConstructorFields = {};
  for (const arg of args) {
    if (typeof arg.value !== "string" || !arg.value.trim()) continue;
    const key = norm(arg.name);
    for (const field of Object.keys(ALIASES) as (keyof ConstructorFields)[]) {
      if (!out[field] && ALIASES[field].includes(key)) out[field] = arg.value.trim();
    }
  }
  return out;
}
const hasFields = (f: ConstructorFields) => Object.values(f).some(Boolean);

/* ───────────── 2. Blockscout's pre-decoded args ───────────── */
// Shape: [[value, { name, type, internalType }], ...]
function fromBlockscoutDecoded(decoded: unknown): NamedArg[] {
  if (!Array.isArray(decoded)) return [];
  return decoded.flatMap((entry): NamedArg[] => {
    if (Array.isArray(entry)) {
      const [value, meta] = entry as [unknown, { name?: string }?];
      return [{ name: meta?.name ?? "", value }];
    }
    if (entry && typeof entry === "object") {
      const e = entry as { name?: string; value?: unknown };
      return [{ name: e.name ?? "", value: e.value }];
    }
    return [];
  });
}

/* ───────────── 3. Raw ABI-encoded hex decoder ───────────── */
const cleanHex = (h: string) => h.replace(/^0x/i, "");
const isHex = (h: string) => /^[0-9a-f]*$/i.test(h) && h.length % 2 === 0;

function word(hex: string, byteOffset: number): string | null {
  const s = byteOffset * 2;
  const w = hex.slice(s, s + 64);
  return w.length === 64 ? w : null;
}
function toInt(w: string | null): number | null {
  if (!w) return null;
  const n = BigInt("0x" + w);
  return n > BigInt(Number.MAX_SAFE_INTEGER) ? null : Number(n);
}
function utf8(hex: string): string {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return new TextDecoder("utf-8").decode(bytes).replace(/\0/g, "").trim();
}
/** Reads a length-prefixed blob (string/bytes tail) starting at byte `offset`. */
function readDynamic(hex: string, offset: number): string | null {
  const len = toInt(word(hex, offset));
  if (len === null) return null;
  const start = (offset + 32) * 2;
  const data = hex.slice(start, start + len * 2);
  return data.length === len * 2 ? data : null;
}

function isDynamic(p: AbiParam): boolean {
  if (p.type === "string" || p.type === "bytes" || p.type.endsWith("[]")) return true;
  const fixed = p.type.match(/^(.*)\[(\d+)\]$/);
  if (fixed) return isDynamic({ ...p, type: fixed[1] });
  if (p.type === "tuple") return (p.components ?? []).some(isDynamic);
  return false;
}
/** Head slots a param occupies (static tuples / fixed arrays span several). */
function slotCount(p: AbiParam): number {
  if (isDynamic(p)) return 1;
  const fixed = p.type.match(/^(.*)\[(\d+)\]$/);
  if (fixed) return Number(fixed[2]) * slotCount({ ...p, type: fixed[1] });
  if (p.type === "tuple") return (p.components ?? []).reduce((n, c) => n + slotCount(c), 0);
  return 1;
}

function decodeStatic(type: string, w: string): unknown {
  if (type === "address") return "0x" + w.slice(24);
  if (type === "bool") return BigInt("0x" + w) !== BigInt(0);
  const int = type.match(/^(u?)int(\d*)$/);
  if (int) {
    const raw = BigInt("0x" + w);
    return (int[1] ? raw : BigInt.asIntN(int[2] ? Number(int[2]) : 256, raw)).toString();
  }
  const fixed = type.match(/^bytes(\d+)$/);
  if (fixed) {
    const hex = w.slice(0, Number(fixed[1]) * 2);
    const text = utf8(hex);
    return /^[\x20-\x7E]+$/.test(text) ? text : "0x" + hex; // bytes32 "strings" are common
  }
  return null;
}

/** Decodes constructor calldata (no selector) against the constructor's ABI inputs. */
export function decodeConstructorArgs(inputs: AbiParam[], rawHex: string): NamedArg[] | null {
  const hex = cleanHex(rawHex);
  if (!isHex(hex)) return null;
  const out: NamedArg[] = [];
  let head = 0;
  for (let i = 0; i < inputs.length; i++) {
    const p = inputs[i];
    const w = word(hex, head);
    if (!w) return null;
    let value: unknown = null;
    if (p.type === "string" || p.type === "bytes") {
      const off = toInt(w);
      if (off === null) return null;
      const data = readDynamic(hex, off);
      if (data === null) return null;
      value = p.type === "string" ? utf8(data) : "0x" + data;
    } else if (slotCount(p) === 1 && !isDynamic(p)) {
      value = decodeStatic(p.type, w);
    }
    head += slotCount(p) * 32;
    out.push({ name: p.name || `arg${i}`, value });
  }
  return out;
}

/* ───────────── 4. Fallback: no ABI, scan hex for strings ───────────── */
/** Walks the head words; any word that is a valid offset to a printable string is collected, in order. */
export function scanForStrings(rawHex: string): string[] {
  const hex = cleanHex(rawHex);
  if (!isHex(hex)) return [];
  const total = hex.length / 2;
  const found: string[] = [];
  let headEnd = Infinity;
  for (let pos = 0; pos + 32 <= total && pos < headEnd; pos += 32) {
    const off = toInt(word(hex, pos));
    if (off === null || off % 32 !== 0 || off < pos + 32 || off + 32 > total) continue;
    const data = readDynamic(hex, off);
    if (data === null) continue;
    headEnd = Math.min(headEnd, off);
    const text = utf8(data);
    if (!text || text.length > 2048 || !/^[\x20-\x7E\u00A0-\uFFFF]+$/.test(text)) continue;
    found.push(text);
  }
  return found;
}

/** Guess field roles from string content when parameter names are unknown. */
export function classifyStrings(strings: string[]): ConstructorFields {
  const out: ConstructorFields = {};
  const plain: string[] = [];
  for (const s of strings) {
    if (!out.twitter && (/(?:^|\/\/|\.)(?:twitter\.com|x\.com)\//i.test(s) || /^@\w{1,15}$/.test(s))) out.twitter = s;
    else if (!out.imageUri && /^(ipfs:\/\/|ar:\/\/|data:image\/|https?:\/\/\S+\.(png|jpe?g|gif|webp|svg)(\?\S*)?$|https?:\/\/\S*\/ipfs\/)/i.test(s)) out.imageUri = s;
    else if (!out.website && /^(https?:\/\/|www\.)/i.test(s)) out.website = s;
    else if (!/^https?:\/\//i.test(s)) plain.push(s);
  }
  if (plain[0]) out.name = plain[0];
  if (plain[1]) out.symbol = plain[1];
  return out;
}

/* ───────────── 5. Public entry point ───────────── */
export function extractLeadFields(input: {
  decodedArgs?: unknown;
  abi?: unknown;
  constructorArgsHex?: string | null;
}): { fields: ConstructorFields; source: DecodeSource } {
  // a) Trust Blockscout's own decoding first.
  const fromApi = mapNamedArgs(fromBlockscoutDecoded(input.decodedArgs));
  if (hasFields(fromApi)) return { fields: fromApi, source: "blockscout" };

  const hex = input.constructorArgsHex?.trim();
  if (!hex) return { fields: {}, source: "none" };

  // b) Decode raw hex with the verified ABI's constructor.
  if (Array.isArray(input.abi)) {
    const ctor = (input.abi as { type?: string; inputs?: AbiParam[] }[]).find((i) => i.type === "constructor");
    if (ctor?.inputs?.length) {
      const decoded = decodeConstructorArgs(ctor.inputs, hex);
      const fields = decoded ? mapNamedArgs(decoded) : {};
      if (hasFields(fields)) return { fields, source: "abi" };
    }
  }

  // c) Last resort: no usable ABI, so infer from content.
  const guessed = classifyStrings(scanForStrings(hex));
  return hasFields(guessed) ? { fields: guessed, source: "heuristic" } : { fields: {}, source: "none" };
}
