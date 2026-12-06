// Game state and rules. Runs on the server (authoritative). The client imports
// it for types, move hints and to show its own moves instantly.

import { buildDeck, Card, cardLabel, sanitizeSettings, Settings, shuffle } from "./cards";
import {
  applyMove, Board, Castling, Color, colorOf, hasAnyMove, initialPosition, isPromotion,
  other, Piece, PIECE_NAME, PieceType, rankOf, sqName, targets, typeOf,
} from "./chess";

export type Seat = "A" | "B";
export type EndReason = "king" | "resign" | "time" | "abandon" | "draw" | "bothLeft";

/** How long a player can be disconnected mid-game before they lose. */
export const ABANDON_MS = 3 * 60_000;
export type Phase = "draw" | "moves" | "revive" | "wild";
/** waiting = lobby (host is choosing options / waiting for an opponent). */
export type Status = "waiting" | "playing" | "finished";

export interface SeatInfo {
  name: string;
  color: Color;
}

export interface LogEntry {
  id: number;
  seat: Seat | null;
  text: string;
}

export interface PublicState {
  code: string;
  status: Status;
  settings: Settings;
  seats: { A: SeatInfo; B: SeatInfo | null };
  board: Board;
  castling: Castling;
  ep: number | null;
  /** Pieces each colour has lost, available to bring back with +2/+4. */
  captured: { w: Piece[]; b: Piece[] };
  turn: Seat;
  phase: Phase;
  card: Card | null;
  movesLeft: number;
  reviveLeft: number;
  deckCount: number;
  discardCount: number;
  /** Last client action id applied per seat ("tab:n"), so a browser knows which predictions landed. */
  lastCid?: { A?: string; B?: string };
  /** The next cards to be drawn (top of the deck last), so the drawer's browser can show a draw instantly. */
  upcoming: Card[];
  lastMove: { from: number; to: number; seq: number } | null;
  revived: number[];
  winner: Seat | null;
  winReason: string | null;
  /** Why the game ended. `loser` is who resigned / flagged / left (null for a draw). */
  endReason: EndReason | null;
  loser: Seat | null;
  /** Seat that has offered a draw, if any. */
  drawOffer: Seat | null;
  /** Turn number of each seat's last draw offer, to stop repeated offers in one turn. */
  lastOfferTurn: { A: number; B: number };
  reversals: number;
  turnNumber: number;
  gameNumber: number;
  /** Milliseconds left on each player's clock at `turnStartedAt`. */
  clocks: { A: number; B: number };
  /** Server time (ms) the current turn's clock started; null when no clock is running. */
  turnStartedAt: number | null;
  log: LogEntry[];
  logSeq: number;
}

export interface SecretState {
  deck: Card[];
  discard: Card[];
  tokens: { A: string; B: string | null };
}

export type Action =
  | { type: "draw" }
  | { type: "move"; from: number; to: number; promotion?: PieceType }
  | { type: "revive"; piece: PieceType; square: number }
  | { type: "endRevive" }
  | { type: "wild"; n: number }
  | { type: "resign" }
  | { type: "rematch" }
  | { type: "settings"; settings: Settings }
  | { type: "start" }
  | { type: "timeout" }
  | { type: "offerDraw" }
  | { type: "acceptDraw" }
  | { type: "declineDraw" };

export const otherSeat = (s: Seat): Seat => (s === "A" ? "B" : "A");

/** How many upcoming cards are shared with browsers. */
export const UPCOMING = 8;
export const timerOn = (pub: PublicState) => pub.settings.timer.minutes > 0;

export function newGame(code: string, settings: Settings, hostName: string, hostToken: string) {
  const pos = initialPosition();
  const pub: PublicState = {
    code,
    status: "waiting",
    settings,
    seats: { A: { name: hostName, color: "w" }, B: null },
    board: pos.board,
    castling: pos.castling,
    ep: null,
    captured: { w: [], b: [] },
    turn: "A",
    phase: "draw",
    card: null,
    movesLeft: 0,
    reviveLeft: 0,
    deckCount: 0,
    discardCount: 0,
    upcoming: [],
    lastMove: null,
    revived: [],
    winner: null,
    winReason: null,
    endReason: null,
    loser: null,
    drawOffer: null,
    lastOfferTurn: { A: 0, B: 0 },
    reversals: 0,
    turnNumber: 1,
    gameNumber: 1,
    clocks: { A: settings.timer.minutes * 60_000, B: settings.timer.minutes * 60_000 },
    turnStartedAt: null,
    log: [],
    logSeq: 0,
  };
  const secret: SecretState = { deck: [], discard: [], tokens: { A: hostToken, B: null } };
  return { pub, secret };
}

