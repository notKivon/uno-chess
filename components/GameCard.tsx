import { PieceSVG } from "./Pieces";
import { cardLabel, type Card, type CardColor, type CardKey } from "@/lib/cards";

function Symbol({ k }: { k: CardKey }) {
  if (k === "skip") {
    return (
      <svg viewBox="0 0 40 40" aria-hidden="true" className="card-glyph">
        <circle cx="20" cy="20" r="13" fill="none" stroke="currentColor" strokeWidth="5" />
        <line x1="11" y1="29" x2="29" y2="11" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      </svg>
    );
  }
  if (k === "reverse") {
    return (
      <svg viewBox="0 0 40 40" aria-hidden="true" className="card-glyph">
        <path d="M9 15h18l-5-5M31 25H13l5 5" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (k === "wild") {
    return (
      <svg viewBox="0 0 40 40" aria-hidden="true" className="card-glyph wild-glyph">
        <path d="M20 20V6a14 14 0 0 1 14 14z" fill="var(--c-red)" />
        <path d="M20 20h14a14 14 0 0 1-14 14z" fill="var(--c-blue)" />
        <path d="M20 20v14A14 14 0 0 1 6 20z" fill="var(--c-yellow)" />
        <path d="M20 20H6A14 14 0 0 1 20 6z" fill="var(--c-green)" />
      </svg>
    );
  }
  const text = k === "draw2" ? "+2" : k === "draw4" ? "+4" : k;
  return <span className="card-num">{text}</span>;
}

const corner = (k: CardKey) =>
  k === "draw2" ? "+2" : k === "draw4" ? "+4" : k === "skip" ? "⊘" : k === "reverse" ? "⇄" : k === "wild" ? "W" : k;

export function GameCard({
  card, size = "md", className = "",
}: { card: Pick<Card, "key" | "color">; size?: "sm" | "md" | "lg"; className?: string }) {
  const color: CardColor = card.color;
  const label = color === "wild"
    ? (card.key === "draw4" ? "Wild +4 card" : "Wild card")
    : `${color} ${cardLabel(card.key).toLowerCase()} card`;
  return (
    <div className={`gcard gcard-${size} gcard-${color} ${className}`} role="img" aria-label={label}>
      <span className="gcard-corner tl" aria-hidden="true">{corner(card.key)}</span>
      <div className="gcard-face"><Symbol k={card.key} /></div>
      <span className="gcard-corner br" aria-hidden="true">{corner(card.key)}</span>
    </div>
  );
}

export function CardBack({ size = "md", count }: { size?: "sm" | "md" | "lg"; count?: number }) {
  return (
    <div className={`gcard gcard-${size} gcard-back`} aria-hidden="true">
      <div className="gcard-back-mark">
        <PieceSVG color="w" type="n" className="back-knight" />
      </div>
      {count !== undefined && <span className="gcard-count">{count}</span>}
    </div>
  );
}
