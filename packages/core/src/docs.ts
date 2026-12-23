/**
 * docs.ts
 * ---------------------------------------------------------------------------
 * Shared documentation content for the Vue app and Lit web component "Docs"
 * tab. Keeping it in core avoids maintaining two divergent copies of the
 * beginner-friendly rules and the <checkers-3d> integration guide.
 */

export interface RuleSection {
  id: string;
  icon: 'board' | 'piece' | 'jump' | 'crown' | 'trophy' | 'mouse';
  title: string;
  subtitle: string;
  paragraphs: string[];
  bullets?: string[];
  tip?: string;
}

export const RULE_SECTIONS: readonly RuleSection[] = [
  {
    id: 'setup',
    icon: 'board',
    title: '1. The board and the stones',
    subtitle: 'A tiny playground of dark squares',
    paragraphs: [
      'The board has 8 rows and 8 columns — 64 squares in total. But we only play on the DARK squares, just like hopping from stone to stone across a little river.',
      'Each player gets 12 round stones. The dark, shiny Obsidian stones belong to one player, and the light Ivory stones belong to the other. Obsidian always goes first.',
      'At the start, Obsidian sits on the top three rows and Ivory sits on the bottom three rows. The middle two rows are empty, waiting for the first move.',
    ],
    tip: 'Imagine the stones are little frogs that can only hop onto dark lily pads.',
  },
  {
    id: 'walking',
    icon: 'piece',
    title: '2. How a stone walks',
    subtitle: 'One diagonal step at a time',
    paragraphs: [
      'A normal stone is called a "man". It walks only DIAGONALLY — that means like a staircase going up-left, up-right, down-left, or down-right, never straight up or straight across.',
      'It takes just ONE step per turn, and only FORWARD toward the other side of the board. Obsidian walks downward; Ivory walks upward. It cannot land on a square that already has a stone.',
      'Soon you will see glowing green rings on the squares where your stone is allowed to go. Tap the glowing ring to move there!',
    ],
    bullets: [
      'Diagonal only — like a staircase, never a straight line.',
      'One square per turn.',
      'Forward only until you become a King.',
      'Never land on top of another stone.',
    ],
  },
  {
    id: 'jumping',
    icon: 'jump',
    title: '3. Hop, hop, HOP! (Capturing)',
    subtitle: 'Jump over a neighbour to take them home',
    paragraphs: [
      'If an enemy stone sits right next to you on a diagonal, and the dark square immediately behind that enemy is EMPTY, you get to hop right over them — like playing hopscotch!',
      'The enemy you jumped over is captured and taken off the board. The game keeps a little counter so you can see how many stones each player has eaten.',
      'There is one very important rule: if you CAN jump, you MUST jump. You are not allowed to make a quiet move when a jump is available.',
    ],
    bullets: [
      'Jump over one enemy stone into the empty dark square behind it.',
      'The jumped stone disappears from the board.',
      'Capturing is mandatory — no skipping a jump!',
      'If your landing square lets you jump AGAIN, you keep hopping in the same turn. That is a "multi-jump" chain, and the 3D board plays the whole chain for you.',
      'If two different jumps are possible, you may pick the one you like best.',
    ],
    tip: 'Watch for the red glowing rings — they mean a jump (capture) is waiting!',
  },
  {
    id: 'king',
    icon: 'crown',
    title: '4. Becoming a King',
    subtitle: 'Reach the far end to get a golden crown',
    paragraphs: [
      'When one of your stones reaches the VERY LAST dark row on the enemy side, it gets promoted: a shiny golden 3D crown pops onto its head! Now it is a King.',
      'A King is special: it can walk one diagonal step FORWARD or BACKWARD, and it can also jump over enemies in both directions. That makes Kings very powerful helpers.',
      'Kings in this game are "stepping kings", not "flying kings" — they still move only one square at a time, not across the whole board.',
    ],
    tip: 'If a stone becomes a King in the middle of a multi-jump, the turn ends right there — the party pauses for the crown!',
  },
  {
    id: 'winning',
    icon: 'trophy',
    title: '5. Who wins the game?',
    subtitle: 'Take care of your stones and win the trophy',
    paragraphs: [
      'You win if you capture ALL of the other player\'s stones, or if the other player has no legal move left on their turn.',
      'If both players keep shuffling Kings around for 40 moves each without any capture and without any normal stone moving, the game is a draw — nobody wins, and you can start a fresh game.',
      'At any time you can open the Menu to undo a move, start a new game, switch between Human vs. Human and Human vs. AI, or change the board theme.',
    ],
  },
  {
    id: 'controls',
    icon: 'mouse',
    title: '6. Using the 3D board',
    subtitle: 'Spin, zoom, tap, play',
    paragraphs: [
      'Drag with your mouse or finger to spin the board around and look from any angle. Scroll (or pinch) to zoom in and out.',
      'Click or tap one of your stones to select it, then click a glowing ring to move or jump. When the turn changes, the camera gently turns to face whoever plays next, so their stones are always closest to you.',
      'This button opens this panel. In Human vs. Human mode everything runs right in your browser — no internet is needed after the first load.',
    ],
  },
];

export interface DocRow {
  name: string;
  type: string;
  defaultValue: string;
  description: string;
}

