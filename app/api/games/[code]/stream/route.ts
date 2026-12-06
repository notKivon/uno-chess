import { seatForToken } from "@/lib/game";
import { store, usingSupabase } from "@/lib/store";
import { presenceOf, subscribe } from "@/lib/hub";
import { err, normalizeCode } from "@/lib/api";
import { settleAbandoned } from "@/lib/settle";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Server-sent events for local play. Deployed builds use Supabase Realtime instead.
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  if (usingSupabase) return err("Live updates come from Supabase Realtime on this server.", 404);
  const code = normalizeCode((await params).code);
  const found = await store.get(code);
  if (!found) return err("No game with that code.", 404);
  const game = await settleAbandoned(code, found);
  const seat = seatForToken(game.secret, new URL(req.url).searchParams.get("t"));

  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) =>
        controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      send("state", { state: game.pub, version: game.version, now: Date.now() });
      const unsubscribe = subscribe(code, { seat, send });
      send("presence", presenceOf(code));
      const ping = setInterval(() => { try { controller.enqueue(enc.encode(": ping\n\n")); } catch { cleanup(); } }, 15000);
      cleanup = () => { clearInterval(ping); unsubscribe(); cleanup = () => {}; };
      req.signal.addEventListener("abort", () => { cleanup(); try { controller.close(); } catch {} });
    },
    cancel() { cleanup(); },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
    },
  });
}
