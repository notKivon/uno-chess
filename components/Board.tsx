"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Board as BoardT, Color, colorOf, FILES, PIECE_NAME, Piece, sqName, typeOf } from "@/lib/chess";
import { PieceSVG } from "./Pieces";

export function PieceGlyph({ piece, className = "" }: { piece: Piece; className?: string }) {
  return <PieceSVG color={colorOf(piece)} type={typeOf(piece)} className={className} />;
}

interface Props {
  board: BoardT;
  orientation: Color;
  selected: number | null;
  targets: number[];
  movable: (sq: number) => boolean;
  onSquare: (sq: number) => void;
  lastMove: { from: number; to: number; seq: number } | null;
  revived: number[];
  dropTargets: number[];
  /** Changes whenever sides swap; triggers the spin. */
  spinKey: number;
  interactive: boolean;
}

export function ChessBoard(p: Props) {
  const [spinning, setSpinning] = useState(false);
  const prevSpin = useRef(p.spinKey);
  // Layout effect: the spin class lands before the browser paints the flipped board.
  useLayoutEffect(() => {
    if (prevSpin.current !== p.spinKey) {
      prevSpin.current = p.spinKey;
      setSpinning(true);
      const t = setTimeout(() => setSpinning(false), 800);
      return () => clearTimeout(t);
    }
  }, [p.spinKey]);

  // Only slide a piece for moves that happen while we're watching, not on first load.
  const firstSeq = useRef(p.lastMove?.seq ?? -1);
  const animate = p.lastMove && p.lastMove.seq !== firstSeq.current ? p.lastMove : null;

  const col = (sq: number) => (p.orientation === "w" ? sq % 8 : 7 - (sq % 8));
  const row = (sq: number) => (p.orientation === "w" ? 7 - Math.floor(sq / 8) : Math.floor(sq / 8));

  const rows: number[][] = [];
  for (let r = 0; r < 8; r++) {
    const rank = p.orientation === "w" ? 7 - r : r;
    const line: number[] = [];
    for (let c = 0; c < 8; c++) line.push(rank * 8 + (p.orientation === "w" ? c : 7 - c));
    rows.push(line);
  }

  return (
    <div className={`board-wrap ${spinning ? "spin" : ""}`}>
      <div className="board" role="grid" aria-label="Chess board">
        {rows.map((line, ri) => (
          <div role="row" className="board-row" key={ri}>
            {line.map((sq, ci) => {
              const piece = p.board[sq];
              const dark = (Math.floor(sq / 8) + (sq % 8)) % 2 === 0;
              const isTarget = p.targets.includes(sq);
              const isDrop = p.dropTargets.includes(sq);
              const canPick = p.interactive && p.movable(sq);
              const clickable = p.interactive && (canPick || isTarget || isDrop || p.selected !== null);
              const sliding = !!animate && animate.to === sq;
              const cls = [
                "sq", dark ? "sq-dark" : "sq-light",
                p.selected === sq && "sq-selected",
                p.lastMove && (p.lastMove.from === sq || p.lastMove.to === sq) && "sq-last",
                p.revived.includes(sq) && "sq-revived",
                isTarget && (piece ? "sq-capture" : "sq-target"),
                isDrop && "sq-drop",
                canPick && "sq-movable",
              ].filter(Boolean).join(" ");
              const label = `${sqName(sq)}${piece ? `, ${colorOf(piece) === "w" ? "white" : "black"} ${PIECE_NAME[typeOf(piece)]}` : ""}${isTarget ? ", move here" : ""}${isDrop ? ", place here" : ""}`;
              return (
                <button
                  key={sq}
                  type="button"
                  role="gridcell"
                  className={cls}
                  aria-label={label}
                  aria-selected={p.selected === sq}
                  disabled={!clickable}
                  onClick={() => p.onSquare(sq)}
                >
                  {ci === 0 && <span className="coord coord-rank">{Math.floor(sq / 8) + 1}</span>}
                  {ri === 7 && <span className="coord coord-file">{FILES[sq % 8]}</span>}
                  {piece && (
                    <span
                      key={sliding ? `slide-${animate!.seq}` : "still"}
                      className={`piece-slot ${sliding ? "slide" : ""} ${p.revived.includes(sq) ? "pop" : ""}`}
                      style={sliding ? ({
                        "--dx": col(animate!.from) - col(sq),
                        "--dy": row(animate!.from) - row(sq),
                      } as React.CSSProperties) : undefined}
                    >
                      <PieceGlyph piece={piece} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