export const LIT_ATTRIBUTES: readonly DocRow[] = [
  {
    name: 'mode',
    type: '"human" | "ai"',
    defaultValue: '"human"',
    description: 'Local two-player game or Human (Obsidian) vs. AI (Ivory).',
  },
  {
    name: 'ai-provider',
    type: '"gemini" | "openai" | "claude"',
    defaultValue: '"gemini"',
    description: 'Which AI API the component calls on Ivory\'s turn.',
  },
  {
    name: 'api-key',
    type: 'string',
    defaultValue: '""',
    description: 'Your own provider key. Never hardcoded; set it from your app or the Settings tab.',
  },
  {
    name: 'model',
    type: 'string',
    defaultValue: 'provider fast model',
    description: 'Model ID (e.g. gemini-3.5-flash-lite, gpt-6-luna or claude-sonnet-4-5). Empty uses the default.',
  },
  {
    name: 'theme',
    type: '"wood" | "marble"',
    defaultValue: '"wood"',
    description: 'Procedural board material.',
  },
  {
    name: 'palette',
    type: '"obsidian-crimson" | "obsidian-ivory"',
    defaultValue: '"obsidian-crimson"',
    description: 'Accent colour on the light pieces.',
  },
  {
    name: 'game-state',
    type: 'GameState | JSON string | null',
    defaultValue: 'null',
    description: 'Host-supplied game state to resume; the component never stores state itself.',
  },
  {
    name: 'user-settings',
    type: 'CheckersUserSettings | null',
    defaultValue: 'null',
    description: 'Host-supplied settings (mode, provider, model, apiKey, rememberKey, theme, palette, rules).',
  },
  {
    name: 'rule-settings',
    type: 'RuleSettings',
    defaultValue: 'Classic American rules',
    description: 'Optional rule overrides (flying kings, mandatory capture, draw limit, etc.).',
  },
];

export interface DocEvent {
  name: string;
  detail: string;
  description: string;
}

export const LIT_EVENTS: readonly DocEvent[] = [
  {
    name: 'component-ready',
    detail: '{}',
    description: 'Fired after the component initializes its UI and attempts to initialize the 3D board.',
  },
  {
    name: 'move-made',
    detail: '{ move, state }',
    description: 'Fired after every completed turn (including animation).',
  },
  {
    name: 'state-change',
    detail: '{ state }',
    description: 'Fired after every move, undo or new game so the host can persist game state.',
  },
  {
    name: 'settings-change',
    detail: '{ settings }',
    description: 'Fired when the user changes mode, provider, model, API key, theme, palette or rules.',
  },
  {
    name: 'game-reset',
    detail: '{ state }',
    description: 'Fired when a new game starts so the host can clear persisted game state.',
  },
  {
    name: 'game-over',
    detail: '{ winner, status, state }',
    description: 'Fired when a player wins or the game is a draw; host can clear persisted state.',
  },
  {
    name: 'ai-error',
    detail: '{ message, usedFallback, attempts }',
    description: 'Fired when the AI fails or returns an invalid move and falls back.',
  },
];

export const LIT_SNIPPETS = {
  install: `npm install @checkers/core @checkers/lit-component three lit`,
  html: `<!-- 1. Register the custom element (from the ESM bundle or your bundler) -->
<script type="module" src="/checkers-3d.js"></script>

<!-- 2. Drop the element in your page; it fills its parent container -->
<div style="width: 100vw; height: 100dvh">
  <checkers-3d id="game" theme="wood"></checkers-3d>
</div>

<!-- 3. The host supplies state/settings and decides where to store them -->
<script type="module">
  const game = document.getElementById('game');
  const savedState = localStorage.getItem('checkers:state');
  const savedSettings = localStorage.getItem('checkers:settings');

  if (savedState) game.gameState = JSON.parse(savedState);
  if (savedSettings) game.userSettings = JSON.parse(savedSettings);

  game.addEventListener('state-change', (event) => {
    localStorage.setItem('checkers:state', JSON.stringify(event.detail.state));
  });
  game.addEventListener('settings-change', (event) => {
    localStorage.setItem('checkers:settings', JSON.stringify(event.detail.settings));
  });
  game.addEventListener('game-reset', () => localStorage.removeItem('checkers:state'));
  game.addEventListener('game-over', () => localStorage.removeItem('checkers:state'));
  game.addEventListener('move-made', (event) => {
    console.log('Turn', event.detail.state.plies, event.detail.move.id);
  });
  game.addEventListener('ai-error', (event) => {
    console.warn(event.detail.message, 'fallback:', event.detail.usedFallback);
  });
</script>`,
  library: `// Import once in your app entry point (Vite, Rollup, Webpack, etc.)
import '@checkers/lit-component';

const game = document.createElement('checkers-3d');
game.setAttribute('mode', 'human');   // attributes work for primitives
game.theme = 'marble';                // properties also work
game.userSettings = { mode: 'ai', provider: 'claude', model: 'claude-sonnet-4-5', apiKey: '', theme: 'marble', palette: 'obsidian-crimson' };
game.addEventListener('state-change', (event) => saveMyState(event.detail.state));
game.addEventListener('settings-change', (event) => saveMySettings(event.detail.settings));
document.body.appendChild(game);`,
} as const;
