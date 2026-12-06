import { NextResponse } from "next/server";
import { ABANDON_MS, abandonGame, otherSeat, seatForToken } from "@/lib/game";
import { store } from "@/lib/store";
import { offlineFor } from "@/lib/presence";
import { err, normalizeCode } from "@/lib/api";

// The remaining player claims the win once their opponent has been gone for ABANDON_MS.
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = normalizeCode((await params).code);
  for (let attempt = 0; attempt < 5; attempt++) {
    const game = await store.get(code);
    if (!game) return err("No game with that code.", 404);
    const seat = seatForToken(game.secret, req.headers.get("x-player-token"));
    if (!seat) return err("Only a player can claim the win.", 403);
    const loser = otherSeat(seat);
    const gone = await offlineFor(code, loser);
    if (gone < ABANDON_MS) {
      return err(gone === 0 ? "Your opponent is connected." : "Your opponent can still come back.", 409);
    }
    const result = abandonGame(game.pub, game.secret, loser);
    if (typeof result === "string") return err(result, 409);
    if (await store.update(code, game.version, result.pub, result.secret)) {
      return NextResponse.json({ state: result.pub, version: game.version + 1, seat, now: Date.now() });
    }
  }
  return err("The game was busy. Try again.", 409);
}
