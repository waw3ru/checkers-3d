/**
 * CheckersEngine.ts
 * ---------------------------------------------------------------------------
 * Pure, framework-agnostic rules engine for standard 8x8 American checkers
 * (English draughts). No DOM, Three.js, or UI-framework dependencies.
 *
 * Explicit rule variants chosen for this implementation:
 *  - Board: 8x8, dark (obsidian) "black" moves first, 12 pieces per side.
 *  - Playable squares are dark squares where (row + col) % 2 === 1, so a1
 *    (col 0, row 7) is dark, matching the standard "bottom-left is dark" setup.
 *  - Men move diagonally forward one square; kings move one square in any
 *    diagonal direction (NON-FLYING kings, i.e. not international draughts).
 *  - Captures are MANDATORY: if any capture exists for the side to move, no
 *    non-capturing move is legal. The player may choose among any legal capture
 *    sequence (there is no "maximum number of captured pieces" rule).
 *  - Multi-jump chains must be completed: once a jump begins, a player must
 *    keep jumping while another jump is available. Crowning during a chain
 *    ends the turn immediately (standard American crowning rule).
 *  - Draw: 40 full moves (80 plies) by each side without a capture or a man
 *    move is declared a draw; stalemate (no legal moves) loses for the player
 *    with no legal moves.
 *
 * A "move" represents a COMPLETE turn (including every hop of a multi-jump
 * chain). Storing the full `path` makes both 3D animation and LLM move
 * selection simple and unambiguous: the AI picks an index into the exact list
 * of legal moves produced here, so an illegal move is impossible to execute.
 */

import { DEFAULT_RULES } from './Rules.js';
import type { RuleSettings } from './Rules.js';

export const BOARD_SIZE = 8;

/** Which side owns a piece; also used for the player to move. */
export type Player = 'black' | 'white';

/** A man moves forward only; a king moves both forward and backward. */
export type PieceType = 'man' | 'king';

export type GameStatus = 'playing' | 'black-wins' | 'white-wins' | 'draw';

/** Zero-based board coordinates: row 0 is the top (black's back rank). */
export interface Square {
  row: number;
  col: number;
}

export interface Piece extends Square {
  /** Stable id used to track captures during multi-jump search and in 3D. */
  id: string;
  player: Player;
  type: PieceType;
}

export type Board = (Piece | null)[][];

/**
 * A complete legal turn. For a simple move `path` has 2 entries; for a
 * multi-jump chain `path` is [start, landing1, landing2, ...].
 */
export interface Move {
  /** Deterministic id derived from the path; used to validate AI responses. */
  id: string;
  player: Player;
  from: Square;
  to: Square;
  path: Square[];
  /** Ids of all pieces removed by this turn, in capture order. */
  capturedIds: string[];
  isCapture: boolean;
  /** True when a man reaches the opponent's back rank on this turn. */
  promotes: boolean;
}

export interface GameState {
  board: Board;
  turn: Player;
  status: GameStatus;
  winner: Player | null;
  /** Chronological list of completed turns (plies). */
  moves: Move[];
  /** Number of pieces captured BY each player. */
  captured: Record<Player, number>;
  /** Consecutive plies with neither a capture nor a man move (draw rule). */
  quietPlyCount: number;
  plies: number;
  lastMove: Move | null;
}

// ---------------------------------------------------------------------------
// Coordinate & notation helpers
// ---------------------------------------------------------------------------

export function inBounds(row: number, col: number): boolean {
  return row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;
}

export function isPlayableSquare(row: number, col: number): boolean {
  return (row + col) % 2 === 1;
}

export function opponentOf(player: Player): Player {
  return player === 'black' ? 'white' : 'black';
}

/** Row direction in which a man of `player` advances. */
function forwardDir(player: Player): number {
  return player === 'black' ? 1 : -1;
}

/** Back rank that promotes a man of `player`. */
function promotionRow(player: Player): number {
  return player === 'black' ? BOARD_SIZE - 1 : 0;
}

export function squareEquals(a: Square, b: Square): boolean {
  return a.row === b.row && a.col === b.col;
}

/** Board coordinates -> standard draughts algebraic notation (a1..h8). */
export function squareToNotation(square: Square): string {
  const file = String.fromCharCode('a'.charCodeAt(0) + square.col);
  const rank = BOARD_SIZE - square.row;
  return `${file}${rank}`;
}

