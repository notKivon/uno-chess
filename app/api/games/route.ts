import { NextResponse } from "next/server";
import { sanitizeSettings } from "@/lib/cards";
import { newGame } from "@/lib/game";
import { store } from "@/lib/store";
import { cleanName, err, makeCode, newToken } from "@/lib/api";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const settings = sanitizeSettings(body.settings);
  if (typeof settings === "string") return err(settings);
  const name = cleanName(body.name, "Player 1");
  const token = newToken();
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = makeCode();
    const { pub, secret } = newGame(code, settings, name, token);
    if (await store.create(code, pub, secret)) {
      return NextResponse.json({ code, token, seat: "A" });
    }
  }
  return err("Couldn't find a free game code. Try again.", 500);
}
