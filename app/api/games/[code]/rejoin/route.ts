import { NextResponse } from "next/server";
import { Seat } from "@/lib/game";
import { store } from "@/lib/store";
import { isSeatOnline, touchSeat } from "@/lib/presence";
import { err, newToken, normalizeCode } from "@/lib/api";

// Lets a player who lost their seat (closed a private window, switched device) take it back,
// as long as nobody is currently connected in that seat. The old token stops working.
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = normalizeCode((await params).code);
  const body = await req.json().catch(() => ({}));
  const seat = body.seat as Seat;
  if (seat !== "A" && seat !== "B") return err("Pick a seat to rejoin.");
  for (let attempt = 0; attempt < 5; attempt++) {
    const game = await store.get(code);
    if (!game) return err("No game with that code.", 404);
    if (seat === "B" && !game.pub.seats.B) return err("That seat is empty. Join the game instead.", 409);
    if (await isSeatOnline(code, seat)) {
      return err(`${game.pub.seats[seat]!.name} is still connected. Close the game on the other device first.`, 409);
    }
    const token = newToken();
    const secret = structuredClone(game.secret);
    secret.tokens[seat] = token;
    if (await store.update(code, game.version, game.pub, secret)) {
      await touchSeat(code, seat);
      return NextResponse.json({ code, token, seat });
    }
  }
  return err("The game was busy. Try again.", 409);
}
