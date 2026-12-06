"use client";

import type { Presence } from "@/lib/client";
import type { PublicState, Seat } from "@/lib/game";

/** Offered to anyone without a seat when a player has dropped, so they can take their seat back. */
export function RejoinPanel({ state, presence, onRejoin }: {
  state: PublicState; presence: Presence | null; onRejoin: (seat: Seat) => void;
}) {
  if (!presence) return null;
  const open = (["A", "B"] as Seat[]).filter((s) => state.seats[s] && !presence[s]);
  if (open.length === 0) return null;
  return (
    <section className="rejoin">
      <div className="row wrap">
        {open.map((s) => (
          <button key={s} className="btn btn-primary" onClick={() => onRejoin(s)}>
            Rejoin as {state.seats[s]!.name}
          </button>
        ))}
      </div>
    </section>
  );
}
