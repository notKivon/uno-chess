import { NextResponse } from "next/server";
import { seatForToken } from "@/lib/game";
import { store } from "@/lib/store";
import { err, normalizeCode } from "@/lib/api";
import { settleAbandoned } from "@/lib/settle";
import { isSeatOnline } from "@/lib/presence";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = normalizeCode((await params).code);
  const found = await store.get(code);
  if (!found) return err("No game with that code.", 404);
  const game = await settleAbandoned(code, found);
  const token = req.headers.get("x-player-token");
  const [A, B] = await Promise.all([isSeatOnline(code, "A"), isSeatOnline(code, "B")]);
  return NextResponse.json({
    state: game.pub, version: game.version, seat: seatForToken(game.secret, token), now: Date.now(),
    online: { A, B },
  });
}
