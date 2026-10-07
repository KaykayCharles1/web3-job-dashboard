import type { ConstructorFields, DecodeSource } from "../types/types";
import { normalizeWebsite } from "./format";

interface AbiParam { name?: string; type: string; components?: AbiParam[] }
interface NamedArg { name: string; value: unknown }

type FieldKey = keyof ConstructorFields;
const FIELD_KEYS: FieldKey[] = ["name", "symbol", "website", "twitter", "imageUri"];
// Fields we are allowed to guess from a value's shape when the parameter name is unknown.
const CONTENT_KEYS = ["twitter", "website", "imageUri"] as const;

/* ───────────── 1. Name matching ───────────── */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

// Normalised (lowercase, no underscores) so `_socialX`, `socialX`, `name_` all match.
const ALIASES: Record<FieldKey, string[]> = {
  name: ["name", "tokenname", "projectname"],
  symbol: ["symbol", "tokensymbol", "ticker"],
  website: ["socialwebsite", "website", "websiteurl", "weburl", "homepage", "site", "socialsite"],
  twitter: ["socialx", "socialtwitter", "twitter", "twitterurl", "twitterlink", "twitterhandle", "x", "xurl", "xlink", "xhandle"],
  imageUri: ["imageuri", "image", "imageurl", "logo", "logouri", "logourl", "icon", "iconuri", "tokenimage"],
};

function fieldForName(name: string): FieldKey | undefined {
  const key = norm(name);
  return FIELD_KEYS.find((f) => ALIASES[f].includes(key));
}

export function mapNamedArgs(args: NamedArg[]): ConstructorFields {
  const out: ConstructorFields = {};
  for (const arg of args) {
    if (typeof arg.value !== "string" || !arg.value.trim()) continue;
    const field = fieldForName(arg.name);
    if (field && !out[field]) out[field] = arg.value.trim();
  }
  return out;
}
const hasFields = (f: ConstructorFields) => Object.values(f).some(Boolean);

/** Every string inside a value, however deeply nested (tuples, arrays, JSON-looking strings). */
function flattenStrings(value: unknown, depth = 0): string[] {
  if (depth > 4) return [];
  if (typeof value === "string") {
    const t = value.trim();
    if (t.startsWith("[") || t.startsWith("{")) {
      try {
        return flattenStrings(JSON.parse(t), depth + 1);
      } catch {
        /* not JSON, treat as plain text */
      }
    }
    return t ? [t] : [];
  }
  if (Array.isArray(value)) return value.flatMap((v) => flattenStrings(v, depth + 1));
  if (value && typeof value === "object") return Object.values(value).flatMap((v) => flattenStrings(v, depth + 1));
  return [];
}

/**
 * Named parameters first. Then, for X / website / image that no parameter name
 * covered, look at the shape of the remaining values (this is what catches links
 * hidden inside a `socials_` tuple). A parameter that IS named website but is
 * empty is respected: we do not go hunting for a different link.
 */
function fromArgs(args: NamedArg[]): ConstructorFields {
  const fields = mapNamedArgs(args);
  const declared = new Set(args.map((a) => fieldForName(a.name)));
  const used = new Set(Object.values(fields));
  const leftovers = args.flatMap((a) => flattenStrings(a.value)).filter((s) => !used.has(s));
  const guessed = classifyStrings(leftovers);
  for (const key of CONTENT_KEYS) {
    if (!fields[key] && !declared.has(key) && guessed[key]) fields[key] = guessed[key];
  }
  return fields;
}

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

const ARRAY_RE = /^(.*)\[(\d*)\]$/;
const MAX_ITEMS = 256;

