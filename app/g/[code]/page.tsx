"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Color, colorOf, isPromotion, Piece, PIECE_NAME, PieceType, targets as moveTargets, typeOf } from "@/lib/chess";
import { ABANDON_MS, Action, canReviveOn, clockLeft, colorOfSeat, endText, otherSeat, PublicState, reviveCandidates, Seat, timerOn } from "@/lib/game";
import { getName, Presence, saveName, useGame, useTick } from "@/lib/client";
import { ChessBoard, PieceGlyph } from "@/components/Board";
import { CardBack, GameCard } from "@/components/GameCard";
import { Lobby } from "@/components/Lobby";
import { RejoinPanel } from "@/components/RejoinPanel";
import { ErrorScreen } from "@/components/ErrorScreen";

const colorName = (c: Color) => (c === "w" ? "White" : "Black");
const LOST_ORDER: PieceType[] = ["q", "r", "b", "n", "p"];

function formatClock(ms: number) {
  const s = Math.max(0, ms) / 1000;
  if (s < 10) return s.toFixed(1);
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

export default function GamePage() {
  const params = useParams<{ code: string }>();
  const code = String(params.code).toUpperCase();
  const { snap, presence, error, setError, notFound, send, join, rejoin, claimAbandon, serverNow } = useGame(code);
  const [selected, setSelected] = useState<number | null>(null);
  const [revivePick, setRevivePick] = useState<PieceType | null>(null);
  const [promo, setPromo] = useState<{ from: number; to: number } | null>(null);
  const [copied, setCopied] = useState(false);
  /** Pile card (pileKey) showing when we clicked Draw (null = none yet); undefined when not drawing. */
  const [drawFrom, setDrawFrom] = useState<string | null | undefined>(undefined);
  const [defaultName, setDefaultName] = useState("");

  useEffect(() => setDefaultName(getName()), []);
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 5000);
    return () => clearTimeout(t);
  }, [error, setError]);

  const state = snap?.state;
  const seat = snap?.seat ?? null;

  // Reset local selections whenever the game moves on.
  const phaseKey = state ? `${state.turnNumber}-${state.phase}-${state.movesLeft}-${state.reviveLeft}` : "";
  useEffect(() => { setSelected(null); setPromo(null); }, [phaseKey]);
  useEffect(() => { setRevivePick(null); }, [state?.turnNumber, state?.phase]);

  // Clock: tick while running, and claim the win when a flag falls.
  const clockRunning = !!state && state.status === "playing" && timerOn(state);
  useTick(clockRunning, 200);
  const claimed = useRef<string>("");
  useEffect(() => {
    if (!clockRunning || !seat || !state) return;
    if (clockLeft(state, state.turn, serverNow()) <= 0) {
      const key = `${state.gameNumber}-${state.turnNumber}`;
      if (claimed.current !== key) { claimed.current = key; send({ type: "timeout" }); }
    }
  });

  // Opponent gone too long: count down, then claim the win (the server checks the time itself).
  const someoneGone = !!state && state.status === "playing" && !!presence && (!presence.A || !presence.B);
  useTick(someoneGone && !clockRunning, 500);
  const lastClaim = useRef(0);
  useEffect(() => {
    if (!someoneGone || !seat || !presence || !state) return;
    const opp = otherSeat(seat);
    const since = presence.offlineSince[opp];
    if (presence[opp] || since === undefined) return;
    if (serverNow() - since >= ABANDON_MS && Date.now() - lastClaim.current > 10_000) {
      lastClaim.current = Date.now();
      claimAbandon();
    }
  });

  const myColor: Color = state && seat ? colorOfSeat(state, seat) : "w";
  const myTurn = !!state && !!seat && state.status === "playing" && state.turn === seat;
  const canMove = myTurn && state!.phase === "moves" && state!.movesLeft > 0;
  const canRevive = myTurn && state!.phase === "revive";

  const pos = useMemo(() => state && { board: state.board, castling: state.castling, ep: state.ep }, [state]);
  const targets = useMemo(() => (pos && selected !== null ? moveTargets(pos, selected) : []), [pos, selected]);
  const pool = state ? reviveCandidates(state, myColor) : [];
  const dropTargets = useMemo(() => {
    if (!state || !canRevive || !revivePick) return [];
    return state.board.map((_, i) => i).filter((i) => canReviveOn(state, revivePick, i));
  }, [state, canRevive, revivePick]);

  if (notFound) {
    return (
      <ErrorScreen
        title={`No game called ${code.replace(/[^A-Z0-9]/g, "").slice(0, 8) || "that"}`}
        body="Check the code with whoever sent it. Games are cleared when the server restarts."
      />
    );
  }
  if (!state || !pos) return <GameSkeleton code={code} />;

  const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/g/${code}` : "";

  if (state.status === "waiting") {
    return (
      <Lobby
        state={state} seat={seat} presence={presence} busy={false} error={error}
        onSettings={(s) => send({ type: "settings", settings: s })}
        onStart={() => send({ type: "start" })}
        onJoin={(n) => { saveName(n); join(n); }}
        onRejoin={rejoin}
        defaultName={defaultName} shareUrl={shareUrl}
      />
    );
  }

  const act = async (a: Action) => {
    if (a.type === "draw") setDrawFrom(pileKey(state));
    await send(a);
    if (a.type === "draw") setDrawFrom(undefined);
  };

  const onSquare = (sq: number) => {
    if (canRevive && revivePick) {
      if (dropTargets.includes(sq)) act({ type: "revive", piece: revivePick, square: sq });
      return;
    }
    if (!canMove) return;
    const piece = state.board[sq];
    if (selected !== null && targets.includes(sq)) {
      if (isPromotion(pos, { from: selected, to: sq })) { setPromo({ from: selected, to: sq }); return; }
      setSelected(null);
      act({ type: "move", from: selected, to: sq });
      return;
    }
    if (piece && colorOf(piece) === myColor) setSelected(sq === selected ? null : sq);
    else setSelected(null);
  };

  const orientation: Color = seat ? myColor : "w";
  const bottomSeat: Seat = seat ?? (state.seats.A.color === "w" ? "A" : "B");
  const topSeat: Seat = otherSeat(bottomSeat);

  const copy = async () => {
    try { await navigator.clipboard.writeText(shareUrl); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* clipboard blocked */ }
  };

  return (
    <main className="game">
      <header className="topbar">
        <Link href="/" className="wordmark small">Uno Chess</Link>
        <div className="code-chip">
          <span className="muted">Code</span>
          <strong>{code}</strong>
          <button type="button" className="btn-text" onClick={copy}>{copied ? "Link copied" : "Copy link"}</button>
        </div>
        {seat
          ? presence && presence.spectators > 0 && <span className="muted watch-count">{presence.spectators} watching</span>
          : <span className="watching">Watching</span>}
      </header>

      <div className="table">
        <div className="board-col">
          <PlayerBar state={state} seat={topSeat} you={false} presence={presence} now={serverNow()} />
          <ChessBoard
            board={state.board}
            orientation={orientation}
            selected={selected}
            targets={canMove ? targets : []}
            movable={(sq) => canMove && !!state.board[sq] && colorOf(state.board[sq]!) === myColor}
            onSquare={onSquare}
            lastMove={state.lastMove}
            revived={state.revived}
            dropTargets={dropTargets}
            spinKey={seat ? state.reversals : 0}
            interactive={canMove || (canRevive && !!revivePick)}
          />
          <PlayerBar state={state} seat={bottomSeat} you={!!seat} presence={presence} now={serverNow()} />
        </div>

        <aside className="side">
          {!seat && <RejoinPanel state={state} presence={presence} onRejoin={rejoin} />}
          <TurnPanel
            state={state} seat={seat} myTurn={myTurn} drawFrom={drawFrom} pool={pool} revivePick={revivePick}
            setRevivePick={setRevivePick} act={act}
          />
          <GameLog state={state} />
        </aside>
      </div>

      {error && (
        <div className="toast" role="alert">
          <span>{error}</span>
          <button type="button" className="btn-text" onClick={() => setError(null)}>Dismiss</button>
        </div>
      )}

      {promo && (
        <div className="promo-backdrop" onClick={() => setPromo(null)}>
          <div className="promo" role="dialog" aria-label="Choose a promotion piece" onClick={(e) => e.stopPropagation()}>
            <div className="promo-row">
              {(["q", "r", "b", "n"] as PieceType[]).map((t) => (
                <button key={t} type="button" aria-label={PIECE_NAME[t]} onClick={() => { act({ type: "move", ...promo, promotion: t }); setPromo(null); }}>
                  <PieceGlyph piece={`${myColor}${t}` as Piece} />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function PlayerBar({ state, seat, you, presence, now }: {
  state: PublicState; seat: Seat; you: boolean; presence: Presence | null; now: number;
}) {
  const info = state.seats[seat];
  const color = colorOfSeat(state, seat);
  const active = state.status === "playing" && state.turn === seat;
  const lost = state.captured[color];
  // Strongest first, duplicates stacked, like the captured row on chess sites.
  const groups = LOST_ORDER.map((t) => lost.filter((p) => typeOf(p) === t)).filter((g) => g.length > 0);
  const offline = presence !== null && !presence[seat];
  const left = clockLeft(state, seat, now);
  const since = presence?.offlineSince[seat];
  const graceLeft = offline && since !== undefined && state.status === "playing" ? ABANDON_MS - (now - since) : null;
  return (
    <div className={`pbar ${active ? "active" : ""}`}>
      <span className={`pdot pdot-${color}`} aria-hidden="true" />
      <span className="pname">{info ? info.name : "Open seat"}{you && <span className="muted"> (you)</span>}</span>
      {offline ? (
        <span className="badge-off" title="They lose if they don't come back before this runs out">
          Disconnected{graceLeft !== null && <span className="badge-time"> {formatClock(Math.max(0, graceLeft))}</span>}
        </span>
      ) : <span className="pcolor muted">{colorName(color)}</span>}
      {groups.length > 0 && (
        <span className="plost" title="Captured pieces this side can bring back">
          {groups.map((g) => (
            <span key={g[0]} className="plost-group">
              {g.map((p, i) => <PieceGlyph key={i} piece={p} className="mini" />)}
            </span>
          ))}
        </span>
      )}
      {timerOn(state) && (
        <span className={`clock ${active ? "running" : ""} ${left < 20_000 ? "low" : ""}`} aria-label={`${info?.name ?? "Player"} has ${formatClock(left)} left`}>
          {formatClock(left)}
        </span>
      )}
    </div>
  );
}

/** The turn the pile card was drawn in (a card that ended its turn is shown once the turn counter
 * has moved on). Only goes up during a game, unlike card ids: a reshuffle can put the card on the
 * pile straight back on top, and a rejected draw rolls back to the older card. */
function cardTurn(state: PublicState) {
  return state.phase === "draw" ? state.turnNumber - 1 : state.turnNumber;
}
/** Identifies one draw's card on the pile. */
function pileKey(state: PublicState): string | null {
  return state.card ? `${cardTurn(state)}:${state.card.id}` : null;
}

function TurnPanel(p: {
  state: PublicState; seat: Seat | null; myTurn: boolean; drawFrom: string | null | undefined; pool: Piece[];
  revivePick: PieceType | null; setRevivePick: (t: PieceType | null) => void;
  act: (a: Action) => void;
}) {
  const { state, seat, myTurn, drawFrom } = p;
  const drawing = drawFrom !== undefined;
  const turnName = state.seats[state.turn]?.name ?? "Opponent";

  // Cards that end the turn on the spot (0, Skip, Reverse, +2 with nothing to revive…) still get
  // their flip, then settle onto the pile.
  const drawTurn = cardTurn(state);
  const cardKey = pileKey(state);
  // The card already on the pile when the page loads doesn't animate; only later draws do.
  const seen = useRef({ key: cardKey, turn: drawTurn });
  const animKey = useRef<string | null>(null);
  const instantCard = useRef<string | null>(null);
  // Draws are normally shown instantly from the known upcoming cards. Only if the browser couldn't
  // predict it (the card on the pile is still the one from before the click) does a face-down card
  // wait on the pile, flipping face up in place when the server answers.
  const showPending = drawing && cardKey === drawFrom;
  const pendingShown = useRef(false);
  const revealed = useRef<string | null>(null);
  if (cardKey && cardKey !== seen.current.key) {
    // Going back to an earlier draw (a rolled-back prediction) just shows that card again.
    const fresh = drawTurn >= seen.current.turn;
    seen.current = { key: cardKey, turn: drawTurn };
    animKey.current = fresh ? cardKey : null;
    revealed.current = fresh && pendingShown.current ? cardKey : null;
    instantCard.current = fresh && state.phase === "draw" ? cardKey : null;
    pendingShown.current = false;
  }
  // A draw that ended without a new card (rejected) mustn't leave the next card thinking it was
  // waited on face down.
  if (!drawing) pendingShown.current = false;
  if (showPending) pendingShown.current = true;
  // Total moves this card gave (a wild's count is only known once chosen).
  const moveTotal = useRef<{ key: string | null; n: number }>({ key: null, n: 0 });
  if (cardKey && state.phase === "moves") {
    if (moveTotal.current.key !== cardKey) moveTotal.current = { key: cardKey, n: 0 };
    moveTotal.current.n = Math.max(moveTotal.current.n, state.movesLeft);
  }

  if (state.status === "finished") {
    const draw = state.winner === null;
    const won = seat && state.winner === seat;
    const winnerName = state.winner ? state.seats[state.winner]?.name : "";
    const why = endText(state, seat);
    return (
      <section className={`turn-panel finished ${won ? "won" : ""}`}>
        <h2>{state.endReason === "bothLeft" ? "Game over" : draw ? "Draw" : seat ? (won ? "You win" : "You lose") : `${winnerName} wins`}</h2>
        <p className="turn-sub">{why}</p>
        {seat && <button className="btn btn-primary btn-big" onClick={() => p.act({ type: "rematch" })}>Rematch</button>}
      </section>
    );
  }

  const live = state.card && state.phase !== "draw";
  const animate = !!cardKey && animKey.current === cardKey;
  const instant = animate && instantCard.current === cardKey && state.phase === "draw";
  const enter = !animate ? "" : revealed.current === cardKey ? "reveal" : "flip-in";
  const cardClass = live ? enter : instant ? `${enter} then-settle` : "settled";
  const canDraw = myTurn && state.phase === "draw" && !drawing;

  // What the last card did, when it ended the turn by itself.
  let note: string | null = null;
  if (instant && state.card) {
    const drawer = otherSeat(state.turn);
    const you = seat === drawer;
    const who = you ? "you" : state.seats[drawer]?.name ?? "them";
    const k = state.card.key;
    if (k === "0") note = `No moves for ${who}`;
    else if (k === "skip") note = you ? "You were skipped" : `${who} was skipped`;
    else if (k === "reverse") note = "Colours swapped";
    else if (k === "draw2" || k === "draw4") note = `Nothing for ${who} to bring back`;
    else note = `No legal moves for ${who}`;
  }

  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  let head: string;
  let sub: string | null = note;
  if (!myTurn) {
    head = `${turnName}'s turn`;
    if (state.phase === "moves") sub = `${plural(state.movesLeft, "move")} left`;
    if (state.phase === "revive") sub = "Bringing back pieces";
    if (state.phase === "wild") sub = "Choosing moves";
  } else if (state.phase === "draw") {
    head = "Your turn";
  } else if (state.phase === "moves") {
    head = `${plural(state.movesLeft, "move")} left`;
    sub = "Use every move";
  } else if (state.phase === "revive") {
    head = p.revivePick ? `Place your ${PIECE_NAME[p.revivePick].toLowerCase()}` : `Bring back up to ${state.reviveLeft}`;
  } else {
    head = "How many moves?";
  }

  const pips = state.phase === "moves" ? Math.max(moveTotal.current.n, state.movesLeft) : 0;
  const spent = pips - state.movesLeft;
  const pipColor = state.card && state.card.color !== "wild" ? state.card.color : "wild";
  const pickable = Array.from(new Set(p.pool.map((x) => typeOf(x))));

  return (
    <section className={`turn-panel ${myTurn ? "mine" : "theirs"}`}>
      <div className="pile">
        <button
          type="button"
          className="deck-btn"
          onClick={() => p.act({ type: "draw" })}
          disabled={!canDraw}
          aria-label={`Draw a card. ${state.deckCount} left in the deck.`}
        >
          <CardBack size="lg" count={state.deckCount} />
        </button>
        <div className="discard">
          {state.card ? (
            // Two faces so the flip shows the card's back first, then its face.
            <div key={cardKey} className={`flipper ${cardClass}`}>
              <GameCard card={state.card} size="lg" className="face face-front" />
              <div className="face face-back" aria-hidden="true"><CardBack size="lg" /></div>
            </div>
          ) : (
            <div className="gcard gcard-lg gcard-empty" aria-hidden="true" />
          )}
          {showPending && <div className="draw-pending"><CardBack size="lg" /></div>}
        </div>
        <span className="pile-cue" aria-hidden="true">{canDraw ? "Draw a card" : ""}</span>
        <span className={`move-pips pip-${pipColor}`} aria-hidden="true">
          {Array.from({ length: pips }, (_, i) => <span key={i} className={i < spent ? "spent" : ""} />)}
        </span>
      </div>

      <div className="turn-status" aria-live="polite">
        <div className="turn-head-row">
          <h2 className="turn-head">{head}</h2>
          {myTurn && state.phase === "revive" && (
            <button className="btn" onClick={() => p.act({ type: "endRevive" })}>Done</button>
          )}
        </div>
        <div className="turn-slot">
          {myTurn && state.phase === "wild" ? (
            <div className="num-row" role="group" aria-label="Number of moves">
              {Array.from({ length: state.settings.wildMax }, (_, i) => i + 1).map((n) => (
                <button key={n} className="btn num-btn" onClick={() => p.act({ type: "wild", n })}>{n}</button>
              ))}
            </div>
          ) : myTurn && state.phase === "revive" ? (
            <div className="revive-tray" role="group" aria-label="Captured pieces" title="Pick a piece, then an empty square">
              {pickable.map((t) => {
                const count = p.pool.filter((x) => typeOf(x) === t).length;
                return (
                  <button key={t} type="button" className={p.revivePick === t ? "on" : ""} aria-pressed={p.revivePick === t}
                    onClick={() => p.setRevivePick(p.revivePick === t ? null : t)} aria-label={`${PIECE_NAME[t]}, ${count} available`}>
                    <PieceGlyph piece={p.pool.find((x) => typeOf(x) === t)!} />
                    {count > 1 && <span className="count">×{count}</span>}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="turn-sub">{sub}</p>
          )}
        </div>
      </div>

      {seat && <GameControls state={state} seat={seat} act={p.act} />}
    </section>
  );
}

function GameControls({ state, seat, act }: { state: PublicState; seat: Seat; act: (a: Action) => void }) {
  const [confirmResign, setConfirmResign] = useState(false);
  const opp = state.seats[otherSeat(seat)]?.name ?? "Your opponent";

  if (state.drawOffer && state.drawOffer !== seat) {
    return (
      <div className="controls offer-in" role="alert">
        <p className="controls-msg"><strong>{opp}</strong> offers a draw</p>
        <button className="btn btn-primary" onClick={() => act({ type: "acceptDraw" })}>Accept</button>
        <button className="btn" onClick={() => act({ type: "declineDraw" })}>Decline</button>
      </div>
    );
  }
  if (confirmResign) {
    return (
      <div className="controls confirm">
        <p className="controls-msg">Resign this game?</p>
        <button className="btn btn-danger" onClick={() => { setConfirmResign(false); act({ type: "resign" }); }}>Resign</button>
        <button className="btn" onClick={() => setConfirmResign(false)}>Cancel</button>
      </div>
    );
  }
  if (state.drawOffer === seat) {
    return (
      <div className="controls offer-out">
        <p className="controls-msg">Draw offered</p>
        <button className="btn" onClick={() => act({ type: "declineDraw" })}>Cancel offer</button>
      </div>
    );
  }
  return (
    <div className="controls">
      <button className="btn" onClick={() => act({ type: "offerDraw" })} disabled={state.lastOfferTurn[seat] === state.turnNumber}>
        Offer draw
      </button>
      <button className="btn btn-danger-outline" onClick={() => setConfirmResign(true)}>Resign</button>
    </div>
  );
}

function GameLog({ state }: { state: PublicState }) {
  const entries = state.log.slice(-30).reverse();
  return (
    <section className="log">
      <h3>Game log</h3>
      <ol>
        {entries.map((e) => (
          <li key={e.id} className={e.seat ? `log-seat log-${e.seat}` : "log-sys"}>{e.text}</li>
        ))}
      </ol>
    </section>
  );
}

/** Static stand-in with the game's own layout, so nothing jumps when the state arrives. */
function GameSkeleton({ code }: { code: string }) {
  return (
    <main className="game" aria-busy="true">
      <header className="topbar">
        <Link href="/" className="wordmark small">Uno Chess</Link>
        <div className="code-chip"><span className="muted">Code</span><strong>{code.slice(0, 8)}</strong></div>
      </header>
      <div className="table">
        <div className="board-col">
          <div className="pbar" aria-hidden="true" />
          <div className="board-wrap" aria-hidden="true"><div className="board board-ghost" /></div>
          <div className="pbar" aria-hidden="true" />
        </div>
        <aside className="side">
          <section className="turn-panel turn-ghost" role="status">
            <div className="pile" aria-hidden="true">
              <div className="gcard gcard-lg gcard-empty" />
              <div className="gcard gcard-lg gcard-empty" />
            </div>
            <p className="turn-sub">Loading game…</p>
          </section>
        </aside>
      </div>
    </main>
  );
}
