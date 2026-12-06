"use client";

import Link from "next/link";
import { useState } from "react";
import type { Settings } from "@/lib/cards";
import type { PublicState, Seat } from "@/lib/game";
import type { Presence } from "@/lib/client";
import { DeckList, SidesPicker, TimerPicker } from "./DeckSettings";
import { RejoinPanel } from "./RejoinPanel";

interface Props {
  state: PublicState;
  seat: Seat | null;
  presence: Presence | null;
  busy: boolean;
  onSettings: (s: Settings) => void;
  onStart: () => void;
  onJoin: (name: string) => void;
  onRejoin: (seat: Seat) => void;
  defaultName: string;
  shareUrl: string;
  error: string | null;
}

export function Lobby(p: Props) {
  const { state, seat, presence } = p;
  const host = seat === "A";
  const [name, setName] = useState(p.defaultName);
  const [copied, setCopied] = useState(false);
  const opponent = state.seats.B;
  const canJoin = !seat && !opponent;

  const copy = async () => {
    try { await navigator.clipboard.writeText(p.shareUrl); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* blocked */ }
  };

  return (
    <div className="lobby" role="dialog" aria-modal="true" aria-labelledby="lobby-title">
      <header className="lobby-top">
        <Link href="/" className="wordmark small">Uno Chess</Link>
        {!seat && <span className="watching">Watching</span>}
      </header>

      <div className="lobby-body">
        <section className="lobby-invite">
          <h1 id="lobby-title">{state.gameNumber > 1 ? `Rematch: game ${state.gameNumber}` : "Set up the game"}</h1>
          <div className="invite-code">
            <p className="big-code">{state.code}</p>
            <button type="button" className="btn" onClick={copy}>{copied ? "Link copied" : "Copy invite link"}</button>
          </div>

          <ul className="lobby-players">
            <PlayerRow name={state.seats.A.name} role="Host" online={presence?.A} you={seat === "A"} />
            {opponent
              ? <PlayerRow name={opponent.name} role="Opponent" online={presence?.B} you={seat === "B"} />
              : <li className="lp lp-empty"><span className="lp-dot" /><span>Waiting for an opponent to join with the code</span></li>}
          </ul>
          {presence && presence.spectators > 0 && (
            <p className="hint">{presence.spectators} watching</p>
          )}

          {!seat && <RejoinPanel state={state} presence={presence} onRejoin={p.onRejoin} />}

          {canJoin && (
            <div className="lobby-join">
              <label className="field">
                <span>Your name</span>
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} autoComplete="nickname" />
              </label>
              <button className="btn btn-primary" onClick={() => p.onJoin(name)}>Join as player</button>
            </div>
          )}
        </section>

        <section className="lobby-opts" aria-label="Game options">
          <SidesPicker value={state.settings} onChange={p.onSettings} disabled={!host} />
          <TimerPicker value={state.settings} onChange={p.onSettings} disabled={!host} />
          <DeckList value={state.settings} onChange={p.onSettings} disabled={!host} />
        </section>
      </div>

      <footer className="lobby-foot">
        {p.error && <p className="error" role="alert">{p.error}</p>}
        {host ? (
          <button className="btn btn-primary btn-big" onClick={p.onStart} disabled={!opponent || p.busy}>
            {opponent ? "Start game" : "Waiting for opponent…"}
          </button>
        ) : (
          <p className="lobby-wait">
            {seat ? `Waiting for ${state.seats.A.name} to start the game.` : opponent ? `Waiting for ${state.seats.A.name} to start.` : ""}
          </p>
        )}
      </footer>
    </div>
  );
}

function PlayerRow({ name, role, online, you }: { name: string; role: string; online?: boolean; you: boolean }) {
  return (
    <li className={`lp ${online === false ? "lp-off" : ""}`}>
      <span className={`lp-dot ${online ? "on" : ""}`} aria-hidden="true" />
      <span className="lp-name">{name}{you && <span className="muted"> (you)</span>}</span>
      <span className="muted lp-role">{role}</span>
      {online === false && <span className="badge-off">Disconnected</span>}
    </li>
  );
}