/** Standard draughts algebraic notation (a1..h8) -> board coordinates. */
export function notationToSquare(notation: string): Square | null {
  const match = /^([a-h])([1-8])$/i.exec(notation.trim());
  if (!match) return null;
  const col = match[1].toLowerCase().charCodeAt(0) - 'a'.charCodeAt(0);
  const row = BOARD_SIZE - Number(match[2]);
  return { row, col };
}

/** Human-readable move string, e.g. "d4 x f6 x h4" or "b6-d5". */
export function moveToNotation(move: Move): string {
  const sep = move.isCapture ? ' x ' : '-';
  return move.path.map(squareToNotation).join(sep) + (move.promotes ? ' (king)' : '');
}

/** Compact deterministic id: "d4-f6-h4". */
function moveId(path: Square[]): string {
  return path.map(squareToNotation).join('-');
}

/**
 * FEN-like board diagram for LLM prompts: 8 rows separated by "/", each with
 * 8 tokens: b/B = black man/king, w/W = white man/king, . = empty square.
 * Followed by the side to move (" b" or " w").
 */
export function boardToNotation(state: GameState): string {
  const rows = state.board.map((row) =>
    row
      .map((piece) => {
        if (!piece) return '.';
        const letter = piece.player === 'black' ? 'b' : 'w';
        return piece.type === 'king' ? letter.toUpperCase() : letter;
      })
      .join(''),
  );
  return `${rows.join('/')} ${state.turn === 'black' ? 'b' : 'w'}`;
}

/** Deep-enough immutable clone of the game state. */
export function cloneState(state: GameState): GameState {
  return {
    ...state,
    board: state.board.map((row) => row.map((piece) => (piece ? { ...piece } : null))),
    captured: { ...state.captured },
    moves: [...state.moves],
    lastMove: state.lastMove ? { ...state.lastMove, path: [...state.lastMove.path], capturedIds: [...state.lastMove.capturedIds] } : null,
  };
}

export function createInitialState(): GameState {
  const board: Board = Array.from({ length: BOARD_SIZE }, () =>
    Array<Piece | null>(BOARD_SIZE).fill(null),
  );

  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      if (!isPlayableSquare(row, col)) continue;
      if (row <= 2) {
        board[row][col] = { id: `b-${row}-${col}`, row, col, player: 'black', type: 'man' };
      } else if (row >= 5) {
        board[row][col] = { id: `w-${row}-${col}`, row, col, player: 'white', type: 'man' };
      }
    }
  }

  return {
    board,
    turn: 'black',
    status: 'playing',
    winner: null,
    moves: [],
    captured: { black: 0, white: 0 },
    quietPlyCount: 0,
    plies: 0,
    lastMove: null,
  };
}

export function pieceAt(state: GameState, square: Square): Piece | null {
  if (!inBounds(square.row, square.col)) return null;
  return state.board[square.row][square.col];
}

// ---------------------------------------------------------------------------
// Legal move generation
// ---------------------------------------------------------------------------

function buildMove(
  player: Player,
  path: Square[],
  capturedIds: string[],
  promotes: boolean,
): Move {
  return {
    id: moveId(path),
    player,
    from: path[0],
    to: path[path.length - 1],
    path,
    capturedIds,
    isCapture: capturedIds.length > 0,
    promotes,
  };
}

/**
 * Depth-first search of all maximal jump chains starting from `piece`.
 *
 * `capturedIds` serves two purposes: it records the removed pieces for the
 * resulting Move, and it prevents jumping over the same piece twice in one
 * chain. The board is never mutated during search; a candidate landing square
 * is free if it is empty OR holds a piece already captured earlier in `path`.
 *
 * Per the chosen rule variant, a chain ends when:
 *  - no further jump is available (mandatory continuation otherwise), or
 *  - a man reaches the promotion rank (crowning ends the turn).
 */
