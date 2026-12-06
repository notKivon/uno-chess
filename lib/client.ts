"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { Action, PREDICTABLE, PublicState, Seat, predict } from "./game";

const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
// Prefer the publishable key; fall back to the name Vercel's Supabase integration may set.
const SB_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const realtime = SB_URL && SB_KEY ? createClient(SB_URL, SB_KEY, { auth: { persistSession: false } }) : null;

/** Identifies this browser tab's actions. */
const TAB_ID = Math.random().toString(36).slice(2, 10);

const tokenKey = (code: string) => `unochess:token:${code}`;
const memTokens = new Map<string, string>();

export function getToken(code: string): string | null {
  try { return localStorage.getItem(tokenKey(code)) ?? memTokens.get(code) ?? null; } catch { return memTokens.get(code) ?? null; }
}
export function saveToken(code: string, token: string) {
  memTokens.set(code, token);
  try {
    localStorage.setItem(tokenKey(code), token);
    localStorage.setItem("unochess:last", code);
  } catch { /* private mode: seat lasts this tab only */ }
}
export function getLastGame(): string | null {
  try {
    const code = localStorage.getItem("unochess:last");
    return code && localStorage.getItem(tokenKey(code)) ? code : null;
  } catch { return null; }
}

export function getName(): string {
  try { return localStorage.getItem("unochess:name") ?? ""; } catch { return ""; }
}
export function saveName(name: string) {
  try { localStorage.setItem("unochess:name", name); } catch { /* ignore */ }
}

