# HOW.md — Technical Walkthrough

This document explains **how 3D Checkers was designed and built**, layer by layer, with concrete code examples taken from the repository. For setup/run instructions see [README.md](./README.md).

---

## 1. Guiding principles

1. **Zero duplicated game logic.** All rules, WebGL rendering, AI communication, and documentation copy live in `packages/core`. Both the Lit element and the Vue app are thin adapters over it.
2. **Immutable rules, imperative visuals.** `CheckersEngine` produces plain immutable `GameState` snapshots; `ThreeSceneManager` owns mutable WebGL objects and exposes Promise-based animation methods. UI stores only publish snapshots.
3. **The AI never invents coordinates.** The engine's exact legal move list is enumerated and sent with indices; the LLM returns `{ "moveIndex": n, "reasoning": "..." }`, which is validated back against the same list before execution.
4. **Offline-first local play.** All assets are local/procedural (no external fonts, images, or CDNs). The Vue PWA precaches the whole app shell; Human vs. Human requires zero network.
5. **Explicit rule variant (American / English draughts):** non-flying kings, mandatory capture with free choice among captures, mandatory multi-jump continuation, crowning ends a capture chain, 40-move-per-side quiet draw rule, Obsidian (black) moves first, a1 is dark.

---

## 2. Monorepo wiring

Root `package.json` declares `packages/*` workspaces and npm-compatible scripts, with `pnpm-workspace.yaml` and `pnpm-lock.yaml` as the canonical lockfile used by CI:

```json
{
  "workspaces": ["packages/*"],
  "scripts": {
    "dev:lit": "npm run dev -w @checkers/lit-component",
    "dev:vue": "npm run dev -w @checkers/vue-app",
    "build": "npm run build -w @checkers/lit-component && npm run build -w @checkers/vue-app",
    "typecheck": "npm run typecheck -w @checkers/core && npm run typecheck -w @checkers/lit-component && npm run typecheck -w @checkers/vue-app",
    "lint": "eslint packages"
  }
}
```

`tsconfig.base.json` enforces strict TypeScript with `moduleResolution: "Bundler"` and a path alias to core sources:

```json
{
  "compilerOptions": {
    "strict": true,
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "verbatimModuleSyntax": true,
    "noEmit": true,
    "paths": { "@checkers/core": ["packages/core/src/index.ts"] }
  }
}
```

Each package's `package.json` exports TypeScript source directly (`"exports": { ".": { "types": "./src/index.ts", "import": "./src/index.ts" } }`), so Vite compiles core from source without a separate build step. Internal core imports use `.js` specifiers (standard TS ESM practice, resolved to `.ts` by Vite and TypeScript):

```ts
// packages/core/src/index.ts
export * from './CheckersEngine.js';
export * from './ThreeSceneManager.js';
export * from './AIService.js';
export * from './docs.js';
```

---

## 3. Core rules engine — `CheckersEngine.ts`

### 3.1 Data model