function log(pub: PublicState, seat: Seat | null, text: string) {
  pub.logSeq += 1;
  pub.log = [...pub.log, { id: pub.logSeq, seat, text }].slice(-80);
}

function resetBoard(pub: PublicState) {
  const pos = initialPosition();
  Object.assign(pub, {
    board: pos.board, castling: pos.castling, ep: null, captured: { w: [], b: [] },
    phase: "draw", card: null, movesLeft: 0, reviveLeft: 0, lastMove: null, revived: [],
    winner: null, winReason: null, endReason: null, loser: null, drawOffer: null, lastOfferTurn: { A: 0, B: 0 },
    reversals: 0, turnNumber: 1, turnStartedAt: null,
    clocks: { A: pub.settings.timer.minutes * 60_000, B: pub.settings.timer.minutes * 60_000 },
  } satisfies Partial<PublicState>);
}

function startGame(pub: PublicState, secret: SecretState, now: number) {
  const s = pub.settings;
  const hostCol: Color = s.colorMode === "host-white" ? "w" : s.colorMode === "host-black" ? "b" : Math.random() < 0.5 ? "w" : "b";
  resetBoard(pub);
  pub.seats.A.color = hostCol;
  pub.seats.B!.color = other(hostCol);
  secret.deck = buildDeck(s);
  secret.discard = [];
  pub.deckCount = secret.deck.length;
  pub.discardCount = 0;
  pub.upcoming = secret.deck.slice(-UPCOMING);
  pub.status = "playing";
  pub.turn = hostCol === "w" ? "A" : "B";
  pub.turnStartedAt = timerOn(pub) ? now : null;
  const w = hostCol === "w" ? pub.seats.A : pub.seats.B!;
  const b = hostCol === "w" ? pub.seats.B! : pub.seats.A;
  log(pub, null, `Game ${pub.gameNumber}: ${w.name} plays white, ${b.name} plays black.`);
  log(pub, null, `${pub.seats[pub.turn]!.name} goes first. Draw a card.`);
}

export function joinGame(pub: PublicState, secret: SecretState, name: string, token: string): string | null {
  if (pub.seats.B) return "This game already has two players. You can still watch it.";
  pub.seats.B = { name, color: other(pub.seats.A.color) };
  secret.tokens.B = token;
  log(pub, "B", `${name} joined.`);
  return null;
}

export function seatForToken(secret: SecretState, token: string | null | undefined): Seat | null {
  if (!token) return null;
  if (secret.tokens.A === token) return "A";
  if (secret.tokens.B === token) return "B";
  return null;
}

/** The colour the given seat currently controls. */
export const colorOfSeat = (pub: PublicState, seat: Seat): Color =>
  seat === "A" ? pub.seats.A.color : pub.seats.B?.color ?? other(pub.seats.A.color);

/** Time left on a seat's clock at `now`. */
export function clockLeft(pub: PublicState, seat: Seat, now: number): number {
  const base = pub.clocks[seat];
  if (pub.status !== "playing" || pub.turn !== seat || pub.turnStartedAt === null) return base;
  return Math.max(0, base - (now - pub.turnStartedAt));
}

function endTurn(pub: PublicState, now: number) {
  if (timerOn(pub) && pub.turnStartedAt !== null) {
    pub.clocks[pub.turn] = clockLeft(pub, pub.turn, now) + pub.settings.timer.increment * 1000;
    pub.turnStartedAt = now;
  }
  pub.turn = otherSeat(pub.turn);
  pub.phase = "draw";
  pub.movesLeft = 0;
  pub.reviveLeft = 0;
  pub.turnNumber += 1;
}