export async function postJSON<T>(url: string, body: unknown, token?: string | null): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { "x-player-token": token } : {}) },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status}).`);
  return data as T;
}

export interface Presence {
  A: boolean; B: boolean; spectators: number;
  /** Server time (ms) each seat was last seen leaving, while it's disconnected. */
  offlineSince: { A?: number; B?: number };
}
interface Snapshot { state: PublicState; version: number; seat: Seat | null }

export function useGame(code: string) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  /** serverTime ≈ Date.now() + offset */
  const offsetRef = useRef(0);
  const [presence, setPresenceRaw] = useState<Presence | null>(null);
  /** When we first noticed each seat offline (server time), for when the server doesn't say. */
  const seenGone = useRef<{ A?: number; B?: number }>({});
  const setPresence = useCallback((p: Omit<Presence, "offlineSince"> & { offlineSince?: Presence["offlineSince"] } | null) => {
    if (!p) { setPresenceRaw(null); return; }
    const now = Date.now() + offsetRef.current;
    const since: Presence["offlineSince"] = {};
    for (const s of ["A", "B"] as const) {
      if (p[s]) { delete seenGone.current[s]; continue; }
      seenGone.current[s] ??= now;
      since[s] = p.offlineSince?.[s] ?? seenGone.current[s];
    }
    setPresenceRaw({ A: p.A, B: p.B, spectators: p.spectators, offlineSince: since });
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [token, setTokenState] = useState<string | null>(null);
  const seatRef = useRef<Seat | null>(null);
  /** Latest state confirmed by the server. */
  const baseRef = useRef<Snapshot | null>(null);
  /** Our actions sent but not yet confirmed, in order. Shown on top of the server state. */
  const pendingRef = useRef<{ id: number; action: Action }[]>([]);
  const nextId = useRef(0);
  /** Requests go out one at a time so the server applies them in click order. */
  const chainRef = useRef<Promise<unknown>>(Promise.resolve());
  const snapRef = useRef<Snapshot | null>(null);

  useEffect(() => setTokenState(getToken(code)), [code]);

  /** Redraw: server state with our unconfirmed actions replayed on top. */
  const render = useCallback(() => {
    const base = baseRef.current;
    if (!base) return;
    let state = base.state;
    if (base.seat) {
      for (const { action } of pendingRef.current) {
        if (!PREDICTABLE.includes(action.type)) continue;
        const r = predict(state, base.seat, action, Date.now() + offsetRef.current);
        if (typeof r !== "string") state = r.pub;
      }
    }
    const shown = { ...base, state };
    snapRef.current = shown;
    setSnap(shown);
  }, []);

  const accept = useCallback((s: Snapshot, serverNow?: number) => {
    if (serverNow) offsetRef.current = serverNow - Date.now();
    if (baseRef.current && s.version < baseRef.current.version) return; // stale
    baseRef.current = s;
    // Drop predictions the server has already applied (it may tell us via the live update before
    // the action's own response arrives), so they aren't replayed twice.
    const done = s.seat ? s.state.lastCid?.[s.seat] : undefined;
    if (done) {
      const [tab, n] = done.split(":");
      if (tab === TAB_ID) pendingRef.current = pendingRef.current.filter((p) => p.id > Number(n));
    }
    seatRef.current = s.seat;
    render();
  }, [render]);

  const refresh = useCallback(async () => {
    try {
      const t = getToken(code);
      const res = await fetch(`/api/games/${code}`, { headers: t ? { "x-player-token": t } : {}, cache: "no-store" });
      if (res.status === 404) { setNotFound(true); return; }
      if (!res.ok) return;
      const data = await res.json();
      accept({ state: data.state, version: data.version, seat: data.seat }, data.now);
    } catch { /* offline blip; the next update retries */ }
  }, [code, accept]);

  // Live updates + presence.
  useEffect(() => {
    refresh();
    const cleanups: (() => void)[] = [];

    if (realtime) {
      const me = crypto.randomUUID();
      const channel = realtime.channel(`game:${code}`, { config: { presence: { key: me } } });
      const syncPresence = () => {
        const all = Object.values(channel.presenceState<{ seat: Seat | null }>()).flat();
        setPresence({
          A: all.some((p) => p.seat === "A"),
          B: all.some((p) => p.seat === "B"),
          spectators: all.filter((p) => !p.seat).length,
        });
      };
      channel
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "games", filter: `code=eq.${code}` },
          (payload) => {
            const row = payload.new as { state: PublicState; version: number };
            accept({ state: row.state, version: row.version, seat: seatRef.current });
          })
        .on("presence", { event: "sync" }, syncPresence)
        .subscribe((status) => {
          if (status === "SUBSCRIBED") channel.track({ seat: seatRef.current });
        });
      // Re-announce presence once we know (or change) our seat.
      const retrack = setInterval(() => { channel.track({ seat: seatRef.current }); }, 5000);
      const poll = setInterval(refresh, 10000); // safety net if a realtime message is missed
      cleanups.push(() => { clearInterval(retrack); clearInterval(poll); realtime.removeChannel(channel); });
    } else {
      let es: EventSource | null = null;
      const open = () => {
        es?.close();
        es = new EventSource(`/api/games/${code}/stream${token ? `?t=${encodeURIComponent(token)}` : ""}`);
        es.addEventListener("state", (e) => {
          const d = JSON.parse((e as MessageEvent).data);
          accept({ state: d.state, version: d.version, seat: seatRef.current }, d.now);
        });
        es.addEventListener("presence", (e) => setPresence(JSON.parse((e as MessageEvent).data)));
        es.onerror = () => {
          setPresence(null);
          // EventSource gives up for good on some errors; reopen it ourselves.
          if (es?.readyState === EventSource.CLOSED) setTimeout(open, 1500);
        };
      };
      // Close the stream as the tab goes away so the other player sees us leave right away
      // (and the browser's per-host connection limit isn't eaten by dead streams).
      const onHide = () => { es?.close(); es = null; };
      const onShow = () => { if (!es) { open(); refresh(); } };
      open();
      window.addEventListener("pagehide", onHide);
      window.addEventListener("pageshow", onShow);
      cleanups.push(() => {
        es?.close();
        window.removeEventListener("pagehide", onHide);
        window.removeEventListener("pageshow", onShow);
      });
    }

    // Deployed mode: heartbeats let the server know this seat is still in use.
    if (realtime && token) {
      const ping = () => postJSON(`/api/games/${code}/ping`, {}, token).catch(() => {});
      ping();
      const id = setInterval(ping, 8000);
      cleanups.push(() => clearInterval(id));
    }

    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    cleanups.push(() => window.removeEventListener("focus", onFocus));
    return () => cleanups.forEach((f) => f());
  }, [code, token, refresh, accept, setPresence]);

  const send = useCallback(async (action: Action) => {
    setError(null);
    const cur = snapRef.current;
    // Reject obviously invalid moves locally, without a round trip.
    if (cur?.seat && PREDICTABLE.includes(action.type)) {
      const check = predict(cur.state, cur.seat, action, Date.now() + offsetRef.current);
      // A draw can't be predicted once the known cards run out; let the server do it.
      if (typeof check === "string" && action.type !== "draw") { setError(check); return false; }
    }
    const entry = { id: nextId.current++, action };
    pendingRef.current = [...pendingRef.current, entry];
    render(); // show it immediately

    const run = async () => {
      try {
        const s = await postJSON<Snapshot & { now: number }>(`/api/games/${code}/action`, { action, cid: `${TAB_ID}:${entry.id}` }, getToken(code));
        pendingRef.current = pendingRef.current.filter((p) => p.id !== entry.id);
        accept(s, s.now);
        return true;
      } catch (e) {
        pendingRef.current = pendingRef.current.filter((p) => p.id !== entry.id);
        setError((e as Error).message);
        render();
        refresh();
        return false;
      }
    };
    const result = chainRef.current.then(run, run);
    chainRef.current = result;
    return result;
  }, [code, accept, refresh, render]);

  const join = useCallback(async (name: string) => {
    setError(null);
    try {
      const r = await postJSON<{ token: string }>(`/api/games/${code}/join`, { name, token: getToken(code) });
      saveToken(code, r.token);
      setTokenState(r.token);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }, [code, refresh]);

  const rejoin = useCallback(async (seat: Seat) => {
    setError(null);
    try {
      const r = await postJSON<{ token: string }>(`/api/games/${code}/rejoin`, { seat });
      saveToken(code, r.token);
      setTokenState(r.token);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }, [code, refresh]);

  /** Claim the win after the opponent has been gone too long. Quiet on failure; the caller retries. */
  const claimAbandon = useCallback(async () => {
    try {
      const s = await postJSON<Snapshot & { now: number }>(`/api/games/${code}/abandon`, {}, getToken(code));
      accept(s, s.now);
      return true;
    } catch { return false; }
  }, [code, accept]);

  const serverNow = useCallback(() => Date.now() + offsetRef.current, []);

  return { snap, presence, error, setError, notFound, send, join, rejoin, claimAbandon, serverNow };
}

/** Re-renders every `ms` while `active`. */
export function useTick(active: boolean, ms = 250) {
  const [, setN] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setN((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [active, ms]);
}