Coordinates are zero-based with `row 0` at the top (Obsidian's back rank) and `col 0` = file `a`. Playable squares satisfy `(row + col) % 2 === 1`, which makes `a1` (row 7, col 0) dark:

```ts
export type Player = 'black' | 'white';
export type PieceType = 'man' | 'king';
export interface Square { row: number; col: number }
export interface Piece extends Square { id: string; player: Player; type: PieceType }
export type Board = (Piece | null)[][];

export interface Move {
  id: string;            // deterministic: "d6-c5" or "a7-c5-e3"
  player: Player;
  from: Square;
  to: Square;
  path: Square[];        // [start, landing1, landing2, ...] — full chain
  capturedIds: string[]; // ids removed, in order
  isCapture: boolean;
  promotes: boolean;
}

export interface GameState {
  board: Board;
  turn: Player;
  status: 'playing' | 'black-wins' | 'white-wins' | 'draw';
  winner: Player | null;
  moves: Move[];                    // all plies
  captured: Record<Player, number>; // captures BY each player
  quietPlyCount: number;            // plies w/o capture or man move
  plies: number;
  lastMove: Move | null;
}
```

Representing a **whole multi-jump chain as one `Move`** with a `path` array is the key design decision: one object drives (a) rules validation, (b) the AI's `moveIndex` selection, (c) the 3D hop animation, and (d) human-readable notation.

Notation helpers convert between board coordinates and standard draughts algebraic notation (`a1`..`h8`), plus a FEN-like board diagram used in AI prompts:

```ts
squareToNotation({ row: 7, col: 0 }) // "a1"
moveToNotation(move)                 // "a7 x c5 x e3" or "d6-c5 (king)"

boardToNotation(createInitialState())
// ".b.b.b.b/b.b.b.b./.b.b.b.b/......../......../w.w.w.w./.w.w.w.w/w.w.w.w. b"
```

Initial setup: Obsidian on rows 0–2, Ivory on rows 5–7, only dark squares occupied, 12 pieces each.

### 3.2 Legal move generation: DFS for jump chains

`collectJumpChains` performs a depth-first search from every piece of the side to move. The board is **never mutated** during search; `capturedIds` doubles as the "already removed" set so a piece cannot be jumped twice:

```ts
function collectJumpChains(
  board: Board,
  piece: Piece,
  path: Square[],
  capturedIds: string[],
  out: Move[],
): void {
  const dirs = piece.type === 'king' ? [-1, 1] : [forwardDir(piece.player)];
  const current = path[path.length - 1];
  let extended = false;

  for (const dr of dirs) {
    for (const dc of [-1, 1]) {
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
      const nextPath = [...path, { row: landRow, col: landCol }];
      const nextCaptured = [...capturedIds, victim.id];

      if (piece.type === 'man' && reachedBackRank) {
        // American rule: crowning during a chain ends the turn.
        out.push(buildMove(piece.player, nextPath, nextCaptured, true));
      } else {
        collectJumpChains(board, { ...piece, row: landRow, col: landCol },
                          nextPath, nextCaptured, out);
      }
    }
  }
  // Mandatory continuation: only maximal chains are legal.
  if (!extended && path.length > 1) out.push(buildMove(piece.player, path, capturedIds, false));
}
```

`getLegalMovesForBoard` first gathers all captures; **if any exist, quiet moves are discarded** (mandatory capture):

```ts
export function getLegalMovesForBoard(board: Board, player: Player): Move[] {
  const captures: Move[] = [];
  /* ... run collectJumpChains from each piece of `player` ... */
  return captures.length > 0 ? captures : collectQuietMoves(board, player);
}
```

Example: an Obsidian man at `a7` with Ivory at `b6` and `d4` produces a single legal move `"a7 x c5 x e3"` with `path.length === 3`, `capturedIds.length === 2`.

### 3.3 Immutable transitions and game-over detection

`applyMove` re-validates the move against the current legal list (this is also what rejects hallucinated AI moves), clones the board, removes captured pieces by id, promotes if needed, updates counters, and computes status:

```ts
export function applyMove(state: GameState, move: Move): GameState {
  if (state.status !== 'playing') throw new Error('Game is already over.');
  if (!getLegalMoves(state).some((c) => c.id === move.id)) throw new Error(`Illegal move: ${move.id}`);

  const board = state.board.map((row) => [...row]);
  const moving = board[move.from.row][move.from.col]!;
  board[move.from.row][move.from.col] = null;
  for (const id of move.capturedIds) { /* locate and null that piece */ }
  board[move.to.row][move.to.col] = {
    ...moving, row: move.to.row, col: move.to.col,
    type: move.promotes ? 'king' : moving.type,
  };

  const nextPlayer = opponentOf(move.player);
  const quietPlyCount = move.isCapture || moving.type === 'man' ? 0 : state.quietPlyCount + 1;
  let status: GameStatus = 'playing';
  let winner: Player | null = null;

  if (countPieces(board, nextPlayer) === 0 ||
      getLegalMovesForBoard(board, nextPlayer).length === 0) {
    winner = move.player;
    status = winner === 'black' ? 'black-wins' : 'white-wins';
  } else if (quietPlyCount >= 80) {
    status = 'draw'; // 40 full moves per side without capture or man move
  }
  return { board, turn: nextPlayer, status, winner,
           moves: [...state.moves, move], /* ...captured, quietPlyCount, plies, lastMove */ };
}
```

A stateful convenience wrapper `CheckersEngine` (`makeMove`, `undo`, `reset`, `loadState`) is used by the Lit component; the Vue store calls the pure `applyMove` and manages its own snapshots.

**Quick Node verification** (Node ≥ 22 strips TypeScript types natively):

```bash
node --experimental-strip-types -e "
import { createInitialState, getLegalMoves, applyMove } from './packages/core/src/CheckersEngine.ts';
let s = createInitialState();
console.log(getLegalMoves(s).length);      // 7
s = applyMove(s, getLegalMoves(s)[0]);
console.log(s.turn, s.plies);              // white 1
"
```

---

## 4. WebGL renderer — `ThreeSceneManager.ts`

### 4.1 Coordinate mapping and aspect-aware initial zoom

Board row/col map to world X/Z with `TILE_SIZE = 1`, centered on the origin, board surface at `y = 0`:

```ts
function worldPosition(square: Square) {
  return {
    x: (square.col - (BOARD_SIZE - 1) / 2) * TILE_SIZE,
    z: (square.row - (BOARD_SIZE - 1) / 2) * TILE_SIZE,
  };
}
```

The initial camera distance is computed from the vertical FOV (42°) and container aspect so the full framed board (8.84 world units + margin) is always visible, zoomed out a bit for clarity:

```ts
const halfFovTan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
const requiredForHeight = 5.8 / halfFovTan;
const requiredForWidth  = 5.8 / (halfFovTan * Math.max(aspect, 0.45));
const initialDistance   = Math.min(Math.max(requiredForHeight, requiredForWidth), 24);
const polar             = THREE.MathUtils.degToRad(47);
this.camera.position.set(0, initialDistance * Math.cos(polar),
                            initialDistance * Math.sin(polar));
this.controls.maxDistance = 26;
this.scene.fog = new THREE.Fog(0x0d1118, 22, 40); // behind the board
```

### 4.2 Procedural wood/marble and turned pieces

`CanvasTexture` generators draw grain lines or marble veins with a deterministic PRNG (no external assets, works offline):

```ts
const texture = new THREE.CanvasTexture(canvas);
texture.colorSpace = THREE.SRGBColorSpace;
texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
```

Pieces are revolved from a 2D profile via `THREE.LatheGeometry`, so they have beveled rims and a raised center:

```ts
const profile = [
  new THREE.Vector2(0, 0),      new THREE.Vector2(0.30, 0),
  new THREE.Vector2(0.35, 0.035), new THREE.Vector2(0.35, 0.095),
  new THREE.Vector2(0.31, 0.135), new THREE.Vector2(0.27, 0.145),
  new THREE.Vector2(0.25, 0.175), new THREE.Vector2(0.19, 0.195),
  new THREE.Vector2(0, 0.195),
];
this.pieceGeometry = new THREE.LatheGeometry(profile, 40);
```

Kings receive an additional 3D golden crown group (base disc + torus ring + five cone spikes), popped in with an `easeOutBack` scale animation on promotion. Theme/palette changes dispose old textures and materials via a `themeResources` list so repeated toggling never leaks GPU memory.

### 4.3 Raycasting: turning a click into a board square

Pointer coordinates are converted to Normalized Device Coordinates (`-1..1`), a `Raycaster` is cast through the camera, and the first hit is walked up its parent chain until a node with `userData.square` is found (set on both tile meshes and piece groups). A 6 px drag threshold keeps OrbitControls rotations from being treated as clicks:

```ts
private pickSquare(clientX: number, clientY: number): Square | null {
  const rect = this.renderer.domElement.getBoundingClientRect();
  this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  this.raycaster.setFromCamera(this.pointer, this.camera);

  const hits = this.raycaster.intersectObjects([...this.piecesGroup.children, ...this.tiles], true);
  for (const hit of hits) {
    let node: THREE.Object3D | null = hit.object;
    while (node) {
      if (node.userData.square) return node.userData.square as Square;
      node = node.parent;
    }
  }
  return null;
}

private readonly handlePointerUp = (event: PointerEvent): void => {
  if (!this.pointerDown) return;
  const dist = Math.hypot(event.clientX - this.pointerDown.x,
                          event.clientY - this.pointerDown.y);
  this.pointerDown = null;
  if (dist > DRAG_THRESHOLD_PX) return;
  const square = this.pickSquare(event.clientX, event.clientY);
  if (square) this.onSquareClick?.(square);
};
```

### 4.4 Animation loop & Promise-based moves

A single `requestAnimationFrame` loop advances a task queue (`AnimationTask[]`), pulses legal target rings by scaling, updates OrbitControls damping, and renders. Each task reports normalized `t`, receives an eased value, and resolves a Promise on completion:

```ts
private queueTask(duration: number, update: (easedT: number) => void): Promise<void> {
  return new Promise<void>((resolve) => {
    this.animations.push({ elapsed: 0, duration, update, complete: resolve });
  });
}
```

`animateMove(move)` walks `move.path` hop by hop:
- Non-capture: smooth slide with a small arc (`0.24`).
- Capture: higher arc (`0.72`), and at the hop midpoint the victim piece (found at `(from + to) / 2`) is removed with a shrink/sink/spin animation.
- Promotion: crown pop-in at the end.

Because `animateMove()` resolves only after all hops/removals/crowning, both UIs commit the new `GameState` only after the visuals finish:

```ts
await scene.animateMove(move);
state.value = applyMove(state.value, move);
```

### 4.5 Automatic turn-based camera rotation

White's back rank is at `+Z`, black's at `-Z`. `setTurnPlayer(player)` animates **only the azimuthal angle**, preserving the user's zoom distance and elevation, taking the shortest angular path:

```ts
const targetTheta = player === 'white' ? 0 : Math.PI;
const offset = this.camera.position.clone().sub(this.controls.target);
const radius = offset.length();
const polar = Math.acos(THREE.MathUtils.clamp(offset.y / radius, -1, 1));
const fromTheta = Math.atan2(offset.x, offset.z);
let deltaTheta = targetTheta - fromTheta;
while (deltaTheta > Math.PI) deltaTheta -= Math.PI * 2;
while (deltaTheta < -Math.PI) deltaTheta += Math.PI * 2;
```

Each frame recomputes the camera position from `(theta, radius, polar)`; damping is disabled during the 650 ms swing and restored on finish. `handlePointerDown` cancels any active camera turn so manual orbiting always wins. `syncBoard(state)` snaps the camera instantly (used on init/reset/undo).

### 4.6 Cleanup

`dispose()` cancels the RAF loop, cancels camera turns, disconnects `ResizeObserver`, removes pointer/window listeners, disposes `OrbitControls`, every tracked geometry/material/texture, and finally `renderer.dispose()` + removes the canvas. Both UIs call it on unmount.

---

## 5. AI service — `AIService.ts`

### 5.1 Prompt formatting

Instead of asking the model to calculate coordinates, the service sends a board diagram plus the **exact legal moves with indices**:

```ts
export function buildAIPrompt(state: GameState, legalMoves: Move[]): string {
  const lines = legalMoves.map(
    (move, index) =>
      `${index}: ${moveToNotation(move)} | from=${squareToNotation(move.from)} ` +
      `to=${squareToNotation(move.to)} | captures=${move.capturedIds.length} ` +
      `| promotion=${move.promotes}`,
  );
  return [
    'Board (top row = rank 8, left column = file a):',
    boardToNotation(state),
    `Side to move: ${state.turn}`,
    `Legal moves (count=${legalMoves.length}):`,
    ...lines,
    `Select the best moveIndex (0..${legalMoves.length - 1}) as strict JSON.`,
  ].join('\n');
}
```

Example output:

```text
Board (top row = rank 8, left column = file a):
.b.b.b.b/b.b.b.b./.b.b.b.b/......../......../w.w.w.w./.w.w.w.w/w.w.w.w. b
Side to move: black
Legal moves (count=7):
0: b6-a5 | from=b6 to=a5 | captures=0 | promotion=false
1: b6-c5 | from=b6 to=c5 | captures=0 | promotion=false
...
```

### 5.2 Provider calls (JSON mode & header-based keys)

Gemini uses the `x-goog-api-key` header and `responseSchema`; OpenAI uses `Authorization: Bearer` and `response_format: { type: 'json_object' }`:

```ts
// Gemini
fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
  body: JSON.stringify({
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents,
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: { moveIndex: { type: 'INTEGER' }, reasoning: { type: 'STRING' } },
        required: ['moveIndex', 'reasoning'],
      },
    },
  }),
});
```

```ts
// OpenAI
fetch('https://api.openai.com/v1/chat/completions', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
  body: JSON.stringify({
    model, temperature: 0.2,
    response_format: { type: 'json_object' },
    messages,
  }),
});
```

Keys are **never placed in URLs**, logs, or error strings.

### 5.3 Validation, retries, fallback

`extractJSONObject` strips markdown fences and parses the first JSON object; `validateResponse` checks that `moveIndex` is an integer in `[0, legalMoves.length - 1]`. Up to **2 retries** (3 attempts total) resend the previous model output plus a correction prompt; every failure path ends with `randomLegalMove(legalMoves)` and a descriptive `error` string so the UI can show a toast and emit `ai-error`:

```ts
async chooseMove(state, legalMoves, settings): Promise<AIResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine)
    return fallback('You are offline. AI moves need a network connection.', 0);
  if (!settings.apiKey.trim())
    return fallback('No API key configured...', 0);

  const prompt = buildAIPrompt(state, legalMoves);
  for (let retry = 0; retry <= MAX_RETRIES; retry++) {
    try {
      const raw = settings.provider === 'gemini'
        ? await callGemini(settings, transcript)
        : await callOpenAI(settings, transcript);
      const validated = validateResponse(raw, legalMoves);
      return { ...validated, attempts: retry + 1, usedFallback: false };
    } catch (error) { /* record error, keep lastRaw for correction */ }
  }
  return fallback(lastError, MAX_RETRIES + 1);
}
```

`AbortController` enforces a 25 s timeout per request.

---

## 6. Shared docs data — `docs.ts`

`RULE_SECTIONS`, `LIT_ATTRIBUTES`, `LIT_EVENTS`, and `LIT_SNIPPETS` live in core so the Vue **Docs** tab and the Lit **Docs** tab can never drift apart. Both render `RULE_SECTIONS` with mapped Lucide icons and a live mini-board derived from their current `GameState.board`, plus copyable code blocks for integrating `<checkers-3d>`.

---

## 7. Lit web component — `packages/lit-component`

### 7.1 Reactive API & Shadow DOM SCSS

Decorators expose attributes/properties; SCSS is compiled by Vite with `?inline` and turned into a Lit `CSSResult` via `unsafeCSS`, giving fully encapsulated styles:

```ts
import { LitElement, html, unsafeCSS } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import componentStyles from './styles.scss?inline';

@customElement('checkers-3d')
export class Checkers3D extends LitElement {
  static styles = unsafeCSS(componentStyles);

  @property({ type: String, reflect: true }) mode: 'human' | 'ai' = 'human';
  @property({ type: String, attribute: 'ai-provider', reflect: true }) aiProvider: AIProvider = 'gemini';
  @property({ type: String, attribute: 'api-key' }) apiKey = '';
  @property({ type: String, reflect: true }) model = '';
  @property({ type: String, reflect: true }) theme: BoardTheme = 'wood';
  @property({ type: Object, attribute: 'game-state' }) gameState: GameState | string | null = null;
  @property({ type: Object, attribute: 'user-settings' }) userSettings: CheckersUserSettings | null = null;
}
```

`lit-component/src/vite-env.d.ts` declares `*.scss?inline` so TypeScript accepts the import.

### 7.2 Lucide icons in Lit

The vanilla `lucide` package exports icon node arrays; `createElement` builds an `SVGElement` whose `outerHTML` is injected with `unsafeHTML` (static, trusted library markup):

```ts
function lucide(name: keyof typeof ICON, size = 16): ReturnType<typeof unsafeHTML> {
  return unsafeHTML(createElement(ICON[name], {
    width: String(size), height: String(size), 'stroke-width': '2', 'aria-hidden': 'true',
  }).outerHTML);
}
```

### 7.3 Events & lifecycle

Standard `CustomEvent`s with `bubbles: true, composed: true` cross the Shadow DOM boundary:

```ts
this.dispatchEvent(new CustomEvent('move-made', {
  detail: { move, state }, bubbles: true, composed: true,
}));
// also: 'state-change' → { state }, 'settings-change' → { settings },
//       'game-reset' → { state }, 'game-over' → { winner, status, state },
//       'ai-error' → { message, usedFallback, attempts }
```

`firstUpdated()` creates the `ThreeSceneManager`; `updated()` reacts to `theme`/`palette`, applies host-supplied `game-state` and `user-settings` inputs, and emits `settings-change` for internal setting changes; `disconnectedCallback()` disposes the scene, timers, and window listeners. The component never writes to localStorage or any database.

### 7.4 Embedding example

```html
<div style="width:100vw;height:100dvh">
  <checkers-3d id="game" mode="ai" ai-provider="gemini"
               model="gemini-3.5-flash-lite" theme="wood"></checkers-3d>
</div>
<script type="module" src="/checkers-3d.js"></script>
<script type="module">
  const game = document.getElementById('game');
  if (savedState) game.gameState = JSON.parse(savedState);
  if (savedSettings) game.userSettings = JSON.parse(savedSettings);
  game.addEventListener('state-change', (e) => saveState(e.detail.state));
  game.addEventListener('settings-change', (e) => saveSettings(e.detail.settings));
  game.addEventListener('game-reset', () => clearSavedState());
  game.addEventListener('game-over', () => clearSavedState());
  game.addEventListener('ai-error',  (e) => console.warn(e.detail.message));
</script>
```

`vite.lib.config.ts` builds `dist-lib/checkers-3d.js` as an ESM library with `lit`, `three`, and `@checkers/core` externalized.

---

## 8. Vue 3 + Pinia app — `packages/vue-app`

### 8.1 Setup store with an imperative WebGL bridge

`useGameStore` is a Pinia setup store holding reactive `GameState`, settings, toast, online status, and PWA update flags. The `ThreeSceneManager` is kept in a **`shallowRef`** so Vue never deep-proxies WebGL objects:

```ts
const engine = new CheckersEngine(createInitialState()); // outside reactivity
const state = ref<GameState>(cloneState(engine.state));
const scene = shallowRef<ThreeSceneManager | null>(null);

function registerScene(manager: ThreeSceneManager | null): void {
  scene.value = manager;
  if (manager) manager.syncBoard(state.value);
  refreshHighlights();
  maybeRunAI();
}
```

`GameBoardCanvas.vue` creates and registers the manager on `onMounted`, watches `store.theme`, and calls `store.registerScene(null); manager.dispose();` on `onBeforeUnmount`.

### 8.2 Turn sequencing & undo

```ts
async function commitMove(move: Move): Promise<void> {
  isAnimating.value = true;
  selected.value = null;
  refreshHighlights();
  try {
    await scene.value?.animateMove(move);          // visual animation first
    snapshots.value = [...snapshots.value, cloneState(state.value)];
    engine.loadState(state.value);
    state.value = applyMove(state.value, move);    // then immutable state update
    refreshHighlights();
    void scene.value?.setTurnPlayer(state.value.turn); // smoothly turn camera
  } catch (error) { showToast(String(error), 'error'); }
  finally { isAnimating.value = false; }
  maybeRunAI();
}
```

`aiScheduledForPly` guards against double-triggering an AI turn. `undoMove()` pops state snapshots (in AI mode it rewinds to the previous human turn), calls `engine.loadState(previous)` and `scene.syncBoard(previous)` — which also snaps the camera to the active side.

### 8.3 Full-bleed UI & animated resizable popup

`App.vue` renders `<GameBoardCanvas />` at `100vw × 100dvh`, a floating `SlidersHorizontal` Lucide button, and `<GamePanel />`. `GamePanel.vue` hosts four tabs (`Controls`, `Move history`, `Settings`, `Docs`), an `Maximize2`/`Minimize2` toggle, and a deliberately **contrasting light parchment/gold footer** (serif typography vs. the dark glass UI) crediting the game, technologies, and author.

Automatic + manual resizing is animated with CSS transitions:

```scss
.game-panel {
  width: 540px; height: 600px;
  transition: width 0.36s cubic-bezier(0.22, 1, 0.36, 1),
              height 0.36s cubic-bezier(0.22, 1, 0.36, 1);
  &.tab-docs  { width: 860px;  height: 760px; } // content-heavy Docs tab
  &.expanded  { width: 1040px; height: 880px; } // manual enlarge
  @media (prefers-reduced-motion: reduce) { transition: none; }
}
```

### 8.4 Custom SCSS system

`src/styles/_variables.scss` defines palette, radii, shadows, and font stacks; `_mixins.scss` provides `@mixin panel`, `label`, `input`, `button`, `button-primary`. Component `<style scoped lang="scss">` files `@use` these partials — no Tailwind/Bootstrap/Vuetify anywhere.

---

## 9. PWA & offline capability — Vue app

`vite.config.ts` adds `VitePWA` with `registerType: 'prompt'` (so an update never reloads mid-game):

```ts
VitePWA({
  registerType: 'prompt',
  manifest: {
    name: '3D Checkers — Vue Edition',
    display: 'standalone',
    start_url: '.', scope: '.',
    icons: [ /* icon.svg, icon-192.png, icon-512.png */ ],
  },
  workbox: {
    globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
    navigateFallback: 'index.html',
    runtimeCaching: [
      {
        urlPattern: ({ request, sameOrigin }) => sameOrigin && request.destination === 'document',
        handler: 'NetworkFirst',
        options: {
          cacheName: 'checkers-pages',
          networkTimeoutSeconds: 5,
          precacheFallback: { fallbackURL: 'index.html' },
          backgroundSync: { name: 'checkers-page-sync', options: { maxRetentionTime: 10080 } },
        },
      },
      {
        urlPattern: ({ request, sameOrigin }) => sameOrigin && request.destination === 'manifest',
        handler: 'StaleWhileRevalidate',
        options: {
          cacheName: 'checkers-manifest',
          backgroundSync: { name: 'checkers-manifest-sync', options: { maxRetentionTime: 10080 } },
        },
      },
    ],
    cleanupOutdatedCaches: true,
    clientsClaim: true,
  },
  devOptions: { enabled: false },
})
```

The production build precaches ~13 entries (app shell, JS/CSS, manifest, icons), registers a `NavigationRoute` fallback to `index.html`, uses Workbox `BackgroundSyncPlugin` queues to replay failed same-origin page/manifest requests when connectivity returns, and shows an **update popup** when a new service worker is waiting; **no runtime cache intercepts Gemini/OpenAI requests**. `main.ts` registers the service worker and awaits RxDB hydration before mounting:

```ts
const updateSW = registerSW({
  onOfflineReady: () => store.setOfflineReady(true),
  onNeedRefresh: () => store.setSWUpdate(() => updateSW(true)),
});
await store.initialize();
```

`src/db/persistence.ts` uses **RxDB** with the Dexie (IndexedDB) storage and AJV validation, storing the current `GameState` and `CheckersUserSettings` in separate collections. The store persists settings changes and every completed move/undo, restores an in-progress game (rebuilding undo snapshots from the move list), and clears the saved game on a new game, win, loss, or draw. The store tracks `isOnline` via `window` `online`/`offline` events; the UI shows an "Offline" chip and an offline card with a one-click switch to Human vs. Human, while `AIService` short-circuits with a clear error instead of retrying. `pages.yml` builds with `--base=/<repo>/vue/`, which Vite propagates to the manifest and service worker registration.

---

## 10. Verification & CI

- `npm run lint` → ESLint flat config (`@eslint/js`, `typescript-eslint`, `eslint-plugin-vue` with `tseslint.parser` for `<script setup lang="ts">`).
- `npm run typecheck` → `tsc --noEmit` for core/Lit, `vue-tsc --noEmit` for Vue.
- `npm run build` → Lit demo + `dist-lib/checkers-3d.js` + Vue PWA with Workbox precache manifest.
- `.github/workflows/ci.yml` runs all three on Node 22 and 24; `pages.yml` deploys both demos to GitHub Pages.
- Engine rules (opening moves, multi-jump DFS, crown-ends-chain, king movement, win detection) and AI retry/fallback logic were additionally exercised with Node scripts and both built UIs were smoke-tested in headless Chrome (tabs, Docs content, animated panel resizing, zero console errors).

---

## 11. Key trade-offs & extension points

| Decision | Rationale | How to change |
| --- | --- | --- |
| Non-flying kings, crowning ends a chain | Standard American checkers; simpler legal move enumeration | Edit `collectJumpChains` in `CheckersEngine.ts` for international/flying rules |
| Complete chain per `Move` | Single source of truth for validation, AI index, and animation | Requires step-by-step turn state if partial chains are desired |
| AI always plays Ivory (white) | Human opens as Obsidian, matching "black moves first" | Swap the `turn !== 'white'` check in both UIs |
| Keys in memory by default | Avoid accidental persistence of secrets | Vue app: user opts in via the remember checkbox (RxDB); Lit component: host decides via `settings-change` |
| `registerType: 'prompt'` | No forced reload during a match | Switch to `'autoUpdate'` in `vite.config.ts` if desired |

---

**Author:** John Waweru `<Zisake LTD>` · [waweruj00@gmail.com](mailto:waweruj00@gmail.com)
**License:** MIT — see [LICENSE](./LICENSE).
