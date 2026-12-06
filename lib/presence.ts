import "server-only";
import type { Seat } from "./game";
import { offlineFor as hubOfflineFor, presenceOf } from "./hub";
import { sb, usingSupabase } from "./store";

const STALE_MS = 20_000;

/** Record that a player is still here (Supabase mode; local mode tracks live streams instead). */
export async function touchSeat(code: string, seat: Seat) {
  if (!usingSupabase) return;
  const { error } = await sb().from("game_presence").upsert({ code, seat, last_seen: new Date().toISOString() });
  if (error) throw error;
}

/** How long a seat has been disconnected, in ms (0 if connected or unknown). */
export async function offlineFor(code: string, seat: Seat): Promise<number> {
  if (!usingSupabase) return hubOfflineFor(code, seat);
  const { data, error } = await sb().from("game_presence").select("last_seen").eq("code", code).eq("seat", seat).maybeSingle();
  if (error) throw error;
  if (!data) return 0;
  const age = Date.now() - new Date(data.last_seen).getTime();
  return age < STALE_MS ? 0 : age;
}

export async function isSeatOnline(code: string, seat: Seat): Promise<boolean> {
  if (!usingSupabase) return presenceOf(code)[seat];
  const { data, error } = await sb().from("game_presence").select("last_seen").eq("code", code).eq("seat", seat).maybeSingle();
  if (error) throw error;
  return !!data && Date.now() - new Date(data.last_seen).getTime() < STALE_MS;
}
