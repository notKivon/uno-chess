import { NextResponse } from "next/server";
import { act, Action, seatForToken } from "@/lib/game";
import { store } from "@/lib/store";
import { err, normalizeCode } from "@/lib/api";

export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = normalizeCode((await params).code);
  const body = await req.json().catch(() => null);
  const action = body?.action as Action | undefined;
  if (!action || typeof action.type !== "string") return err("Missing action.");
  for (let attempt = 0; attempt < 5; attempt++) {
    const game = await store.get(code);
    if (!game) return err("No game with that code.", 404);
    const seat = seatForToken(game.secret, req.headers.get("x-player-token"));
    if (!seat) return err("You're watching this game, so you can't make moves.", 403);
    const result = act(game.pub, game.secret, seat, action);
    if (typeof result === "string") return err(result, 422);
    if (typeof body.cid === "string" && body.cid.length < 64) {
      result.pub.lastCid = { ...(result.pub.lastCid ?? {}), [seat]: body.cid };
    }
    if (await store.update(code, game.version, result.pub, result.secret)) {
      return NextResponse.json({ state: result.pub, version: game.version + 1, seat, now: Date.now() });
    }
  }
  return err("The game was busy. Try that again.", 409);
}
