/**
 * <checkers-3d> — reusable Lit web component wrapping @checkers/core.
 *
 * The 3D board fills the entire host element. A floating Lucide-icon button
 * opens a tabbed popup (Controls / Move history / Settings) layered over the
 * scene, with a contrasting attribution footer.
 *
 * Attributes / reactive properties:
 *   mode         "human" | "ai"            (default "human")
 *   ai-provider  "gemini" | "openai" | "claude" (default "gemini")
 *   api-key      string                    (user-supplied; never hardcoded)
 *   model        string                    (defaults to provider's fast model)
 *   theme        "wood" | "marble"         (default "wood")
 *   persist-key  boolean                   (opt-in localStorage persistence)
 *
 * Standard CustomEvents (bubbles + composed so they cross the Shadow DOM):
 *   move-made   detail: { move, state }
 *   game-over   detail: { winner, status, state }
 *   ai-error    detail: { message, usedFallback, attempts }
 */

import type {
    AIProvider,
    BoardTheme,
    GameState,
    Move,
    PiecePalette,
    Square,
} from '@checkers/core';
import {
  AIService,
  AI_MODEL_PRESETS,
  AI_PROVIDER_LABELS,
  CheckersEngine,
  LIT_ATTRIBUTES,
  LIT_EVENTS,
  LIT_SNIPPETS,
  RULE_SECTIONS,
  ThreeSceneManager,
  createInitialState,
  defaultModelFor,
  moveToNotation,
  squareEquals,
} from '@checkers/core';
import type { RuleSection } from '@checkers/core';
import type { CSSResultGroup, PropertyValues, TemplateResult } from 'lit';
import { LitElement, html, unsafeCSS } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import type { IconNode } from 'lucide';
import { createElement, icons } from 'lucide';
import componentStyles from './styles.scss?inline';

const STORAGE_KEY = 'checkers3d:lit:apiKey';

const ICON: Record<string, IconNode> = {
  menu: icons.SlidersHorizontal,
  gamepad: icons.Gamepad2,
  history: icons.History,
  settings: icons.Settings2,
  book: icons.BookOpen,
  close: icons.X,
  maximize: icons.Maximize2,
  minimize: icons.Minimize2,
  copy: icons.Copy,
  check: icons.Check,
  users: icons.Users,
  bot: icons.Bot,
  plus: icons.Plus,
  undo: icons.RotateCcw,
  palette: icons.Palette,
  wifiOff: icons.WifiOff,
  eye: icons.Eye,
  eyeOff: icons.EyeOff,
  trash: icons.Trash2,
  shield: icons.ShieldCheck,
  dices: icons.Dices,
  code: icons.Code2,
  user: icons.UserRound,
  mail: icons.Mail,
  board: icons.Grid3X3,
  piece: icons.Circle,
  jump: icons.MoveUpRight,
  crown: icons.Crown,
  trophy: icons.Trophy,
  mouse: icons.MousePointerClick,
  sparkles: icons.Sparkles,
};

const RULE_ICON_KEY: Record<RuleSection['icon'], keyof typeof ICON> = {
  board: 'board',
  piece: 'piece',
  jump: 'jump',
  crown: 'crown',
  trophy: 'trophy',
  mouse: 'mouse',
};

function lucide(name: keyof typeof ICON, size = 16): ReturnType<typeof unsafeHTML> {
  const svg = createElement(ICON[name], {
    width: String(size),
    height: String(size),
    'stroke-width': '2',
    'aria-hidden': 'true',
  });
  return unsafeHTML(svg.outerHTML);
}

type PanelTab = 'controls' | 'history' | 'settings' | 'docs';

@customElement('checkers-3d')
export class Checkers3D extends LitElement {
  static styles: CSSResultGroup = unsafeCSS(componentStyles);

  @property({ type: String, reflect: true }) mode: 'human' | 'ai' = 'human';
  @property({ type: String, attribute: 'ai-provider', reflect: true }) aiProvider: AIProvider = 'gemini';
  @property({ type: String, attribute: 'api-key' }) apiKey = '';
  @property({ type: String, reflect: true }) model = '';
  @property({ type: String, reflect: true }) theme: BoardTheme = 'wood';
  @property({ type: Boolean, attribute: 'persist-key', reflect: true }) persistKey = false;
  @property({ type: String, attribute: 'palette' }) palette: PiecePalette = 'obsidian-crimson';

