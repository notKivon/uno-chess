"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { GameCard } from "./GameCard";

/** Shared screen for bad links, unknown game codes and crashes. */
export function ErrorScreen({ title, body, retry }: { title: string; body: string; retry?: () => void }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const clean = code.toUpperCase().replace(/[^A-Z]/g, "");

  return (
    <main className="err">
      <div className="err-card" aria-hidden="true">
        <GameCard card={{ key: "skip", color: "red" }} size="lg" />
      </div>
      <div className="err-text">
        <h1>{title}</h1>
        <p className="lede">{body}</p>
        <div className="row wrap">
          {retry && <button className="btn btn-primary" onClick={retry}>Try again</button>}
          <Link className={`btn ${retry ? "" : "btn-primary"}`} href="/">Back to start</Link>
        </div>
        <form
          className="err-join"
          onSubmit={(e) => { e.preventDefault(); if (clean) router.push(`/g/${clean}`); }}
        >
          <div className="field">
            <label htmlFor="err-code">Have a game code?</label>
            <div className="row">
              <input id="err-code" className="code-input" value={code} maxLength={6} placeholder="ABCD" spellCheck={false}
                autoCapitalize="characters" onChange={(e) => setCode(e.target.value)} />
              <button className="btn" type="submit" disabled={!clean}>Open game</button>
            </div>
          </div>
        </form>
      </div>
    </main>
  );
}
