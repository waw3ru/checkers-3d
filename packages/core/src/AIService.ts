/**
 * AIService.ts
 * ---------------------------------------------------------------------------
 * Unified client for Google Gemini, OpenAI and Anthropic Claude chat APIs.
 *
 * Reliability strategy:
 *  1. The engine's EXACT list of legal moves is sent to the model together with
 *     a FEN-like board diagram. Each move is given a `moveIndex`.
 *  2. The model is instructed to answer with strict JSON:
 *       { "moveIndex": 2, "reasoning": "..." }
 *     Gemini and OpenAI are asked for JSON-mode output (responseSchema /
 *     response_format: json_object); Claude is instructed to return strict JSON.
 *  3. The response is parsed defensively, and `moveIndex` is validated against
 *     the legal move list. On a malformed response or network/API error we retry
 *     up to 2 times with an explicit correction message, then gracefully fall
 *     back to a random legal move and report a human-readable error for a toast.
 *
 * Security: API keys are passed only via fetch headers (never in URLs, source
 * code, logs, or error strings). Callers decide whether to persist keys in
 * localStorage; this service keeps no key state of its own.
 */

import type { GameState, Move } from './CheckersEngine.js';
import { boardToNotation, moveToNotation, squareToNotation } from './CheckersEngine.js';
import type { RuleSettings } from './Rules.js';
import { DEFAULT_RULES, describeRules } from './Rules.js';

export type AIProvider = 'gemini' | 'openai' | 'claude';

export interface AISettings {
  provider: AIProvider;
  model: string;
  apiKey: string;
}

export interface AIResult {
  move: Move;
  reasoning: string;
  /** Number of API attempts actually made (1..3). */
  attempts: number;
  usedFallback: boolean;
  /** Present when the AI failed or returned an invalid move. */
  error?: string;
}

/**
 * Suggested model IDs. The user can always override these with any model ID
 * supported by their own account/endpoint.
 */
export const AI_MODEL_PRESETS: Record<AIProvider, readonly string[]> = {
  gemini: ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-2.5-flash'],
  openai: ['gpt-6-luna', 'gpt-6.2-sol', 'gpt-4o-mini'],
  claude: ['claude-sonnet-4-5', 'claude-haiku-4-5', 'claude-opus-4-5'],
};

export const AI_PROVIDER_LABELS: Record<AIProvider, string> = {
  gemini: 'Google Gemini',
  openai: 'OpenAI',
  claude: 'Claude (Anthropic)',
};

export function defaultModelFor(provider: AIProvider): string {
  return AI_MODEL_PRESETS[provider][0];
}

export function randomLegalMove(moves: Move[]): Move {
  if (moves.length === 0) throw new Error('Cannot pick a move from an empty legal move list.');
  return moves[Math.floor(Math.random() * moves.length)];
}

const MAX_RETRIES = 2;
const REQUEST_TIMEOUT_MS = 25_000;

const SYSTEM_PROMPT = `You are an expert 8x8 American checkers (English draughts) player.
Rules: dark (b/B) moves first; men move diagonally forward one square; kings (W/w uppercase) move one square diagonally in any direction; captures are mandatory and multi-jump chains must be completed; crowning ends a capture sequence.

You will receive a board diagram (8 rows of 8 characters: b=black man, B=black king, w=white man, W=white king, .=empty; rows top-to-bottom, columns a-to-h) and a numbered list of the ONLY legal moves.

Choose the strongest move by its index. Respond with STRICT JSON only, no markdown fences and no extra text:
{"moveIndex": <integer index from the numbered legal moves>, "reasoning": "<one short sentence>"}`;

/**
 * Formats the board diagram and numbered legal moves into an unambiguous prompt.
 * Because every enumerated move is guaranteed legal by CheckersEngine, the
 * model only needs to return an index — it never has to invent coordinates.
 */
export function buildAIPrompt(
  state: GameState,
  legalMoves: Move[],
  rules: RuleSettings = DEFAULT_RULES,
): string {
  const lines = legalMoves.map(
    (move, index) =>
      `${index}: ${moveToNotation(move)} | from=${squareToNotation(move.from)} to=${squareToNotation(move.to)}` +
      ` | captures=${move.capturedIds.length} | promotion=${move.promotes}`,
  );

  return [
    `Board (top row = rank 8, left column = file a):`,
    boardToNotation(state),
    `Side to move: ${state.turn}`,
    `Active rules: ${describeRules(rules)}; flying kings=${rules.flyingKings}; mandatory capture=${rules.mandatoryCapture}; backward captures for men=${rules.menCaptureBackwards}.`,
    `Legal moves (count=${legalMoves.length}):`,
    ...lines,
    `Select the best moveIndex (0..${legalMoves.length - 1}) as strict JSON.`,
  ].join('\n');
}