function collectJumpChains(
  board: Board,
  piece: Piece,
  path: Square[],
  capturedIds: string[],
  out: Move[],
  rules: RuleSettings,
  promoted: boolean,
): void {
  const dirs =
    piece.type === 'king' || rules.menCaptureBackwards
      ? [-1, 1]
      : [forwardDir(piece.player)];
  const current = path[path.length - 1];
  let extended = false;

  if (!rules.multiJumpRequired && path.length > 1) {
    out.push(buildMove(piece.player, path, capturedIds, promoted));
  }

  for (const dr of dirs) {
    for (const dc of [-1, 1]) {
      if (piece.type === 'king' && rules.flyingKings) {
        let distance = 1;
        while (true) {
          const midRow = current.row + dr * distance;
          const midCol = current.col + dc * distance;
          if (!inBounds(midRow, midCol)) break;
          const victim = board[midRow][midCol];
          if (victim) {
            if (victim.player !== piece.player && !capturedIds.includes(victim.id)) {
              const nextCapturedIds = [...capturedIds, victim.id];
              let landDistance = distance + 1;
              while (true) {
                const landRow = current.row + dr * landDistance;
                const landCol = current.col + dc * landDistance;
                if (!inBounds(landRow, landCol)) break;
                const occupant = board[landRow][landCol];
                if (occupant && !capturedIds.includes(occupant.id)) break;
                extended = true;
                const nextPath = [...path, { row: landRow, col: landCol }];
                const nextPiece: Piece = { ...piece, row: landRow, col: landCol };
                collectJumpChains(board, nextPiece, nextPath, nextCapturedIds, out, rules, promoted);
                landDistance++;
              }
            }
            break;
          }
          distance++;
        }
        continue;
      }

      const midRow = current.row + dr;
      const midCol = current.col + dc;
      const landRow = current.row + 2 * dr;
      const landCol = current.col + 2 * dc;

      if (!inBounds(landRow, landCol)) continue;
      const victim = board[midRow][midCol];
      if (!victim || victim.player === piece.player || capturedIds.includes(victim.id)) continue;

      const occupant = board[landRow][landCol];
      if (occupant && !capturedIds.includes(occupant.id)) continue;

      extended = true;
      const reachedBackRank = landRow === promotionRow(piece.player);
      const crownsNow = piece.type === 'man' && reachedBackRank;
      const nextPath: Square[] = [...path, { row: landRow, col: landCol }];
      const nextCapturedIds = [...capturedIds, victim.id];

      if (crownsNow && rules.crowningEndsCapture) {
        out.push(buildMove(piece.player, nextPath, nextCapturedIds, true));
      } else {
        const nextPiece: Piece = {
          ...piece,
          row: landRow,
          col: landCol,
          type: crownsNow ? 'king' : piece.type,
        };
        collectJumpChains(
          board,
          nextPiece,
          nextPath,
          nextCapturedIds,
          out,
          rules,
          promoted || crownsNow,
        );
      }
    }
  }

  if (rules.multiJumpRequired && !extended && path.length > 1) {
    out.push(buildMove(piece.player, path, capturedIds, promoted));
  }
}

function collectQuietMoves(board: Board, player: Player, rules: RuleSettings): Move[] {
  const moves: Move[] = [];

  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      const piece = board[row][col];
      if (!piece || piece.player !== player) continue;

      const dirs = piece.type === 'king' ? [-1, 1] : [forwardDir(player)];
      for (const dr of dirs) {
        for (const dc of [-1, 1]) {
          let distance = 1;
          while (true) {
            const toRow = row + dr * distance;
            const toCol = col + dc * distance;
            if (!inBounds(toRow, toCol) || board[toRow][toCol] !== null) break;
            moves.push(
              buildMove(
                player,
                [{ row, col }, { row: toRow, col: toCol }],
                [],
                piece.type === 'man' && toRow === promotionRow(player),
              ),
            );
            if (piece.type !== 'king' || !rules.flyingKings) break;
            distance++;
          }
        }
      }
    }
  }

  return moves;
}

/** Generate all legal turns for `player` on an arbitrary board. */
export function getLegalMovesForBoard(
  board: Board,
  player: Player,
  rules: RuleSettings = DEFAULT_RULES,
): Move[] {
  const captures: Move[] = [];

  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      const piece = board[row][col];
      if (!piece || piece.player !== player) continue;
      collectJumpChains(board, piece, [{ row, col }], [], captures, rules, false);
    }
  }

  let selectedCaptures = captures;
  if (rules.maximumCapture && captures.length > 0) {
    const max = Math.max(...captures.map((move) => move.capturedIds.length));
    selectedCaptures = captures.filter((move) => move.capturedIds.length === max);
  }

  if (selectedCaptures.length > 0 && rules.mandatoryCapture) return selectedCaptures;
  return [...selectedCaptures, ...collectQuietMoves(board, player, rules)];
}

