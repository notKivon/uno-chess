import "server-only";
import { ABANDON_MS, abandonGame, Seat } from "./game";
import { offlineFor } from "./presence";
import { store, StoredGame } from "./store";

/**
 * Ends a game nobody is around to finish: a player gone for ABANDON_MS while the other stayed
 * loses; if both left within ABANDON_MS of each other and are both gone that long, it ends with
 * no winner. Called whenever someone looks at the game. Returns the (possibly updated) game.
 */
export async function settleAbandoned(code: string, game: StoredGame): Promise<StoredGame> {
  if (game.pub.status !== "playing") return game;
  const [a, b] = await Promise.all([offlineFor(code, "A"), offlineFor(code, "B")]);
  let loser: Seat | null | undefined; // undefined = nothing to settle
  if (a > 0 && b > 0) {
    // Both gone: did the first to leave sit out a full grace period while the other was still here?
    const [first, firstGone, secondGone] = a >= b ? (["A", a, b] as const) : (["B", b, a] as const);
    if (firstGone - secondGone >= ABANDON_MS) loser = first;
    else if (secondGone >= ABANDON_MS) loser = null;
  } else if (a >= ABANDON_MS) loser = "A";
  else if (b >= ABANDON_MS) loser = "B";
  if (loser === undefined) return game;

  const result = abandonGame(game.pub, game.secret, loser);
  if (typeof result === "string") return game;
  if (await store.update(code, game.version, result.pub, result.secret)) {
    return { pub: result.pub, secret: result.secret, version: game.version + 1 };
  }
  return (await store.get(code)) ?? game; // someone else wrote first; use theirs
}