/** Strip markdown fences and extract the first JSON object from model output. */
function extractJSONObject(raw: string): Record<string, unknown> {
  const withoutFences = raw.replace(/```(?:json)?/gi, '').trim();
  const start = withoutFences.indexOf('{');
  const end = withoutFences.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new Error('The response did not contain a JSON object.');
  }
  const parsed: unknown = JSON.parse(withoutFences.slice(start, end + 1));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('The JSON response was not an object.');
  }
  return parsed as Record<string, unknown>;
}

function validateResponse(raw: string, legalMoves: Move[]): { move: Move; reasoning: string } {
  const parsed = extractJSONObject(raw);
  const index = parsed.moveIndex;
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= legalMoves.length) {
    throw new Error(`moveIndex must be an integer between 0 and ${legalMoves.length - 1}.`);
  }
  const reasoning = typeof parsed.reasoning === 'string' ? parsed.reasoning.trim() : '';
  return { move: legalMoves[index], reasoning: reasoning || 'Selected a legal move.' };
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('The AI request timed out.', { cause: error });
    }
    throw new Error('Could not reach the AI provider.', { cause: error });
  } finally {
    clearTimeout(timer);
  }
}

interface ChatTranscript {
  user: string;
  assistant?: string;
}

async function callGemini(settings: AISettings, transcript: ChatTranscript): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(settings.model)}:generateContent`;
  const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [
    { role: 'user', parts: [{ text: transcript.user }] },
  ];
  if (transcript.assistant) {
    contents.push({ role: 'model', parts: [{ text: transcript.assistant }] });
    contents.push({
      role: 'user',
      parts: [
        {
          text: 'That response was invalid. Reply again with strict JSON: {"moveIndex": <integer>, "reasoning": "<short sentence>"}.',
        },
      ],
    });
  }

  const response = await fetchWithTimeout(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': settings.apiKey,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents,
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            moveIndex: { type: 'INTEGER' },
            reasoning: { type: 'STRING' },
          },
          required: ['moveIndex', 'reasoning'],
        },
      },
    }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    error?: { message?: string };
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  if (!response.ok) {
    throw new Error(data.error?.message || `Gemini request failed (HTTP ${response.status}).`);
  }
  const text = data.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? '')
    .join('')
    .trim();
  if (!text) throw new Error('Gemini returned an empty response.');
  return text;
}

async function callOpenAI(settings: AISettings, transcript: ChatTranscript): Promise<string> {
  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: transcript.user },
  ];
  if (transcript.assistant) {
    messages.push({ role: 'assistant', content: transcript.assistant });
    messages.push({
      role: 'user',
      content:
        'That response was invalid. Reply again with strict JSON: {"moveIndex": <integer>, "reasoning": "<short sentence>"}.',
    });
  }

  const response = await fetchWithTimeout('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.apiKey}`,
    },
    body: JSON.stringify({
      model: settings.model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages,
    }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    error?: { message?: string };
    choices?: Array<{ message?: { content?: string } }>;
  };
  if (!response.ok) {
    throw new Error(data.error?.message || `OpenAI request failed (HTTP ${response.status}).`);
  }
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error('OpenAI returned an empty response.');
  return text;
}

async function callClaude(settings: AISettings, transcript: ChatTranscript): Promise<string> {
  const messages: Array<{ role: 'user' | 'assistant'; content: string }> = [
    { role: 'user', content: transcript.user },
  ];
  if (transcript.assistant) {
    messages.push({ role: 'assistant', content: transcript.assistant });
    messages.push({
      role: 'user',
      content:
        'That response was invalid. Reply again with strict JSON: {"moveIndex": <integer>, "reasoning": "<short sentence>"}.',
    });
  }

  const response = await fetchWithTimeout('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': settings.apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: settings.model,
      max_tokens: 512,
      temperature: 0.2,
      system: SYSTEM_PROMPT,
      messages,
    }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    error?: { message?: string };
    content?: Array<{ type?: string; text?: string }>;
  };
  if (!response.ok) {
    throw new Error(data.error?.message || `Claude request failed (HTTP ${response.status}).`);
  }
  const text = data.content
    ?.filter((block) => block.type === 'text')
    .map((block) => block.text ?? '')
    .join('')
    .trim();
  if (!text) throw new Error('Claude returned an empty response.');
  return text;
}

export class AIService {
  /**
   * Ask the configured provider for a move, with up to 2 retries and a random
   * legal move fallback. Never throws: callers always receive a playable Move.
   */
  async chooseMove(
    state: GameState,
    legalMoves: Move[],
    settings: AISettings,
    rules: RuleSettings = DEFAULT_RULES,
  ): Promise<AIResult> {
    if (legalMoves.length === 0) {
      throw new Error('No legal moves available.');
    }

    const fallback = (error: string, attempts: number): AIResult => ({
      move: randomLegalMove(legalMoves),
      reasoning: 'Fallback: random legal move (AI unavailable or returned an invalid response).',
      attempts,
      usedFallback: true,
      error,
    });

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return fallback('You are offline. AI moves need a network connection.', 0);
    }
    if (!settings.apiKey.trim()) {
      return fallback('No API key configured. Add one in Settings to play against the AI.', 0);
    }
    if (!settings.model.trim()) {
      return fallback('No model selected. Choose a model in Settings.', 0);
    }

    const prompt = buildAIPrompt(state, legalMoves, rules);
    let lastError = 'Unknown AI error.';
    let attempts = 0;
    let previousResponse: string | undefined;
    let lastRaw = '';

    for (let retry = 0; retry <= MAX_RETRIES; retry++) {
      attempts++;
      try {
        const transcript: ChatTranscript = { user: prompt, assistant: previousResponse };
        const raw =
          settings.provider === 'gemini'
            ? await callGemini(settings, transcript)
            : settings.provider === 'openai'
              ? await callOpenAI(settings, transcript)
              : await callClaude(settings, transcript);
        lastRaw = raw;
        const validated = validateResponse(raw, legalMoves);
        return { ...validated, attempts, usedFallback: false };
      } catch (error) {
        lastError = error instanceof Error ? error.message : 'Unknown AI error.';
        // Include the previous model output in the retry transcript so the
        // provider can see exactly what needs correcting.
        previousResponse = lastRaw || lastError;
      }
    }

    return fallback(lastError, attempts);
  }
}
