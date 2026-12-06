// Card definitions, deck settings and deck construction.

export type CardKey =
  | "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9"
  | "skip" | "reverse" | "draw2" | "draw4" | "wild";

export type CardColor = "red" | "yellow" | "green" | "blue" | "wild";

export interface Card {
  id: number;
  key: CardKey;
  color: CardColor;
}

export const CARD_KEYS: CardKey[] = [
  "0", "1", "2", "3", "4", "5", "6", "7", "8", "9",
  "skip", "reverse", "draw2", "draw4", "wild",
];

/** Counts in a standard 108-card deck. */
export const STANDARD_COUNTS: Record<CardKey, number> = {
  "0": 4, "1": 8, "2": 8, "3": 8, "4": 8, "5": 8, "6": 8, "7": 8, "8": 8, "9": 8,
  skip: 8, reverse: 8, draw2: 8, draw4: 4, wild: 4,
};

/** Default: 4 and up and plain wilds left out to keep turns short. */
export const DEFAULT_ENABLED: Record<CardKey, boolean> = {
  "0": true, "1": true, "2": true, "3": true, "4": false, "5": false,
  "6": false, "7": false, "8": false, "9": false,
  skip: true, reverse: true, draw2: true, draw4: true, wild: false,
};

export type ColorMode = "host-white" | "host-black" | "random";

export interface Settings {
  counts: Record<CardKey, number>;
  enabled: Record<CardKey, boolean>;
  colorMode: ColorMode;
  /** Highest number of moves a wild card lets you pick. */
  wildMax: number;
  /** Chess clock: minutes per player (0 = no clock) and seconds added after each turn. */
  timer: { minutes: number; increment: number };
}

export const TIMER_MINUTES = [0, 1, 3, 5, 10, 15, 30];
export const TIMER_INCREMENTS = [0, 2, 5, 10, 30];

/** Default counts: fewer cards that end your turn without a move than a real Uno deck. */
export const DEFAULT_COUNTS: Record<CardKey, number> = {
  ...STANDARD_COUNTS,
  "0": 2, skip: 3, reverse: 4, draw2: 4, draw4: 2,
};

export function defaultSettings(): Settings {
  return {
    counts: { ...DEFAULT_COUNTS },
    enabled: { ...DEFAULT_ENABLED },
    colorMode: "random",
    wildMax: 3,
    timer: { minutes: 0, increment: 0 },
  };
}

export const MAX_PER_CARD = 40;

export function cardLabel(key: CardKey): string {
  switch (key) {
    case "skip": return "Skip";
    case "reverse": return "Reverse";
    case "draw2": return "+2";
    case "draw4": return "+4";
    case "wild": return "Wild";
    default: return key;
  }
}

export function cardMeaning(key: CardKey, wildMax = 3): string {
  switch (key) {
    case "0": return "Pass";
    case "1": return "1 move";
    case "skip": return "Skip turn";
    case "reverse": return "Swap colours";
    case "draw2": return "Bring back up to 2";
    case "draw4": return "Bring back up to 4";
    case "wild": return `Pick 1–${wildMax} moves`;
    default: return `${key} moves`;
  }
}

/** Clamp and validate settings coming from a client. Returns an error string or the cleaned settings. */
export function sanitizeSettings(input: unknown): Settings | string {
  const base = defaultSettings();
  if (!input || typeof input !== "object") return base;
  const s = input as Partial<Settings>;
  const out: Settings = base;
  for (const k of CARD_KEYS) {
    const c = Number(s.counts?.[k]);
    if (Number.isFinite(c)) out.counts[k] = Math.max(0, Math.min(MAX_PER_CARD, Math.round(c)));
    if (typeof s.enabled?.[k] === "boolean") out.enabled[k] = s.enabled[k]!;
  }
  if (s.colorMode === "host-white" || s.colorMode === "host-black" || s.colorMode === "random") {
    out.colorMode = s.colorMode;
  }
  const wm = Number(s.wildMax);
  if (Number.isFinite(wm)) out.wildMax = Math.max(1, Math.min(9, Math.round(wm)));

  const mins = Number(s.timer?.minutes);
  if (TIMER_MINUTES.includes(mins)) out.timer.minutes = mins;
  const inc = Number(s.timer?.increment);
  if (TIMER_INCREMENTS.includes(inc)) out.timer.increment = inc;

  const active = CARD_KEYS.filter((k) => out.enabled[k] && out.counts[k] > 0);
  if (active.length === 0) return "The deck is empty. Turn on at least one card.";
  const moves = active.some((k) => k === "wild" || (/^\d$/.test(k) && k !== "0"));
  if (!moves) return "Add at least one card that gives moves (1–9 or Wild), or nobody can ever move.";
  return out;
}

const SUIT_COLORS: CardColor[] = ["red", "yellow", "green", "blue"];

export function buildDeck(settings: Settings): Card[] {
  const cards: Card[] = [];
  let id = 0;
  for (const key of CARD_KEYS) {
    if (!settings.enabled[key]) continue;
    const n = settings.counts[key];
    for (let i = 0; i < n; i++) {
      const color: CardColor = key === "wild" || key === "draw4" ? "wild" : SUIT_COLORS[i % 4];
      cards.push({ id: id++, key, color });
    }
  }
  return shuffle(cards);
}

export function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
