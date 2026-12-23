# 3D Checkers (Draughts)

A full-featured **3D Checkers** game built with **Three.js**, available in two implementations that share one core engine, one WebGL renderer, and one AI client:

| Implementation | Stack | Output |
| --- | --- | --- |
| **Lit Web Component** | Three.js + Lit + TypeScript | Reusable `<checkers-3d>` custom element (`dist-lib/checkers-3d.js`) + demo page |
| **Full Vue App** | Lit + Three.js game element hosted by Vue 3 + Pinia | Installable PWA with offline Human vs. Human play |

All styling is hand-written **custom SCSS** (variables, mixins, responsive layout) — no CSS or UI component frameworks are used. Icons are **Lucide**.

**Author:** John Waweru `<Zisake LTD>` · waw3ru · [waweruj00@gmail.com](mailto:waweruj00@gmail.com)
**License:** [MIT](./LICENSE)

---

## What it does

- **Offline-first Vue PWA** — Workbox precaches the app shell, queues failed same-origin requests for background sync on reconnect, and shows a popup when a new version is released. In-progress games and settings are stored in **RxDB** (IndexedDB via Dexie) so you can resume where you left off; saved game state is cleared on a new game or when the game ends.
- **Human vs. Human (local)** — works completely offline after first load in the Vue PWA.
- **Human vs. AI** — choose **Google Gemini**, **OpenAI** or **Claude (Anthropic)**, pick or type a model ID, and supply your own API key. The AI receives the exact list of legal moves and returns a strict JSON `moveIndex`; invalid responses retry twice before falling back to a random legal move with a visible status toast.
- **Standard 8×8 American draughts** — diagonal movement, mandatory captures, full multi-jump chains, king promotion with a golden 3D crown, win/draw detection, undo, and move history.
- **Optional rule variants** — the default is Classic American; presets and plain-language switches cover flying kings, optional captures, jump-chain behavior, backward captures, longest-capture selection, and the quiet-move draw limit.
- **3D board** — procedural wood/marble textures, raised frame, turned lathe pieces (matte obsidian vs. polished ivory/crimson), directional + ambient lighting, soft shadows, hover/selection highlights, glowing legal-move rings, smooth slide/jump/capture animations, and a camera that automatically turns to face the player whose turn it is.
- **Shared Lit UI** — both the standalone demo and Vue PWA use `<checkers-3d>` for the game UI and renderer. The Vue Pinia store bridges component state/settings to RxDB and owns app-level PWA lifecycle; a startup splash appears before the game is ready.
- **In-app Docs** — beginner-friendly illustrated rules plus technical `<checkers-3d>` integration examples.

### Explicit rule choices
- Non-flying kings (one diagonal square in any direction).
- Mandatory capture; the player can choose among any available capture sequences (no "maximum captures" rule).
- Multi-jump chains must be completed; crowning during a chain ends the turn.
- 40 full moves per side without a capture or a man move ⇒ draw; no pieces or no legal moves ⇒ opponent wins.
- Obsidian (black) moves first and is always the human side in AI mode.
- These are the defaults; the match Settings tab offers named variants and individual overrides.

---

## Project structure

```
checkers/
├─ package.json                 # npm workspaces + root scripts
├─ pnpm-workspace.yaml
├─ tsconfig.base.json
├─ eslint.config.js
├─ LICENSE                      # MIT — John Waweru <Zisake LTD>
├─ README.md                    # This file
├─ HOW.md                       # Technical development walkthrough
├─ .github/workflows/
│  ├─ ci.yml                    # Lint, typecheck, build (Node 22 & 24)
│  └─ pages.yml                 # Builds both demos and deploys to GitHub Pages
└─ packages/
   ├─ core/                     # @checkers/core (zero UI framework deps)
   │  └─ src/
   │     ├─ CheckersEngine.ts   # Board state, legal moves, captures, win/draw
   │     ├─ Rules.ts            # Defaults, presets, and optional rule variants
   │     ├─ ThreeSceneManager.ts# Three.js scene, raycasting, animations, camera
   │     ├─ AIService.ts        # Gemini + OpenAI + Claude client, retries, fallback
   │     ├─ docs.ts             # Shared Docs tab content & code snippets
   │     └─ index.ts
   ├─ lit-component/            # @checkers/lit-component
   │  ├─ index.html             # Minimal <checkers-3d> demo page
   │  ├─ vite.config.ts         # Demo build
   │  ├─ vite.lib.config.ts     # ESM library build (dist-lib/checkers-3d.js)
   │  ├─ playwright.config.ts   # Headless Chromium E2E configuration
   │  ├─ tests/                 # Lit component browser tests
   │  └─ src/{checkers-3d.ts,styles.scss,demo.ts,demo.scss}
   └─ vue-app/                  # @checkers/vue-app (PWA)
      ├─ index.html
      ├─ public/                # Manifest icons & favicon
      ├─ vite.config.ts         # Vue + VitePWA (Workbox)
      └─ src/
         ├─ main.ts             # Pinia + registerSW
         ├─ stores/game.ts      # useGameStore
         ├─ App.vue             # Lit element host + PWA lifecycle prompts
         ├─ components/
         │  ├─ InstallPrompt.vue
         │  └─ UpdatePrompt.vue
         └─ styles/{_variables,_mixins,main}.scss
```