export function getLegalMoves(
  state: GameState,
  player: Player = state.turn,
  rules: RuleSettings = DEFAULT_RULES,
): Move[] {
  return getLegalMovesForBoard(state.board, player, rules);
}

// ---------------------------------------------------------------------------
// State transitions & game-over detection
// ---------------------------------------------------------------------------

function countPieces(board: Board, player: Player): number {
  let count = 0;
  for (const row of board) {
    for (const piece of row) {
      if (piece?.player === player) count++;
    }
  }
  return count;
}

/**
 * Immutably apply a legal move. Throws if the move is not in the current legal
 * move list — this is also used by AIService to reject hallucinated AI moves.
 */
export function applyMove(
  state: GameState,
  move: Move,
  rules: RuleSettings = DEFAULT_RULES,
): GameState {
  if (state.status !== 'playing') {
    throw new Error('Cannot apply a move: the game is already over.');
  }
  const legal = getLegalMoves(state, state.turn, rules).some((candidate) => candidate.id === move.id);
  if (!legal) {
    throw new Error(`Illegal move: ${move.id}`);
  }

  const board: Board = state.board.map((row) => [...row]);
  const movingPiece = board[move.from.row][move.from.col];
  if (!movingPiece) throw new Error(`No piece at ${squareToNotation(move.from)}`);

  board[move.from.row][move.from.col] = null;
  for (const id of move.capturedIds) {
    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let col = 0; col < BOARD_SIZE; col++) {
        if (board[row][col]?.id === id) board[row][col] = null;
      }
    }
  }

  const promotedPiece: Piece = {
    ...movingPiece,
    row: move.to.row,
    col: move.to.col,
    type: move.promotes ? 'king' : movingPiece.type,
  };
  board[move.to.row][move.to.col] = promotedPiece;

  const nextPlayer = opponentOf(move.player);
  const quietPlyCount =
    move.isCapture || movingPiece.type === 'man' ? 0 : state.quietPlyCount + 1;

  let status: GameStatus = 'playing';
  let winner: Player | null = null;

  if (
    countPieces(board, nextPlayer) === 0 ||
    getLegalMovesForBoard(board, nextPlayer, rules).length === 0
  ) {
    winner = move.player;
    status = winner === 'black' ? 'black-wins' : 'white-wins';
  } else if (rules.drawAfterQuietMoves > 0 && quietPlyCount >= rules.drawAfterQuietMoves) {
    status = 'draw';
  }

  return {
    board,
    turn: nextPlayer,
    status,
    winner,
    moves: [...state.moves, move],
    captured: {
      black: state.captured.black + (move.player === 'black' ? move.capturedIds.length : 0),
      white: state.captured.white + (move.player === 'white' ? move.capturedIds.length : 0),
    },
    quietPlyCount,
    plies: state.plies + 1,
    lastMove: move,
  };
}

/**
 * Stateful convenience wrapper used by the Lit web component and available to
 * any consumer that prefers an imperative engine with an undo stack.
 */
export class CheckersEngine {
  private current: GameState;
  private snapshots: GameState[] = [];
  private ruleSettings: RuleSettings;

  constructor(initialState: GameState = createInitialState(), rules?: Partial<RuleSettings>) {
    this.current = cloneState(initialState);
    this.ruleSettings = { ...DEFAULT_RULES, ...(rules ?? {}) };
  }

  get state(): GameState {
    return this.current;
  }

  get rules(): RuleSettings {
    return { ...this.ruleSettings };
  }

  setRules(rules: Partial<RuleSettings>): RuleSettings {
    this.ruleSettings = { ...DEFAULT_RULES, ...rules };
    return this.rules;
  }

  getLegalMoves(player: Player = this.current.turn): Move[] {
    return getLegalMoves(this.current, player, this.ruleSettings);
  }

  makeMove(move: Move): GameState {
    this.snapshots.push(cloneState(this.current));
    this.current = applyMove(this.current, move, this.ruleSettings);
    return this.current;
  }

  undo(): GameState | null {
    const previous = this.snapshots.pop();
    if (previous) this.current = previous;
    return previous ?? null;
  }

  reset(): GameState {
    this.snapshots = [];
    this.current = createInitialState();
    return this.current;
  }

  loadState(state: GameState, rules?: Partial<RuleSettings>): void {
    this.snapshots = [];
    this.current = cloneState(state);
    if (rules) this.setRules(rules);
  }
}
