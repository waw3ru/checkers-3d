import type { AIProvider } from './AIService.js';
import type { BoardTheme, PiecePalette } from './ThreeSceneManager.js';
import type { RuleSettings } from './Rules.js';

export interface CheckersUserSettings {
  mode: 'human' | 'ai';
  provider: AIProvider;
  model: string;
  apiKey: string;
  rememberKey?: boolean;
  theme: BoardTheme;
  palette: PiecePalette;
  rules?: RuleSettings;
}
