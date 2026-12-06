import { NextResponse } from "next/server";
import { joinGame, seatForToken } from "@/lib/game";
import { store } from "@/lib/store";
import { cleanName, err, newToken, normalizeCode } from "@/lib/api";

export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = normalizeCode((await params).code);
  const body = await req.json().catch(() => ({}));
  for (let attempt = 0; attempt < 5; attempt++) {
    const game = await store.get(code);
    if (!game) return err("No game with that code. Check it and try again.", 404);
    const existing = seatForToken(game.secret, body.token);
    if (existing) return NextResponse.json({ code, token: body.token, seat: existing });
    const token = newToken();
    const pub = structuredClone(game.pub);
    const secret = structuredClone(game.secret);
    const name = cleanName(body.name, "Player 2");
    const problem = joinGame(pub, secret, name === pub.seats.A.name ? `${name} 2` : name, token);
    if (problem) return err(problem, 409);
    if (await store.update(code, game.version, pub, secret)) {
      return NextResponse.json({ code, token, seat: "B" });
    }
  }
  return err("The game was busy. Try joining again.", 409);
}
