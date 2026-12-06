"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getLastGame, getName, getToken, postJSON, saveName, saveToken } from "@/lib/client";
import Link from "next/link";
import { GameCard } from "@/components/GameCard";

export default function Home() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [lastGame, setLastGame] = useState<string | null>(null);
  useEffect(() => {
    setName(getName());
    const last = getLastGame();
    if (!last) return;
    // Only offer to go back to a game that still exists and isn't over.
    fetch(`/api/games/${last}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      // Hide it once the game is over, or once both players have left (you're on this page, so not connected).
      .then((d) => { if (d && d.state.status !== "finished" && (d.online?.A || d.online?.B)) setLastGame(last); })
      .catch(() => {});
  }, []);

  const cleanCode = code.toUpperCase().replace(/[^A-Z0-9]/g, "");

  async function create() {
    setBusy("create"); setError(null);
    try {
      saveName(name);
      const r = await postJSON<{ code: string; token: string }>("/api/games", { name });
      saveToken(r.code, r.token);
      router.push(`/g/${r.code}`);
    } catch (e) { setError((e as Error).message); setBusy(null); }
  }

  async function join() {
    if (!cleanCode) { setError("Enter the game code your friend sent you."); return; }
    setBusy("join"); setError(null);
    try {
      saveName(name);
      // Already have a seat in this game? Go straight back to it.
      if (getToken(cleanCode)) { router.push(`/g/${cleanCode}`); return; }
      const r = await postJSON<{ code: string; token: string }>(`/api/games/${cleanCode}/join`, { name, token: getToken(cleanCode) });
      saveToken(r.code, r.token);
      router.push(`/g/${r.code}`);
    } catch (e) {
      const msg = (e as Error).message;
      // Full game: open it anyway, where a disconnected player can take their seat back.
      if (msg.includes("two players")) { router.push(`/g/${cleanCode}`); return; }
      setError(msg); setBusy(null);
    }
  }

  function watch() {
    if (!cleanCode) { setError("Enter the code of the game you want to watch."); return; }
    router.push(`/g/${cleanCode}`);
  }

  return (
    <main className="home">
      <section className="hero">
        <div className="hero-text">
          <p className="wordmark">Uno Chess</p>
          <h1>Draw a card.<br />Move that many times.</h1>
          <p className="lede">
            Regular chess pieces, a shuffled deck, and no say in how long your turn is.
            Take the king to win.
          </p>
        </div>
        <div className="hero-fan" aria-hidden="true">
          <GameCard card={{ key: "3", color: "blue" }} size="lg" className="fan fan-1" />
          <GameCard card={{ key: "reverse", color: "green" }} size="lg" className="fan fan-2" />
          <GameCard card={{ key: "draw4", color: "wild" }} size="lg" className="fan fan-3" />
          <GameCard card={{ key: "skip", color: "red" }} size="lg" className="fan fan-4" />
        </div>
      </section>

      <section className="entry">
        <div className="entry-top">
          <label className="name-line">
            <span>Playing as</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} placeholder="your name"
              autoComplete="nickname" spellCheck={false} />
          </label>
          {lastGame && (
            <Link className="resume" href={`/g/${lastGame}`}>
              <span className="muted">Game in progress</span>
              <span>Back to <strong>{lastGame}</strong></span>
            </Link>
          )}
        </div>

        <div className="panel panel-create">
          <h2>Start a game</h2>
          <button className="btn btn-primary" onClick={create} disabled={busy !== null}>
            {busy === "create" ? "Creating…" : "Create game"}
          </button>
        </div>

        <div className="panel panel-join">
          <h2>Have a code?</h2>
          <label className="field">
            <span>Game code</span>
            <input
              className="code-input" value={code} maxLength={6} placeholder="ABCD"
              onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" spellCheck={false}
              onKeyDown={(e) => { if (e.key === "Enter") join(); }}
            />
          </label>
          <div className="row">
            <button className="btn btn-primary" onClick={join} disabled={busy !== null}>
              {busy === "join" ? "Joining…" : "Join as player"}
            </button>
            <button className="btn" onClick={watch} disabled={busy !== null}>Watch</button>
          </div>
        </div>

        {error && <p className="error" role="alert">{error}</p>}
      </section>

      <section className="rules">
        <h2>How a turn works</h2>
        <ol className="rule-steps">
          <li>Draw the top card. Everyone sees it.</li>
          <li>Do what it says. A number means exactly that many moves, with any pieces.</li>
          <li>Check doesn&apos;t exist. Leave your king hanging and it can be taken.</li>
        </ol>
        <dl className="rule-cards">
          <div><dt><GameCard card={{ key: "4", color: "yellow" }} size="sm" /></dt><dd><b>Numbers</b> Make that many moves. Zero passes your turn.</dd></div>
          <div><dt><GameCard card={{ key: "skip", color: "red" }} size="sm" /></dt><dd><b>Skip</b> You lose this turn.</dd></div>
          <div><dt><GameCard card={{ key: "reverse", color: "green" }} size="sm" /></dt><dd><b>Reverse</b> You swap sides with your opponent. The board turns around.</dd></div>
          <div><dt><GameCard card={{ key: "draw2", color: "blue" }} size="sm" /></dt><dd><b>+2 and +4</b> Put captured pieces back on any empty square.</dd></div>
        </dl>
      </section>
    </main>
  );
}