function isDynamic(p: AbiParam): boolean {
  if (p.type === "string" || p.type === "bytes" || p.type.endsWith("[]")) return true;
  const fixed = p.type.match(ARRAY_RE);
  if (fixed) return isDynamic({ ...p, type: fixed[1] });
  if (p.type === "tuple") return (p.components ?? []).some(isDynamic);
  return false;
}
/** Head slots a param occupies (static tuples / fixed arrays span several). */
function slotCount(p: AbiParam): number {
  if (isDynamic(p)) return 1;
  const fixed = p.type.match(ARRAY_RE);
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

/**
 * `pos` is where this param's head slot sits; `base` is the start of the enclosing
 * tuple / array body. Dynamic values store an offset (relative to `base`) there.
 */
function decodeValue(hex: string, p: AbiParam, base: number, pos: number): unknown {
  if (isDynamic(p)) {
    const off = toInt(word(hex, pos));
    return off === null ? null : decodeAt(hex, p, base + off);
  }
  return decodeAt(hex, p, pos); // static values live inline
}

function decodeAt(hex: string, p: AbiParam, at: number): unknown {
  if (p.type === "string" || p.type === "bytes") {
    const data = readDynamic(hex, at);
    return data === null ? null : p.type === "string" ? utf8(data) : "0x" + data;
  }
  const arr = p.type.match(ARRAY_RE);
  if (arr) {
    const inner: AbiParam = { ...p, type: arr[1] };
    let count: number;
    let start = at;
    if (arr[2] === "") {
      const len = toInt(word(hex, at));
      if (len === null || len > MAX_ITEMS) return null;
      count = len;
      start = at + 32;
    } else {
      count = Number(arr[2]);
      if (count > MAX_ITEMS) return null;
    }
    const step = slotCount(inner) * 32;
    return Array.from({ length: count }, (_, i) => decodeValue(hex, inner, start, start + i * step));
  }
  if (p.type === "tuple") {
    let pos = at;
    return (p.components ?? []).map((c) => {
      const v = decodeValue(hex, c, at, pos);
      pos += slotCount(c) * 32;
      return v;
    });
  }
  const w = word(hex, at);
  return w ? decodeStatic(p.type, w) : null;
}

/** Decodes constructor calldata (no selector) against the constructor's ABI inputs. */
export function decodeConstructorArgs(inputs: AbiParam[], rawHex: string): NamedArg[] | null {
  const hex = cleanHex(rawHex);
  if (!isHex(hex)) return null;
  const out: NamedArg[] = [];
  let pos = 0;
  for (let i = 0; i < inputs.length; i++) {
    const p = inputs[i];
    if (word(hex, pos) === null) return null;
    out.push({ name: p.name || `arg${i}`, value: decodeValue(hex, p, 0, pos) });
    pos += slotCount(p) * 32;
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
    // A website must be a real site: Telegram, Discord, linktr.ee etc. are skipped here.
    else if (!out.website && /^(https?:\/\/|www\.)/i.test(s) && normalizeWebsite(s)) out.website = s;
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
  const fields: ConstructorFields = {};
  let source = "none" as DecodeSource;

  // Only fills gaps, so an earlier (more trustworthy) source is never overwritten.
  const fill = (extra: ConstructorFields, src: DecodeSource) => {
    for (const k of FIELD_KEYS) {
      if (!fields[k] && extra[k]) {
        fields[k] = extra[k];
        if (source === "none") source = src;
      }
    }
  };

  // a) Blockscout's own decoding first.
  fill(fromArgs(fromBlockscoutDecoded(input.decodedArgs)), "blockscout");

  const hex = input.constructorArgsHex?.trim();
  if (!hex) return { fields, source };

  // b) Decode the raw hex with the verified ABI, including tuples and arrays, to fill what is still missing.
  if (FIELD_KEYS.some((k) => !fields[k]) && Array.isArray(input.abi)) {
    const ctor = (input.abi as { type?: string; inputs?: AbiParam[] }[]).find((i) => i.type === "constructor");
    if (ctor?.inputs?.length) {
      const decoded = decodeConstructorArgs(ctor.inputs, hex);
      if (decoded) fill(fromArgs(decoded), "abi");
    }
  }

  // c) Last resort when nothing at all was found: infer everything from content.
  if (!hasFields(fields)) fill(classifyStrings(scanForStrings(hex)), "heuristic");

  return { fields, source };
}