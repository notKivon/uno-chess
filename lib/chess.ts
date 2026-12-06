// Minimal chess move generation. Check is ignored on purpose: the game is won
// by capturing the king, so every pseudo-legal move is allowed.

export type Color = "w" | "b";
export type PieceType = "p" | "n" | "b" | "r" | "q" | "k";
/** A piece is a two-letter string, colour then type: "wp", "bk", ... */
export type Piece = `${Color}${PieceType}`;
export type Board = (Piece | null)[]; // 64 squares, index = rank * 8 + file, rank 0 = white's back rank

export interface Castling { wK: boolean; wQ: boolean; bK: boolean; bQ: boolean }

export interface Position {
  board: Board;
  castling: Castling;
  /** Square a pawn may capture onto en passant, valid only for the very next move. */
  ep: number | null;
}

export interface Move {
  from: number;
  to: number;
  promotion?: PieceType;
}

export const FILES = "abcdefgh";
export const sqName = (i: number) => FILES[i % 8] + String(Math.floor(i / 8) + 1);
export const fileOf = (i: number) => i % 8;
export const rankOf = (i: number) => Math.floor(i / 8);
export const colorOf = (p: Piece): Color => p[0] as Color;
export const typeOf = (p: Piece): PieceType => p[1] as PieceType;
export const other = (c: Color): Color => (c === "w" ? "b" : "w");

export function initialBoard(): Board {
  const b: Board = Array(64).fill(null);
  const back: PieceType[] = ["r", "n", "b", "q", "k", "b", "n", "r"];
  for (let f = 0; f < 8; f++) {
    b[f] = `w${back[f]}` as Piece;
    b[8 + f] = "wp";
    b[48 + f] = "bp";
    b[56 + f] = `b${back[f]}` as Piece;
  }
  return b;
}

export function initialPosition(): Position {
  return { board: initialBoard(), castling: { wK: true, wQ: true, bK: true, bQ: true }, ep: null };
}

const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const ROOK_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP_DIRS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

function at(f: number, r: number) {
  return f >= 0 && f < 8 && r >= 0 && r < 8 ? r * 8 + f : -1;
}

/** Destination squares for the piece on `from` (promotion not expanded). */
export function targets(pos: Position, from: number): number[] {
  const piece = pos.board[from];
  if (!piece) return [];
  const c = colorOf(piece);
  const t = typeOf(piece);
  const f0 = fileOf(from);
  const r0 = rankOf(from);
  const out: number[] = [];
  const board = pos.board;
  const canLand = (sq: number) => sq >= 0 && (board[sq] === null || colorOf(board[sq]!) !== c);

  const slide = (dirs: number[][]) => {
    for (const [df, dr] of dirs) {
      let f = f0 + df, r = r0 + dr;
      while (true) {
        const sq = at(f, r);
        if (sq < 0) break;
        if (board[sq] === null) out.push(sq);
        else {
          if (colorOf(board[sq]!) !== c) out.push(sq);
          break;
        }
        f += df; r += dr;
      }
    }
  };

  switch (t) {
    case "p": {
      const dir = c === "w" ? 1 : -1;
      const startRank = c === "w" ? 1 : 6;
      const one = at(f0, r0 + dir);
      if (one >= 0 && board[one] === null) {
        out.push(one);
        const two = at(f0, r0 + 2 * dir);
        if (r0 === startRank && two >= 0 && board[two] === null) out.push(two);
      }
      for (const df of [-1, 1]) {
        const sq = at(f0 + df, r0 + dir);
        if (sq < 0) continue;
        if (board[sq] && colorOf(board[sq]!) !== c) out.push(sq);
        else if (sq === pos.ep && board[sq] === null) {
          const victim = board[at(f0 + df, r0)];
          if (victim && victim === `${other(c)}p`) out.push(sq);
        }
      }
      break;
    }
    case "n":
      for (const [df, dr] of KNIGHT) { const sq = at(f0 + df, r0 + dr); if (canLand(sq)) out.push(sq); }
      break;
    case "k": {
      for (const [df, dr] of KING) { const sq = at(f0 + df, r0 + dr); if (canLand(sq)) out.push(sq); }
      // Castling: king and rook unmoved, squares between empty. Attacked squares don't matter here.
      const home = c === "w" ? 4 : 60;
      if (from === home) {
        const k = c === "w" ? pos.castling.wK : pos.castling.bK;
        const q = c === "w" ? pos.castling.wQ : pos.castling.bQ;
        if (k && board[home + 3] === `${c}r` && board[home + 1] === null && board[home + 2] === null) out.push(home + 2);
        if (q && board[home - 4] === `${c}r` && board[home - 1] === null && board[home - 2] === null && board[home - 3] === null) out.push(home - 2);
      }
      break;
    }
    case "b": slide(BISHOP_DIRS); break;
    case "r": slide(ROOK_DIRS); break;
    case "q": slide([...ROOK_DIRS, ...BISHOP_DIRS]); break;
  }
  return out;
}