/** One-line description of how a game ended, from a viewer's point of view (null = spectator / log). */
export function endText(pub: PublicState, viewer: Seat | null): string {
  const r = pub.endReason;
  if (!r) return pub.winReason ?? "";
  if (r === "draw") return "Draw agreed";
  if (r === "bothLeft") return "Both players left";
  const name = (s: Seat | null) => (s ? pub.seats[s]?.name ?? "Opponent" : "");
  const winner = pub.winner, loser = pub.loser ?? (winner ? otherSeat(winner) : null);
  const you = (s: Seat | null) => viewer !== null && s === viewer;
  switch (r) {
    case "king":
      if (you(winner)) return "You captured the king";
      if (you(loser)) return `${name(winner)} captured your king`;
      return `${name(winner)} captured the king`;
    case "resign": return you(loser) ? "You resigned" : `${name(loser)} resigned`;
    case "time": return you(loser) ? "You ran out of time" : `${name(loser)} ran out of time`;
    case "abandon": return you(loser) ? "You were disconnected too long" : `${name(loser)} left the game`;
  }
}

function finish(pub: PublicState, winner: Seat | null, reason: EndReason, now: number) {
  if (pub.turnStartedAt !== null) pub.clocks[pub.turn] = clockLeft(pub, pub.turn, now);
  pub.turnStartedAt = null;
  pub.status = "finished";
  pub.winner = winner;
  pub.endReason = reason;
  pub.loser = winner ? otherSeat(winner) : null;
  pub.movesLeft = 0;
  pub.reviveLeft = 0;
  pub.drawOffer = null;
  pub.winReason = endText(pub, null);
  log(pub, winner, winner ? `${pub.winReason}. ${pub.seats[winner]!.name} wins.` : `${pub.winReason}.`);
}

/** Ends the game because `loser` has been disconnected too long (null: both players left).
 *  Presence is checked by the caller. */
export function abandonGame(pubIn: PublicState, secretIn: SecretState, loser: Seat | null, now = Date.now()) {
  if (pubIn.status !== "playing") return "The game isn't in progress.";
  const pub: PublicState = structuredClone(pubIn);
  if (loser) finish(pub, otherSeat(loser), "abandon", now);
  else finish(pub, null, "bothLeft", now);
  return { pub, secret: structuredClone(secretIn) };
}

function position(pub: PublicState) {
  return { board: pub.board, castling: pub.castling, ep: pub.ep };
}

export function reviveCandidates(pub: PublicState, color: Color): Piece[] {
  return pub.captured[color].filter((p) => typeOf(p) !== "k");
}

export function canReviveOn(pub: PublicState, piece: PieceType, square: number): boolean {
  if (square < 0 || square > 63 || pub.board[square] !== null) return false;
  if (piece === "p" && (rankOf(square) === 0 || rankOf(square) === 7)) return false;
  return true;
}

type Result = { pub: PublicState; secret: SecretState } | string;

