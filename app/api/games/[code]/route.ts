import { NextResponse } from "next/server";
import { seatForToken } from "@/lib/game";
import { store } from "@/lib/store";
import { err, normalizeCode } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = normalizeCode((await params).code);
  const game = await store.get(code);
  if (!game) return err("No game with that code.", 404);
  const token = req.headers.get("x-player-token");
  return NextResponse.json({ state: game.pub, version: game.version, seat: seatForToken(game.secret, token), now: Date.now() });
}
