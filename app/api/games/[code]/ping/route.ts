import { NextResponse } from "next/server";
import { seatForToken } from "@/lib/game";
import { store } from "@/lib/store";
import { touchSeat } from "@/lib/presence";
import { err, normalizeCode } from "@/lib/api";

export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = normalizeCode((await params).code);
  const game = await store.get(code);
  if (!game) return err("No game with that code.", 404);
  const seat = seatForToken(game.secret, req.headers.get("x-player-token"));
  if (seat) await touchSeat(code, seat);
  return NextResponse.json({ ok: true });
}