  @state() private gameState: GameState = createInitialState();
  @state() private selected: Square | null = null;
  @state() private busy = false;
  @state() private aiThinking = false;
  @state() private panelOpen = false;
  @state() private activeTab: PanelTab = 'controls';
  @state() private expanded = false;
  @state() private copiedKey: string | null = null;
  @state() private showKey = false;
  @state() private isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  @state() private lastReasoning = '';
  @state() private toast: { text: string; kind: 'error' | 'info' } | null = null;

  @query('.canvas-host') private canvasHost!: HTMLElement;

  private readonly engine = new CheckersEngine();
  private scene: ThreeSceneManager | null = null;
  private toastTimer: number | undefined;
  private aiScheduledForPly = -1;

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.persistKey && !this.apiKey) {
      try {
        this.apiKey = localStorage.getItem(STORAGE_KEY) ?? '';
      } catch {
        // Storage may be unavailable in private browsing contexts.
      }
    }
    window.addEventListener('online', this.handleOnline);
    window.addEventListener('offline', this.handleOffline);
    window.addEventListener('keydown', this.handleKeydown);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this.toastTimer !== undefined) clearTimeout(this.toastTimer);
    window.removeEventListener('online', this.handleOnline);
    window.removeEventListener('offline', this.handleOffline);
    window.removeEventListener('keydown', this.handleKeydown);
    this.scene?.dispose();
    this.scene = null;
  }

  protected override firstUpdated(): void {
    this.initScene();
    this.maybeRunAI();
  }

  protected override updated(changed: PropertyValues<this>): void {
    if (!this.scene && this.canvasHost) this.initScene();
    if (changed.has('theme')) this.scene?.setTheme(this.theme);
    if (changed.has('palette')) this.scene?.setPalette(this.palette);
    if (changed.has('persistKey') || changed.has('apiKey')) this.syncStoredKey();
    if (changed.has('mode') || changed.has('aiProvider')) this.maybeRunAI();
  }

  private readonly handleOnline = (): void => {
    this.isOnline = true;
  };

  private readonly handleOffline = (): void => {
    this.isOnline = false;
    if (this.mode === 'ai') {
      this.showToast('You are offline: AI is unavailable. Human vs. Human still works.', 'error');
    }
  };

  private readonly handleKeydown = (event: KeyboardEvent): void => {
    if (this.panelOpen && event.key === 'Escape') this.panelOpen = false;
  };

  private initScene(): void {
    if (this.scene || !this.canvasHost) return;
    this.scene = new ThreeSceneManager({
      container: this.canvasHost,
      theme: this.theme,
      palette: this.palette,
      onSquareClick: (square) => void this.handleSquareClick(square),
    });
    this.scene.syncBoard(this.engine.state);
    this.refreshHighlights();
  }

  private syncStoredKey(): void {
    try {
      if (this.persistKey && this.apiKey) localStorage.setItem(STORAGE_KEY, this.apiKey);
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage quota / privacy errors; in-memory key still works.
    }
  }

  private refreshHighlights(): void {
    const legalTargets = this.selected
      ? this.engine.getLegalMoves().filter((move) => squareEquals(move.from, this.selected!))
      : [];
    this.scene?.setHighlights({
      selected: this.selected,
      legalTargets,
      lastMove: this.gameState.lastMove,
    });
  }

  private async handleSquareClick(square: Square): Promise<void> {
    if (this.busy || this.aiThinking || this.gameState.status !== 'playing') return;
    if (this.mode === 'ai' && this.gameState.turn !== 'black') return;

    const legal = this.engine.getLegalMoves();
    const candidates = this.selected
      ? legal.filter((move) => squareEquals(move.from, this.selected!))
      : [];
    const chosen = candidates.find((move) => squareEquals(move.to, square));
    if (chosen) {
      await this.commitMove(chosen);
      return;
    }

    const piece = this.engine.state.board[square.row][square.col];
    this.selected = piece && piece.player === this.gameState.turn ? square : null;
    this.refreshHighlights();
  }

  private async commitMove(move: Move): Promise<void> {
    this.busy = true;
    this.selected = null;
    this.refreshHighlights();
    try {
      await this.scene?.animateMove(move);
      const state = this.engine.makeMove(move);
      this.gameState = state;
      this.refreshHighlights();
      void this.scene?.setTurnPlayer(state.turn);
      this.dispatchEvent(
        new CustomEvent('move-made', {
          detail: { move, state },
          bubbles: true,
          composed: true,
        }),
      );
      if (state.status !== 'playing') {
        this.dispatchEvent(
          new CustomEvent('game-over', {
            detail: { winner: state.winner, status: state.status, state },
            bubbles: true,
            composed: true,
          }),
        );
      }
    } catch (error) {
      this.showToast(error instanceof Error ? error.message : 'Could not complete the move.', 'error');
    } finally {
      this.busy = false;
    }
    this.maybeRunAI();
  }

  private maybeRunAI(): void {
    if (this.mode !== 'ai' || this.gameState.status !== 'playing') return;
    if (this.gameState.turn !== 'white') return; // Human always plays black (moves first).
    if (this.aiThinking || this.busy || this.aiScheduledForPly === this.gameState.plies) return;
    this.aiScheduledForPly = this.gameState.plies;
    void this.runAITurn();
  }

  private async runAITurn(): Promise<void> {
    const legal = this.engine.getLegalMoves();
    if (legal.length === 0) return;

    this.aiThinking = true;
    const provider = this.aiProvider;
    const model = this.model.trim() || defaultModelFor(provider);
    const result = await new AIService().chooseMove(this.engine.state, legal, {
      provider,
      model,
      apiKey: this.apiKey,
    });
    this.aiThinking = false;
    this.lastReasoning = `${result.reasoning} (${moveToNotation(result.move)})`;

    if (result.error) {
      this.dispatchEvent(
        new CustomEvent('ai-error', {
          detail: {
            message: result.error,
            usedFallback: result.usedFallback,
            attempts: result.attempts,
          },
          bubbles: true,
          composed: true,
        }),
      );
      this.showToast(
        result.usedFallback ? `AI fallback: ${result.error}` : `AI error: ${result.error}`,
        'error',
      );
    }
    await this.commitMove(result.move);
  }

  private showToast(text: string, kind: 'error' | 'info'): void {
    this.toast = { text, kind };
    if (this.toastTimer !== undefined) clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toast = null;
    }, 5500);
  }

  private newGame(): void {
    this.aiScheduledForPly = -1;
    this.engine.reset();
    this.gameState = this.engine.state;
    this.selected = null;
    this.lastReasoning = '';
    this.toast = null;
    this.scene?.syncBoard(this.gameState);
    this.refreshHighlights();
  }

  private undoMove(): void {
    if (this.busy || this.aiThinking) return;
    const previous = this.engine.undo();
    if (!previous) return;
    this.aiScheduledForPly = -1;
    this.gameState = previous;
    this.selected = null;
    this.scene?.syncBoard(previous);
    this.refreshHighlights();
  }

  private openPanel(tab: PanelTab): void {
    this.activeTab = tab;
    // Content-heavy Docs tab opens enlarged automatically.
    this.expanded = tab === 'docs';
    this.panelOpen = true;
  }

  private setTab(tab: PanelTab): void {
    this.activeTab = tab;
    this.expanded = tab === 'docs';
  }

  private async copySnippet(key: string, text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copiedKey = key;
      window.setTimeout(() => {
        if (this.copiedKey === key) this.copiedKey = null;
      }, 1600);
    } catch {
      // Clipboard API may be blocked; the code remains selectable.
    }
  }

  private readonly onModeChange = (event: Event): void => {
    this.mode = (event.target as HTMLSelectElement).value as 'human' | 'ai';
    this.maybeRunAI();
  };

  private readonly onProviderChange = (event: Event): void => {
    this.aiProvider = (event.target as HTMLSelectElement).value as AIProvider;
    this.model = defaultModelFor(this.aiProvider);
  };

  private readonly onModelChange = (event: Event): void => {
    this.model = (event.target as HTMLInputElement).value;
  };

  private readonly onApiKeyChange = (event: Event): void => {
    this.apiKey = (event.target as HTMLInputElement).value;
  };

  private readonly onThemeChange = (event: Event): void => {
    this.theme = (event.target as HTMLSelectElement).value as BoardTheme;
  };

  private readonly onPersistChange = (event: Event): void => {
    this.persistKey = (event.target as HTMLInputElement).checked;
  };

  private renderControlsTab(): TemplateResult {
    const state = this.gameState;
    const turnLabel =
      state.status === 'draw'
        ? 'Draw'
        : state.winner
          ? `${state.winner === 'black' ? 'Obsidian' : 'Ivory'} wins`
          : state.turn === 'black'
            ? 'Obsidian to move'
            : 'Ivory to move';

    return html`
      <div class="turn-banner ${state.winner ? 'finished' : ''}">
        <strong>${turnLabel}</strong>
        <span>Move ${state.plies + 1}</span>
      </div>

      <div class="field">
        <span class="label" style="margin-bottom: 10px">${lucide('users', 14)} Game mode</span>
        <div class="mode-switch" style="margin-bottom: 10px" role="group" aria-label="Game mode">
          <button class=${this.mode === 'human' ? 'active' : ''} @click=${() => (this.mode = 'human')}>
            ${lucide('users', 15)} Human vs. Human
          </button>
          <button class=${this.mode === 'ai' ? 'active' : ''} @click=${() => (this.mode = 'ai')}>
            ${lucide('bot', 15)} Human vs. AI
          </button>
        </div>
      </div>

      <div class="button-row">
        <button class="primary" @click=${this.newGame}>${lucide('plus', 15)} New game</button>
        <button ?disabled=${this.busy || this.aiThinking || state.plies === 0} @click=${this.undoMove}>
          ${lucide('undo', 15)} Undo
        </button>
      </div>

      <label class="field">
        <span class="label" style="margin-bottom: 10px">${lucide('palette', 14)} Board theme</span>
        <select .value=${this.theme} @change=${this.onThemeChange}>
          <option value="wood">Walnut wood</option>
          <option value="marble">Charcoal marble</option>
        </select>
      </label>

      ${!this.isOnline
        ? html`
            <div class="info-card offline">
              <div class="head">${lucide('wifiOff', 15)} Offline — ready to play</div>
              <p>Local Human vs. Human needs no network. AI moves require a connection.</p>
              ${this.mode === 'ai'
                ? html`<button @click=${() => (this.mode = 'human')}>
                    ${lucide('users', 14)} Switch to Human vs. Human
                  </button>`
                : ''}
            </div>
          `
        : ''}

      ${this.mode === 'ai'
        ? html`
            <div class="info-card">
              <div class="head">
                ${lucide('bot', 15)}
                ${AI_PROVIDER_LABELS[this.aiProvider]}
                <code>${this.model || defaultModelFor(this.aiProvider)}</code>
              </div>
              ${this.lastReasoning ? html`<p class="reasoning">${this.lastReasoning}</p>` : ''}
              <button @click=${() => this.setTab('settings')}>
                ${lucide('settings', 14)} Configure AI settings
              </button>
            </div>
          `
        : ''}
    `;
  }

  private renderHistoryTab(): TemplateResult {
    const moves = this.gameState.moves;
    return html`
      <div class="history-head">
        <h3>${lucide('history', 15)} Move history</h3>
        <span>${this.gameState.plies} plies</span>
      </div>
      <ul class="moves">
        ${moves.length === 0
          ? html`<li class="empty">No moves yet. Obsidian plays first.</li>`
          : moves.map(
              (move, index) => html`
                <li>
                  <span class="num">${Math.floor(index / 2) + 1}${move.player === 'black' ? '.' : '…'}</span>
                  <span class="notation">${moveToNotation(move)}</span>
                  ${move.isCapture ? html`<span class="tag capture">capture</span>` : ''}
                  ${move.promotes ? html`<span class="tag">king</span>` : ''}
                </li>
              `,
            )}
      </ul>
      <div class="captures">
        <div><span>Obsidian captured</span><strong>${this.gameState.captured.black}</strong></div>
        <div><span>Ivory captured</span><strong>${this.gameState.captured.white}</strong></div>
      </div>
    `;
  }

  private renderSettingsTab(): TemplateResult {
    return html`
      <label class="field">
        <span class="label" style="margin-bottom: 10px">${lucide('users', 14)} Game mode</span>
        <select .value=${this.mode} @change=${this.onModeChange}>
          <option value="human">Human vs. Human (local &amp; offline)</option>
          <option value="ai">Human vs. AI (you play Obsidian / black)</option>
        </select>
      </label>

      <div class="row-2">
        <label class="field">
          <span class="label">AI provider</span>
          <select .value=${this.aiProvider} @change=${this.onProviderChange}>
            ${Object.entries(AI_PROVIDER_LABELS).map(
              ([id, label]) => html`<option value=${id}>${label}</option>`,
            )}
          </select>
        </label>
        <label class="field">
          <span class="label">Model ID</span>
          <input
            type="text"
            list="checkers-models"
            .value=${this.model || defaultModelFor(this.aiProvider)}
            @change=${this.onModelChange}
            placeholder=${defaultModelFor(this.aiProvider)}
          />
        </label>
      </div>
      <datalist id="checkers-models">
        ${AI_MODEL_PRESETS[this.aiProvider].map((id) => html`<option value=${id}></option>`)}
      </datalist>

      <label class="field">
        <span class="label">API key</span>
        <div class="key-row">
          <input
            type=${this.showKey ? 'text' : 'password'}
            .value=${this.apiKey}
            @change=${this.onApiKeyChange}
            autocomplete="off"
            placeholder="Paste your own Gemini, OpenAI or Claude API key"
          />
          <button type="button" @click=${() => (this.showKey = !this.showKey)}>
            ${this.showKey ? lucide('eyeOff', 15) : lucide('eye', 15)}
          </button>
          <button type="button" @click=${() => (this.apiKey = '')}>
            ${lucide('trash', 15)}
          </button>
        </div>
      </label>

      <label class="checkbox">
        <input type="checkbox" .checked=${this.persistKey} @change=${this.onPersistChange} />
        <span>
          Remember settings &amp; API key in localStorage
          <small>When off, the key stays in memory only and is cleared on reload.</small>
        </span>
      </label>

      <p class="security-note">
        ${lucide('shield', 15)}
        Keys are sent directly from your browser to the selected provider and are never hardcoded,
        logged, or stored on any server.
      </p>
    `;
  }

  private renderDocsTab(): TemplateResult {
    const flattened = this.gameState.board.flat();
    const lastMove = this.gameState.lastMove;
    const isLastFrom = (row: number, col: number) =>
      lastMove !== null && lastMove.from.row === row && lastMove.from.col === col;
    const isLastTo = (row: number, col: number) =>
      lastMove !== null && lastMove.to.row === row && lastMove.to.col === col;

    return html`
      <div class="docs">
        <section class="docs-section">
          <div class="section-heading">
            <span class="heading-icon">${lucide('book', 17)}</span>
            <div>
              <h3>Rules of the game</h3>
              <p>Simple, step-by-step — as if you were learning for the very first time</p>
            </div>
          </div>

          <div class="live-board-card">
            <div class="live-board-head">
              <strong>${lucide('sparkles', 14)} Your board right now</strong>
              <span>Dark squares only · Obsidian moves first</span>
            </div>
            <div class="mini-board" role="img" aria-label="Miniature view of the current board">
              ${flattened.map((piece, index) => {
                const row = Math.floor(index / 8);
                const col = index % 8;
                return html`
                  <div
                    class="mini-cell ${(row + col) % 2 === 1 ? 'dark' : ''} ${isLastFrom(row, col) ? 'last-from' : ''} ${isLastTo(row, col) ? 'last-to' : ''}"
                  >
                    ${piece
                      ? html`<span class="mini-stone ${piece.player} ${piece.type}">
                          ${piece.type === 'king' ? lucide('crown', 9) : ''}
                        </span>`
                      : ''}
                  </div>
                `;
              })}
            </div>
            <p class="legend">
              <span><i class="dot obsidian"></i> Obsidian (dark)</span>
              <span><i class="dot ivory"></i> Ivory (light)</span>
              <span>${lucide('crown', 12)} King</span>
            </p>
          </div>

          ${RULE_SECTIONS.map(
            (rule) => html`
              <article class="rule-card">
                <div class="rule-head">
                  <span class="rule-icon">${lucide(RULE_ICON_KEY[rule.icon], 17)}</span>
                  <div>
                    <h4>${rule.title}</h4>
                    <span class="rule-subtitle">${rule.subtitle}</span>
                  </div>
                </div>
                ${rule.paragraphs.map((paragraph) => html`<p>${paragraph}</p>`)}
                ${rule.bullets
                  ? html`<ul>${rule.bullets.map((bullet) => html`<li>${bullet}</li>`)}</ul>`
                  : ''}
                ${rule.tip
                  ? html`<p class="rule-tip">${lucide('sparkles', 13)} ${rule.tip}</p>`
                  : ''}
              </article>
            `,
          )}
        </section>

        <section class="docs-section integration">
          <div class="section-heading">
            <span class="heading-icon">${lucide('code', 17)}</span>
            <div>
              <h3>Using the &lt;checkers-3d&gt; Lit web component</h3>
              <p>Drop the reusable custom element into any web application</p>
            </div>
          </div>

          <p class="intro">
            <code>&lt;checkers-3d&gt;</code> is a standalone <strong>Lit + Three.js</strong> custom
            element that shares the same rules engine, renderer and AI service as this app. It fills
            its parent container, renders all UI in its Shadow DOM with custom SCSS, and
            communicates through standard attributes/properties and <code>CustomEvent</code>s. In
            <strong>Human vs. Human</strong> mode it needs no network or API key at all.
          </p>

          <h4 class="sub-heading">1. Install</h4>
          <div class="code-block">
            <button type="button" aria-label="Copy install command" @click=${() => this.copySnippet('install', LIT_SNIPPETS.install)}>
              ${this.copiedKey === 'install' ? lucide('check', 14) : lucide('copy', 14)}
            </button>
            <pre><code>${LIT_SNIPPETS.install}</code></pre>
          </div>

          <h4 class="sub-heading">2. Attributes &amp; reactive properties</h4>
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th>Attribute / property</th><th>Type</th><th>Default</th><th>What it does</th></tr>
              </thead>
              <tbody>
                ${LIT_ATTRIBUTES.map(
                  (row) => html`
                    <tr>
                      <td><code>${row.name}</code></td>
                      <td><code>${row.type}</code></td>
                      <td><code>${row.defaultValue}</code></td>
                      <td>${row.description}</td>
                    </tr>
                  `,
                )}
              </tbody>
            </table>
          </div>

          <h4 class="sub-heading">3. Custom events</h4>
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th>Event</th><th>detail</th><th>Fired when</th></tr>
              </thead>
              <tbody>
                ${LIT_EVENTS.map(
                  (event) => html`
                    <tr>
                      <td><code>${event.name}</code></td>
                      <td><code>${event.detail}</code></td>
                      <td>${event.description}</td>
                    </tr>
                  `,
                )}
              </tbody>
            </table>
          </div>

          <h4 class="sub-heading">4. Complete HTML example</h4>
          <div class="code-block">
            <button type="button" aria-label="Copy HTML example" @click=${() => this.copySnippet('html', LIT_SNIPPETS.html)}>
              ${this.copiedKey === 'html' ? lucide('check', 14) : lucide('copy', 14)}
            </button>
            <pre><code>${LIT_SNIPPETS.html}</code></pre>
          </div>

          <h4 class="sub-heading">5. Importing in a bundler (Vue, React, Angular, Vite)</h4>
          <div class="code-block">
            <button type="button" aria-label="Copy bundler example" @click=${() => this.copySnippet('library', LIT_SNIPPETS.library)}>
              ${this.copiedKey === 'library' ? lucide('check', 14) : lucide('copy', 14)}
            </button>
            <pre><code>${LIT_SNIPPETS.library}</code></pre>
          </div>

          <p class="note">
            <strong>Security:</strong> pass the API key from your own UI (or set
            <code>persist-key</code> to let the user opt into localStorage). Keys are sent directly
            from the browser to Gemini, OpenAI or Claude and are never bundled into the component.
          </p>
        </section>
      </div>
    `;
  }

  override render() {
    return html`
      <div class="wrapper">
        <div class="canvas-host" aria-label="3D checkers board"></div>

        <div class="floating-status">
          ${!this.isOnline
            ? html`<span class="chip">${lucide('wifiOff', 14)} Offline</span>`
            : ''}
          ${this.aiThinking ? html`<span class="chip">${lucide('bot', 14)} AI thinking…</span>` : ''}
        </div>

        ${this.toast ? html`<div class="toast ${this.toast.kind}" role="status">${this.toast.text}</div>` : ''}

        ${this.gameState.status !== 'playing'
          ? html`
              <div class="game-over">
                <h2>${this.gameState.status === 'draw' ? 'Draw' : `${this.gameState.winner === 'black' ? 'Obsidian' : 'Ivory'} wins`}</h2>
                <p>${this.gameState.status === 'draw' ? 'No progress after 40 moves per side.' : 'No legal moves remain for the opponent.'}</p>
                <button @click=${this.newGame}>${lucide('undo', 15)} Play again</button>
              </div>
            `
          : ''}

        <button class="fab" aria-label="Open game panel" @click=${() => this.openPanel('controls')}>
          ${lucide('menu', 22)} Menu
        </button>

        ${this.panelOpen
          ? html`
              <div class="overlay" @click=${(event: Event) => {
                if (event.target === event.currentTarget) this.panelOpen = false;
              }}>
                <section
                  class="panel tab-${this.activeTab} ${this.expanded ? 'expanded' : ''}"
                  role="dialog"
                  aria-modal="true"
                  aria-label="Game panel"
                >
                  <header class="panel-header">
                    <div class="panel-title">
                      <span class="title-icon">${lucide('gamepad', 18)}</span>
                      <div>
                        <h2>Game panel</h2>
                        <p>Controls, history, settings &amp; docs</p>
                      </div>
                    </div>
                    <div class="header-actions">
                      <button
                        type="button"
                        class="icon-btn"
                        aria-label=${this.expanded ? 'Shrink panel' : 'Enlarge panel'}
                        title=${this.expanded ? 'Shrink panel' : 'Enlarge panel'}
                        @click=${() => (this.expanded = !this.expanded)}
                      >
                        ${this.expanded ? lucide('minimize', 17) : lucide('maximize', 17)}
                      </button>
                      <button class="icon-btn close-btn" aria-label="Close panel" @click=${() => (this.panelOpen = false)}>
                        ${lucide('close', 19)}
                      </button>
                    </div>
                  </header>

                  <nav class="tabs" role="tablist" aria-label="Game panel sections">
                    <button
                      role="tab"
                      class=${this.activeTab === 'controls' ? 'active' : ''}
                      @click=${() => this.setTab('controls')}
                    >${lucide('gamepad', 15)} Controls</button>
                    <button
                      role="tab"
                      class=${this.activeTab === 'history' ? 'active' : ''}
                      @click=${() => this.setTab('history')}
                    >${lucide('history', 15)} Move history</button>
                    <button
                      role="tab"
                      class=${this.activeTab === 'settings' ? 'active' : ''}
                      @click=${() => this.setTab('settings')}
                    >${lucide('settings', 15)} Settings</button>
                    <button
                      role="tab"
                      class=${this.activeTab === 'docs' ? 'active' : ''}
                      @click=${() => this.setTab('docs')}
                    >${lucide('book', 15)} Docs</button>
                  </nav>

                  <div class="panel-body">
                    ${this.activeTab === 'controls'
                      ? this.renderControlsTab()
                      : this.activeTab === 'history'
                        ? this.renderHistoryTab()
                        : this.activeTab === 'settings'
                          ? this.renderSettingsTab()
                          : this.renderDocsTab()}
                  </div>

                  <footer class="contrast-footer">
                    <div class="footer-item">
                      ${lucide('dices', 16)}
                      <div>
                        <span class="kicker">The game</span>
                        <strong>3D Checkers (Draughts) · Standard 8×8</strong>
                      </div>
                    </div>
                    <div class="footer-item">
                      ${lucide('code', 16)}
                      <div>
                        <span class="kicker">Built with</span>
                        <strong>Three.js · Lit · TypeScript</strong>
                      </div>
                    </div>
                    <div class="footer-item">
                      ${lucide('user', 16)}
                      <div>
                        <span class="kicker">Made by</span>
                        <strong>John Waweru · waw3ru</strong>
                        <a href="mailto:waweruj00@gmail.com">${lucide('mail', 12)} waweruj00@gmail.com</a>
                      </div>
                    </div>
                  </footer>
                </section>
              </div>
            `
          : ''}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'checkers-3d': Checkers3D;
  }
}
