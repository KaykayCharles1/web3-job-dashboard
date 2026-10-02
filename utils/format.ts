const SOCIAL_HOSTS = [
  "twitter.com", "x.com", "t.me", "telegram.me", "telegram.org", "discord.gg",
  "discord.com", "instagram.com", "facebook.com", "youtube.com", "linktr.ee",
  "example.com", "example.org",
];

/** Returns a clean https URL, or null when empty / placeholder / a social link. */
export function normalizeWebsite(raw?: string): string | null {
  if (!raw) return null;
  let v = raw.trim();
  if (!v || /^(n\/?a|none|null|undefined|tbd|-+|0x0*)$/i.test(v)) return null;
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  try {
    const u = new URL(v);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (!host.includes(".") || host.length < 4) return null;
    if (SOCIAL_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** Accepts x.com / twitter.com URLs, @handles and bare handles. */
export function normalizeTwitter(raw?: string): { handle: string; url: string } | null {
  if (!raw) return null;
  const v = raw.trim();
  const m =
    v.match(/^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:twitter\.com|x\.com)\/(?:#!\/)?@?([A-Za-z0-9_]{1,15})/i) ??
    v.match(/^@?([A-Za-z0-9_]{1,15})$/);
  if (!m) return null;
  const handle = m[1];
  if (["home", "intent", "share", "i", "search"].includes(handle.toLowerCase())) return null;
  return { handle, url: `https://x.com/${handle}` };
}

/** Turns ipfs://, ar://, bare CIDs and data/http URIs into something an <img> can load. */
export function resolveImage(uri?: string): string | null {
  if (!uri) return null;
  const v = uri.trim();
  if (!v) return null;
  if (/^ipfs:\/\//i.test(v)) return `https://ipfs.io/ipfs/${v.replace(/^ipfs:\/\/(ipfs\/)?/i, "")}`;
  if (/^ar:\/\//i.test(v)) return `https://arweave.net/${v.slice(5)}`;
  if (/^(Qm[1-9A-HJ-NP-Za-km-z]{44}|bafy[a-z2-7]{50,})/.test(v)) return `https://ipfs.io/ipfs/${v}`;
  if (/^https?:\/\//i.test(v) || /^data:image\//i.test(v)) return v;
  return null;
}

export const shortAddress = (a: string) => (a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

export function timeAgo(iso: string, now: number): string {
  const s = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} ${m === 1 ? "min" : "mins"} ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} ${h === 1 ? "hr" : "hrs"} ago`;
  const d = Math.floor(h / 24);
  return `${d} ${d === 1 ? "day" : "days"} ago`;
}
