// Plays many random games through the rules engine to shake out crashes.
// Run: npx tsx scripts/simulate.ts
import { defaultSettings, CARD_KEYS } from "../lib/cards";
import { act, colorOfSeat, joinGame, newGame, reviveCandidates, canReviveOn, Action, PublicState, SecretState } from "../lib/game";
import { colorOf, targets, typeOf } from "../lib/chess";

function pick<T>(a: T[]): T { return a[Math.floor(Math.random() * a.length)]; }

let finished = 0, reverses = 0, revives = 0, totalTurns = 0;
for (let g = 0; g < 300; g++) {
  const s = defaultSettings();
  if (g % 2) for (const k of CARD_KEYS) s.enabled[k] = true;
  let { pub, secret } = newGame("TEST", s, "A", "ta") as { pub: PublicState; secret: SecretState };
  if (g % 3 === 0) s.timer = { minutes: 1, increment: 0 };
  if (joinGame(pub, secret, "B", "tb")) throw new Error("join failed");
  if (typeof act(pub, secret, "B", { type: "start" }) !== "string") throw new Error("guest could start");
  const started = act(pub, secret, "A", { type: "start" }, 0);
  if (typeof started === "string") throw new Error(started);
  ({ pub, secret } = started);
  for (let step = 0; step < 4000 && pub.status === "playing"; step++) {
    const seat = pub.turn;
    const me = colorOfSeat(pub, seat);
    let a: Action;
    if (pub.phase === "draw") a = { type: "draw" };
    else if (pub.phase === "wild") a = { type: "wild", n: 1 + Math.floor(Math.random() * s.wildMax) };
    else if (pub.phase === "revive") {
      const t = typeOf(pick(reviveCandidates(pub, me)));
      const sqs = pub.board.map((_, i) => i).filter((i) => canReviveOn(pub, t, i));
      a = { type: "revive", piece: t, square: pick(sqs) }; revives++;
    } else {
      const pos = { board: pub.board, castling: pub.castling, ep: pub.ep };
      const moves: { from: number; to: number }[] = [];
      pub.board.forEach((p, i) => { if (p && colorOf(p) === me) for (const t of targets(pos, i)) moves.push({ from: i, to: t }); });
      // prefer king captures to make games end
      const kill = moves.find((m) => pub.board[m.to]?.[1] === "k");
      a = { type: "move", ...(kill ?? pick(moves)), promotion: pick(["q", "n"] as const) };
    }
    const before = pub.reversals;
    const r = act(pub, secret, seat, a, step * 10);
    if (typeof r === "string") throw new Error(`Game ${g} step ${step}: ${r} for ${JSON.stringify(a)} phase=${pub.phase}`);
    // Sanity checks
    const kings = r.pub.board.filter((p) => p?.[1] === "k").length;
    if (r.pub.status === "playing" && kings !== 2) throw new Error(`king count ${kings}`);
    if (r.pub.seats.A.color === r.pub.seats.B!.color) throw new Error("same colors");
    const pieces = r.pub.board.filter(Boolean).length + r.pub.captured.w.length + r.pub.captured.b.length;
    if (pieces !== 32) throw new Error(`piece count ${pieces}`);
    if (r.pub.reversals > before) reverses++;
    ({ pub, secret } = r);
    // wrong-seat action must be rejected
    if (pub.status === "playing" && typeof act(pub, secret, pub.turn === "A" ? "B" : "A", { type: "draw" }, step * 10) !== "string") throw new Error("out of turn accepted");
  }
  if (pub.status === "finished") finished++;
  // Rematch returns to the lobby
  const re = act(pub, secret, "B", { type: "rematch" });
  if (typeof re === "string" || re.pub.status !== "waiting") throw new Error("rematch failed");
  totalTurns += pub.turnNumber;
}
// Clock: flag falls after the time runs out
{
  const s = defaultSettings(); s.timer = { minutes: 1, increment: 5 };
  const { pub, secret } = newGame("T", s, "A", "a"); joinGame(pub, secret, "B", "b");
  const st = act(pub, secret, "A", { type: "start" }, 1000) as { pub: PublicState; secret: SecretState };
  if (typeof act(st.pub, st.secret, "A", { type: "timeout" }, 30_000) !== "string") throw new Error("early timeout accepted");
  const t = act(st.pub, st.secret, otherSeatOf(st.pub.turn), { type: "timeout" }, 62_000);
  if (typeof t === "string" || t.pub.status !== "finished" || t.pub.winner === st.pub.turn) throw new Error("timeout failed");
  console.log("clock ok:", t.pub.winReason);
}
function otherSeatOf(s: "A" | "B") { return s === "A" ? "B" : "A"; }
console.log({ finished, of: 300, reverses, revives, avgTurns: Math.round(totalTurns / 300) });