export function hasAnyMove(pos: Position, c: Color): boolean {
  for (let i = 0; i < 64; i++) {
    const p = pos.board[i];
    if (p && colorOf(p) === c && targets(pos, i).length > 0) return true;
  }
  return false;
}

export function isPromotion(pos: Position, m: Move): boolean {
  const p = pos.board[m.from];
  if (!p || typeOf(p) !== "p") return false;
  const r = rankOf(m.to);
  return (colorOf(p) === "w" && r === 7) || (colorOf(p) === "b" && r === 0);
}

export interface MoveResult {
  pos: Position;
  captured: Piece | null;
  san: string;
}

/** Applies a move that is assumed to be in `targets`. */
export function applyMove(pos: Position, m: Move): MoveResult {
  const board = pos.board.slice();
  const castling = { ...pos.castling };
  const piece = board[m.from]!;
  const c = colorOf(piece);
  const t = typeOf(piece);
  let captured: Piece | null = board[m.to];
  let ep: number | null = null;
  let san = "";

  if (t === "p" && m.to === pos.ep && board[m.to] === null && fileOf(m.from) !== fileOf(m.to)) {
    const victimSq = m.to + (c === "w" ? -8 : 8);
    captured = board[victimSq];
    board[victimSq] = null;
  }
  if (t === "p" && Math.abs(m.to - m.from) === 16) ep = (m.from + m.to) / 2;

  board[m.to] = piece;
  board[m.from] = null;

  if (t === "k" && Math.abs(m.to - m.from) === 2) {
    const kingSide = m.to > m.from;
    const rookFrom = kingSide ? m.from + 3 : m.from - 4;
    const rookTo = kingSide ? m.from + 1 : m.from - 1;
    board[rookTo] = board[rookFrom];
    board[rookFrom] = null;
    san = kingSide ? "O-O" : "O-O-O";
  }

  if (t === "p" && isPromotion(pos, m)) {
    board[m.to] = `${c}${m.promotion ?? "q"}` as Piece;
  }

  if (t === "k") {
    if (c === "w") { castling.wK = false; castling.wQ = false; } else { castling.bK = false; castling.bQ = false; }
  }
  const touch = (sq: number) => {
    if (sq === 0) castling.wQ = false;
    if (sq === 7) castling.wK = false;
    if (sq === 56) castling.bQ = false;
    if (sq === 63) castling.bK = false;
  };
  touch(m.from);
  touch(m.to);

  if (!san) {
    const letter = t === "p" ? "" : t.toUpperCase();
    san = `${letter}${sqName(m.from)}${captured ? "x" : "–"}${sqName(m.to)}`;
    if (t === "p" && isPromotion(pos, m)) san += `=${(m.promotion ?? "q").toUpperCase()}`;
  }

  return { pos: { board, castling, ep }, captured, san };
}

export const GLYPH: Record<PieceType, string> = {
  k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟",
};

export const PIECE_NAME: Record<PieceType, string> = {
  k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn",
};
