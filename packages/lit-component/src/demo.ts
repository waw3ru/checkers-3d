import './checkers-3d';
import type { Checkers3D } from './checkers-3d';
import type { GameState, Move } from '@checkers/core';
import { moveToNotation } from '@checkers/core';

const game = document.getElementById('game') as Checkers3D | null;
const log = document.getElementById('log') as HTMLUListElement | null;

function appendLog(text: string): void {
  if (!log) return;
  const item = document.createElement('li');
  item.textContent = text;
  log.prepend(item);
  while (log.children.length > 40) log.lastElementChild?.remove();
}

game?.addEventListener('move-made', (event) => {
  const { move, state } = (event as CustomEvent<{ move: Move; state: GameState }>).detail;
  appendLog(`Move ${state.plies}: ${moveToNotation(move)} (${move.player})`);
});

game?.addEventListener('game-over', (event) => {
  const { status, winner } = (event as CustomEvent<{ status: string; winner: string | null }>).detail;
  appendLog(`Game over: ${winner ? `${winner} wins` : status}`);
});

game?.addEventListener('ai-error', (event) => {
  const { message, usedFallback } = (event as CustomEvent<{ message: string; usedFallback: boolean }>).detail;
  appendLog(`AI ${usedFallback ? 'fallback' : 'error'}: ${message}`);
});
