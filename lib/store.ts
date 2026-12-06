import "server-only";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import type { PublicState, SecretState } from "./game";
import { publish } from "./hub";

export interface StoredGame {
  pub: PublicState;
  secret: SecretState;
  version: number;
}

interface Store {
  create(code: string, pub: PublicState, secret: SecretState): Promise<boolean>;
  get(code: string): Promise<StoredGame | null>;
  /** Version-checked write. Returns false if someone else wrote first. */
  update(code: string, version: number, pub: PublicState, secret: SecretState): Promise<boolean>;
}

// ---------- In-memory store (local development without Supabase) ----------

const g = globalThis as unknown as { __unoChessGames?: Map<string, StoredGame> };
const mem = (g.__unoChessGames ??= new Map());

const memoryStore: Store = {
  async create(code, pub, secret) {
    if (mem.has(code)) return false;
    mem.set(code, { pub, secret, version: 0 });
    return true;
  },
  async get(code) {
    const v = mem.get(code);
    return v ? structuredClone(v) : null;
  },
  async update(code, version, pub, secret) {
    const cur = mem.get(code);
    if (!cur || cur.version !== version) return false;
    mem.set(code, { pub, secret, version: version + 1 });
    publish(code, pub, version + 1);
    return true;
  },
};

// ---------- Supabase store ----------

// Prefer the new secret key; fall back to the names Vercel's Supabase integration may set.
const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const SB_SECRET = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

let client: SupabaseClient | null = null;
export function sb() {
  client ??= createClient(SB_URL!, SB_SECRET!, {
    auth: { persistSession: false },
  });
  return client;
}

const supabaseStore: Store = {
  async create(code, pub, secret) {
    const { error } = await sb().from("games").insert({ code, state: pub, version: 0 });
    if (error) {
      if (error.code === "23505") return false; // code already taken
      throw error;
    }
    const s = await sb().from("game_secrets").insert({ code, secret });
    if (s.error) throw s.error;
    return true;
  },
  async get(code) {
    const [a, b] = await Promise.all([
      sb().from("games").select("state, version").eq("code", code).maybeSingle(),
      sb().from("game_secrets").select("secret").eq("code", code).maybeSingle(),
    ]);
    if (a.error) throw a.error;
    if (b.error) throw b.error;
    if (!a.data || !b.data) return null;
    return { pub: a.data.state, secret: b.data.secret, version: a.data.version };
  },
  async update(code, version, pub, secret) {
    const { data, error } = await sb().rpc("update_game", {
      p_code: code, p_version: version, p_state: pub, p_secret: secret,
    });
    if (error) throw error;
    return data === true;
  },
};

export const usingSupabase = Boolean(SB_URL && SB_SECRET);
export const store: Store = usingSupabase ? supabaseStore : memoryStore;
