import type { AIProvider } from './AIService.js';
import type { BoardTheme, PiecePalette } from './ThreeSceneManager.js';

export interface CheckersUserSettings {
  mode: 'human' | 'ai';
  provider: AIProvider;
  model: string;
  apiKey: string;
  rememberKey?: boolean;
  theme: BoardTheme;
  palette: PiecePalette;
}
