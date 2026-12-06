import "server-only";
import type { PublicState, Seat } from "./game";

// In-process fan-out used when running without Supabase: pushes every state
// change to connected browsers and tracks who is connected.

type Listener = { seat: Seat | null; send: (event: string, data: unknown) => void };

const g = globalThis as unknown as { __unoChessHub?: Map<string, Set<Listener>> };
const rooms = (g.__unoChessHub ??= new Map());

export function presenceOf(code: string) {
  const set = rooms.get(code);
  const list = set ? [...set] : [];
  return {
    A: list.some((l) => l.seat === "A"),
    B: list.some((l) => l.seat === "B"),
    spectators: list.filter((l) => l.seat === null).length,
  };
}

function broadcast(code: string, event: string, data: unknown) {
  for (const l of rooms.get(code) ?? []) {
    try { l.send(event, data); } catch { /* stream already closed */ }
  }
}

export function subscribe(code: string, listener: Listener) {
  let set = rooms.get(code);
  if (!set) rooms.set(code, (set = new Set()));
  set.add(listener);
  broadcast(code, "presence", presenceOf(code));
  return () => {
    set!.delete(listener);
    if (set!.size === 0) rooms.delete(code);
    broadcast(code, "presence", presenceOf(code));
  };
}

export function publish(code: string, state: PublicState, version: number) {
  broadcast(code, "state", { state, version, now: Date.now() });
}