---

## Setup

**Prerequisites:** Node.js ≥ 22.12 (tested on 22 and 24 in CI) and pnpm 12+.

```bash
git clone <your-repository-url>
cd checkers
pnpm install
```

`pnpm install` links the three workspace packages (`@checkers/core`, `@checkers/lit-component`, `@checkers/vue-app`), so changes to `core` immediately affect both UIs.

### Optional: API keys for AI mode
No keys are needed for **Human vs. Human**. For **Human vs. AI**, open **Menu → Settings**, choose Google Gemini, OpenAI or Claude (Anthropic), pick/enter a model ID (defaults: `gemini-3.5-flash-lite`, `gpt-6-luna`, `claude-sonnet-4-5`), and paste your own key. Keys stay in memory unless you opt into **Remember settings & API key in RxDB (IndexedDB)**. Keys are never hardcoded, logged, or sent anywhere except directly to the chosen provider's official REST endpoint.

The `<checkers-3d>` Lit web component never stores game state or settings. Hosts pass `game-state` and `user-settings` inputs and persist the `state-change`, `settings-change`, `game-reset` and `game-over` events in whatever storage they choose.

---

## Running locally

```bash
npm run dev:lit    # Lit component demo   → http://localhost:5174
npm run dev:vue    # Vue 3 + Pinia PWA    → http://localhost:5173
```

Both dev servers can run side by side. In the Vue app, a service worker is only registered in production builds (`devOptions.enabled: false`), so to test offline/PWA features use the preview server below.

### Production builds & preview

```bash
npm run build               # Builds Lit demo + Lit ESM library + Vue PWA

npm run preview -w @checkers/lit-component   # http://localhost:4174
npm run preview -w @checkers/vue-app         # http://localhost:4173
```

Build outputs:
- `packages/lit-component/dist/` — Lit demo page
- `packages/lit-component/dist-lib/checkers-3d.js` — reusable ESM custom element bundle
- `packages/vue-app/dist/` — Vue PWA including `manifest.webmanifest`, `sw.js`, `workbox-*.js`, and icons

---

## Testing, linting & typechecking

```bash
npm run lint        # ESLint (TypeScript + Vue flat config)
npm run typecheck   # tsc for core & Lit, vue-tsc for Vue
npm run build       # Full production build of both implementations
pnpm --filter @checkers/lit-component exec playwright install chromium # one-time browser setup
pnpm --filter @checkers/lit-component test:e2e # headless Chromium smoke tests
```

The Playwright suite runs the Lit demo in headless Chromium using SwiftShader for low-overhead WebGL support. If Chromium is already installed locally, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to its executable to skip the browser download.

Manual verification checklist:
1. **Human vs. Human:** select a piece, move to a glowing ring; verify mandatory capture, multi-jump animation, king crown, auto camera rotation per turn, undo, and move history.
2. **AI mode:** enter a key, play as Obsidian; verify AI reasoning toast, retry/fallback behavior on an invalid key (random legal move + `ai-error` event), and graceful offline message.
3. **PWA/offline:** build and preview the Vue app, load it once online until "App cached — Human vs. Human is fully playable offline", then disable the network and reload — a full local game must still work.
4. **Lit element:** add `<checkers-3d mode="human">` to any HTML page, import `dist-lib/checkers-3d.js`, and listen for `component-ready`, `move-made`, `game-over`, `ai-error`.

---

## Deployment

`.github/workflows/ci.yml` runs lint, typecheck, and build on Node 22 and 24 for pushes to `main` and all pull requests. `.github/workflows/pages.yml` builds both demos with the correct repository base path and deploys them to GitHub Pages (enable **Settings → Pages → Source: GitHub Actions**).

---

## More technical detail

For the full architectural walkthrough — move-generation algorithms, raycasting math, animation queue, AI prompt/response validation, service worker precaching, and code examples from every layer — see **[HOW.md](./HOW.md)**.
