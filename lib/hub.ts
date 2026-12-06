import "server-only";
import type { PublicState, Seat } from "./game";

// In-process fan-out used when running without Supabase: pushes every state
// change to connected browsers and tracks who is connected.

type Listener = { seat: Seat | null; send: (event: string, data: unknown) => void };

const g = globalThis as unknown as {
  __unoChessHub?: Map<string, Set<Listener>>;
  __unoChessGone?: Map<string, { A?: number; B?: number }>;
};
const rooms = (g.__unoChessHub ??= new Map());
/** When each seat's last connection closed (server ms), per game. */
const gone = (g.__unoChessGone ??= new Map());

/** How long a seat has been without any connection, in ms (0 if connected or never seen leaving). */
export function offlineFor(code: string, seat: Seat, now = Date.now()) {
  if (presenceOf(code)[seat]) return 0;
  const since = gone.get(code)?.[seat];
  return since ? now - since : 0;
}

export function presenceOf(code: string) {
  const set = rooms.get(code);
  const list = set ? [...set] : [];
  return {
    A: list.some((l) => l.seat === "A"),
    B: list.some((l) => l.seat === "B"),
    spectators: list.filter((l) => l.seat === null).length,
    offlineSince: gone.get(code) ?? {},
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
  if (listener.seat) {
    const g2 = { ...(gone.get(code) ?? {}) };
    delete g2[listener.seat];
    gone.set(code, g2);
  }
  broadcast(code, "presence", presenceOf(code));
  return () => {
    set!.delete(listener);
    const seat = listener.seat;
    if (seat && ![...set!].some((l) => l.seat === seat)) {
      gone.set(code, { ...(gone.get(code) ?? {}), [seat]: Date.now() });
    }
    if (set!.size === 0) rooms.delete(code);
    broadcast(code, "presence", presenceOf(code));
  };
}

export function publish(code: string, state: PublicState, version: number) {
  broadcast(code, "state", { state, version, now: Date.now() });
}