/** Apply an action from `seat`. Works on copies and returns them, or an error message. */
export function act(pubIn: PublicState, secretIn: SecretState, seat: Seat, action: Action, now = Date.now()): Result {
  const pub: PublicState = structuredClone(pubIn);
  const secret: SecretState = structuredClone(secretIn);
  const name = pub.seats[seat]?.name ?? "Player";
  const myColor = colorOfSeat(pub, seat);

  // ----- Lobby -----
  if (pub.status === "waiting") {
    if (action.type === "settings") {
      if (seat !== "A") return "Only the host can change the options.";
      const s = sanitizeSettings(action.settings);
      if (typeof s === "string") return s;
      pub.settings = s;
      pub.clocks = { A: s.timer.minutes * 60_000, B: s.timer.minutes * 60_000 };
      return { pub, secret };
    }
    if (action.type === "start") {
      if (seat !== "A") return "Only the host can start the game.";
      if (!pub.seats.B) return "Wait for your opponent to join first.";
      startGame(pub, secret, now);
      return { pub, secret };
    }
    return "The game hasn't started yet.";
  }

  if (action.type === "rematch") {
    if (pub.status !== "finished") return "You can start a rematch once this game is over.";
    resetBoard(pub);
    pub.status = "waiting";
    pub.gameNumber += 1;
    secret.deck = [];
    secret.discard = [];
    pub.deckCount = 0;
    pub.discardCount = 0;
    pub.upcoming = [];
    log(pub, seat, `${name} asked for a rematch.`);
    return { pub, secret };
  }

  if (pub.status !== "playing") return "This game is over.";

  // A flag falls the moment anyone notices it, before anything else happens.
  if (timerOn(pub) && clockLeft(pub, pub.turn, now) <= 0) {
    finish(pub, otherSeat(pub.turn), "time", now);
    return { pub, secret };
  }
  if (action.type === "timeout") return "There's still time on the clock.";

  // ----- Draw offers (either player, any time during play) -----
  if (action.type === "offerDraw") {
    if (pub.drawOffer === seat) return "You've already offered a draw.";
    if (pub.drawOffer) return "Your opponent already offered a draw. Accept or decline it.";
    if (pub.lastOfferTurn[seat] === pub.turnNumber) return "You can offer again next turn.";
    pub.drawOffer = seat;
    pub.lastOfferTurn = { ...pub.lastOfferTurn, [seat]: pub.turnNumber };
    log(pub, seat, `${name} offered a draw.`);
    return { pub, secret };
  }
  if (action.type === "acceptDraw") {
    if (!pub.drawOffer || pub.drawOffer === seat) return "There's no draw offer to accept.";
    log(pub, seat, `${name} accepted the draw.`);
    finish(pub, null, "draw", now);
    return { pub, secret };
  }
  if (action.type === "declineDraw") {
    if (!pub.drawOffer) return "There's no draw offer.";
    log(pub, seat, pub.drawOffer === seat ? `${name} withdrew the draw offer.` : `${name} declined the draw.`);
    pub.drawOffer = null;
    return { pub, secret };
  }

  if (action.type === "resign") {
    finish(pub, otherSeat(seat), "resign", now);
    return { pub, secret };
  }

  if (pub.turn !== seat) return "It's not your turn.";

  // Playing on instead of answering counts as declining.
  if (pub.drawOffer && pub.drawOffer !== seat) {
    log(pub, seat, `${name} played on. Draw declined.`);
    pub.drawOffer = null;
  }

  switch (action.type) {
    case "draw": {
      if (pub.phase !== "draw") return "You already drew a card this turn.";
      // +2/+4 with nothing to bring back draws again instead of wasting the turn (bounded, in case
      // the deck is all revive cards).
      for (let attempt = 0; ; attempt++) {
        if (secret.deck.length === 0) {
          if (secret.discard.length === 0) return "No cards left to draw.";
          secret.deck = shuffle(secret.discard);
          secret.discard = [];
          pub.deckCount = secret.deck.length;
          pub.discardCount = 0;
          log(pub, null, "The deck ran out. Discards shuffled back in.");
        }
        const card = secret.deck.pop()!;
        secret.discard.push(card);
        pub.card = card;
        pub.revived = [];
        // Counted from the public numbers so a browser predicting from `upcoming` gets them right too.
        pub.deckCount = Math.max(0, pub.deckCount - 1);
        pub.discardCount += 1;
        pub.upcoming = secret.deck.slice(-UPCOMING);
        const label = cardLabel(card.key);
        const k = card.key;

        if (/^\d$/.test(k)) {
          const n = Number(k);
          if (n === 0) {
            log(pub, seat, `${name} drew 0. No moves.`);
            endTurn(pub, now);
          } else if (!hasAnyMove(position(pub), myColor)) {
            log(pub, seat, `${name} drew ${n} but has no legal moves.`);
            endTurn(pub, now);
          } else {
            log(pub, seat, `${name} drew ${n}. ${n} move${n === 1 ? "" : "s"} to make.`);
            pub.phase = "moves";
            pub.movesLeft = n;
          }
        } else if (k === "skip") {
          log(pub, seat, `${name} drew Skip. Turn over.`);
          endTurn(pub, now);
        } else if (k === "reverse") {
          pub.seats.A.color = other(pub.seats.A.color);
          if (pub.seats.B) pub.seats.B.color = other(pub.seats.B.color);
          pub.reversals += 1;
          log(pub, seat, `${name} drew Reverse. Sides swap: ${name} now plays ${pub.seats[seat]!.color === "w" ? "white" : "black"}.`);
          endTurn(pub, now);
        } else if (k === "draw2" || k === "draw4") {
          const n = k === "draw2" ? 2 : 4;
          const avail = reviveCandidates(pub, myColor).length;
          if (avail === 0 && attempt < 10) {
            log(pub, seat, `${name} drew ${label} with nothing to bring back, and draws again.`);
            continue;
          } else if (avail === 0) {
            log(pub, seat, `${name} drew ${label}, but has no captured pieces to bring back.`);
            endTurn(pub, now);
          } else {
            pub.phase = "revive";
            pub.reviveLeft = Math.min(n, avail);
            log(pub, seat, `${name} drew ${label}. Bring back up to ${pub.reviveLeft} piece${pub.reviveLeft === 1 ? "" : "s"}.`);
          }
        } else if (k === "wild") {
          if (!hasAnyMove(position(pub), myColor)) {
            log(pub, seat, `${name} drew Wild but has no legal moves.`);
            endTurn(pub, now);
          } else {
            pub.phase = "wild";
            log(pub, seat, `${name} drew Wild.`);
          }
        }
        return { pub, secret };
      }
    }

    case "wild": {
      if (pub.phase !== "wild") return "There's no wild card to play.";
      const n = Math.round(action.n);
      if (!(n >= 1 && n <= pub.settings.wildMax)) return `Pick between 1 and ${pub.settings.wildMax} moves.`;
      pub.phase = "moves";
      pub.movesLeft = n;
      log(pub, seat, `${name} chose ${n} move${n === 1 ? "" : "s"}.`);
      return { pub, secret };
    }

    case "move": {
      if (pub.phase !== "moves" || pub.movesLeft <= 0) return "Draw a card first.";
      const piece = pub.board[action.from];
      if (!piece || colorOf(piece) !== myColor) return "That's not your piece.";
      const pos = position(pub);
      if (!targets(pos, action.from).includes(action.to)) return "That piece can't move there.";
      if (action.promotion && !["q", "r", "b", "n"].includes(action.promotion)) return "Pawns promote to queen, rook, bishop or knight.";
      const res = applyMove(pos, { from: action.from, to: action.to, promotion: isPromotion(pos, action) ? action.promotion ?? "q" : undefined });
      pub.board = res.pos.board;
      pub.castling = res.pos.castling;
      pub.ep = res.pos.ep;
      pub.revived = [];
      pub.movesLeft -= 1;
      log(pub, seat, `${name}: ${res.san}`);
      pub.lastMove = { from: action.from, to: action.to, seq: pub.logSeq };
      if (res.captured) {
        pub.captured[colorOf(res.captured)].push(res.captured);
        if (typeOf(res.captured) === "k") {
          finish(pub, seat, "king", now);
          return { pub, secret };
        }
      }
      if (pub.movesLeft > 0 && !hasAnyMove(position(pub), myColor)) {
        log(pub, seat, `${name} has no legal moves left.`);
        pub.movesLeft = 0;
      }
      if (pub.movesLeft === 0) endTurn(pub, now);
      return { pub, secret };
    }

    case "revive": {
      if (pub.phase !== "revive" || pub.reviveLeft <= 0) return "You can only bring pieces back after drawing +2 or +4.";
      const piece = `${myColor}${action.piece}` as Piece;
      const idx = pub.captured[myColor].indexOf(piece);
      if (idx < 0 || action.piece === "k") return "You don't have that piece in your captured pile.";
      if (!canReviveOn(pub, action.piece, action.square)) {
        return action.piece === "p" ? "Pawns can't be placed on the first or last rank, and the square must be empty." : "Pick an empty square.";
      }
      pub.captured[myColor] = pub.captured[myColor].filter((_, i) => i !== idx);
      pub.board = pub.board.slice();
      pub.board[action.square] = piece;
      pub.revived = [...pub.revived, action.square];
      pub.reviveLeft -= 1;
      pub.lastMove = null;
      log(pub, seat, `${name} brought back a ${PIECE_NAME[action.piece]} on ${sqName(action.square)}.`);
      if (pub.reviveLeft === 0 || reviveCandidates(pub, myColor).length === 0) endTurn(pub, now);
      return { pub, secret };
    }

    case "endRevive": {
      if (pub.phase !== "revive") return "Nothing to finish.";
      log(pub, seat, `${name} finished bringing pieces back.`);
      endTurn(pub, now);
      return { pub, secret };
    }
  }
  return "That can't be done right now.";
}

/** Run an action in the browser using only public state (the deck is stood in for by `upcoming`). */
export function predict(pub: PublicState, seat: Seat, action: Action, now: number) {
  const secret: SecretState = { deck: [...(pub.upcoming ?? [])], discard: [], tokens: { A: "", B: null } };
  return act(pub, secret, seat, action, now);
}

/** Actions the client can safely predict without the hidden deck. */
export const PREDICTABLE: Action["type"][] = ["draw", "move", "revive", "endRevive", "wild", "settings", "offerDraw", "acceptDraw", "declineDraw"];
