import type { Color, PieceType } from "@/lib/chess";
import { PIECE_SVG } from "@/lib/pieceArt";

// Classic Cburnett pieces on a 45×45 grid; the viewBox keeps them centred in any square.
export function PieceSVG({ color, type, className = "" }: { color: Color; type: PieceType; className?: string }) {
  return (
    <svg
      viewBox="0 0 45 45"
      className={`piece piece-${color} ${className}`}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: PIECE_SVG[`${color}${type}`] }}
    />
  );
}
