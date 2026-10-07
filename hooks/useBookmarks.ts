"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Bookmark, BookmarkStatus, Lead } from "@/types/types";

const CODE_KEY = "deploy-radar:team-code";

interface Row {
  lead_id: string;
  lead: Lead;
  status: BookmarkStatus;
  note: string;
  saved_at: string;
  updated_at: string;
}

const fromRow = (r: Row): Bookmark => ({
  leadId: r.lead_id,
  lead: r.lead,
  status: r.status,
  note: r.note,
  savedAt: r.saved_at,
  updatedAt: r.updated_at,
});

function readCode(): string {
  try {
    return localStorage.getItem(CODE_KEY) ?? "";
  } catch {
    return "";
  }
}

function call(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(path, {
    ...init,
    headers: { "content-type": "application/json", "x-team-code": readCode() },
  });
}

async function errorOf(res: Response): Promise<string> {
  try {
    const body = await res.json();
    return body.error ?? `Request failed (${res.status})`;
  } catch {
    return `Request failed (${res.status})`;
  }
}

const NEEDS_CODE = "Enter the team code in the Saved tab to save projects.";

export function useBookmarks() {
  const [items, setItems] = useState<Bookmark[]>([]);
  const [loading, setLoading] = useState(true);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await call("/api/bookmarks");
      if (res.status === 401) {
        setLocked(true);
        setItems([]);
        setError(readCode() ? "That team code was not accepted." : null);
        return;
      }
      if (!res.ok) throw new Error(await errorOf(res));
      const body = await res.json();
      setItems((body.items as Row[]).map(fromRow));
      setLocked(false);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load saved projects");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const unlock = useCallback(
    async (code: string) => {
      try {
        localStorage.setItem(CODE_KEY, code.trim());
      } catch {
        /* storage blocked */
      }
      await load();
    },
    [load],
  );

  const toggle = useCallback(
    async (lead: Lead) => {
      const existing = items.find((b) => b.leadId === lead.id);
      if (existing) {
        setItems((cur) => cur.filter((b) => b.leadId !== lead.id));
        const res = await call(`/api/bookmarks?id=${encodeURIComponent(lead.id)}`, { method: "DELETE" });
        if (!res.ok) {
          setItems((cur) => [existing, ...cur]);
          setError(res.status === 401 ? NEEDS_CODE : await errorOf(res));
        }
        return;
      }
      const now = new Date().toISOString();
      const optimistic: Bookmark = { leadId: lead.id, lead, status: "to_contact", note: "", savedAt: now, updatedAt: now };
      setItems((cur) => [optimistic, ...cur]);
      const res = await call("/api/bookmarks", { method: "POST", body: JSON.stringify({ lead }) });
      if (!res.ok) {
        setItems((cur) => cur.filter((b) => b.leadId !== lead.id));
        setError(res.status === 401 ? NEEDS_CODE : await errorOf(res));
        if (res.status === 401) setLocked(true);
      }
    },
    [items],
  );

  const setStatus = useCallback(
    async (leadId: string, status: BookmarkStatus) => {
      setItems((cur) => cur.map((b) => (b.leadId === leadId ? { ...b, status } : b)));
      const res = await call("/api/bookmarks", { method: "PATCH", body: JSON.stringify({ id: leadId, status }) });
      if (!res.ok) {
        setError(await errorOf(res));
        load(); // resync with the server
      }
    },
    [load],
  );

  const savedIds = useMemo(() => new Set(items.map((b) => b.leadId)), [items]);
  const statusById = useMemo(
    () => Object.fromEntries(items.map((b) => [b.leadId, b.status])) as Record<string, BookmarkStatus>,
    [items],
  );

  return { items, loading, locked, error, savedIds, statusById, toggle, setStatus, unlock, reload: load };
}