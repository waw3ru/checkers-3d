export interface RuleSettings {
  flyingKings: boolean;
  mandatoryCapture: boolean;
  multiJumpRequired: boolean;
  crowningEndsCapture: boolean;
  menCaptureBackwards: boolean;
  maximumCapture: boolean;
  drawAfterQuietMoves: number;
}

export const DEFAULT_RULES: RuleSettings = {
  flyingKings: false,
  mandatoryCapture: true,
  multiJumpRequired: true,
  crowningEndsCapture: true,
  menCaptureBackwards: false,
  maximumCapture: false,
  drawAfterQuietMoves: 80,
};

export interface RulePreset {
  id: string;
  label: string;
  description: string;
  rules: RuleSettings;
}

export const RULE_PRESETS: readonly RulePreset[] = [
  {
    id: 'classic',
    label: 'Classic American',
    description: 'One-square kings, mandatory captures, crowning ends a chain.',
    rules: DEFAULT_RULES,
  },
  {
    id: 'flying-kings',
    label: 'Flying Kings',
    description: 'Classic rules, but kings glide any distance diagonally.',
    rules: { ...DEFAULT_RULES, flyingKings: true },
  },
  {
    id: 'international',
    label: 'International-style',
    description: 'Flying kings, men capture backwards, longest capture chain required.',
    rules: {
      ...DEFAULT_RULES,
      flyingKings: true,
      menCaptureBackwards: true,
      maximumCapture: true,
      crowningEndsCapture: false,
    },
  },
  {
    id: 'casual',
    label: 'Casual',
    description: 'Captures optional, chains can stop early, no quiet-move draw.',
    rules: {
      ...DEFAULT_RULES,
      mandatoryCapture: false,
      multiJumpRequired: false,
      drawAfterQuietMoves: 0,
    },
  },
];

export interface RuleOption {
  key: keyof Omit<RuleSettings, 'drawAfterQuietMoves'>;
  title: string;
  label: string;
  description: string;
}

export const RULE_OPTIONS: readonly RuleOption[] = [
  {
    key: 'flyingKings',
    title: 'Can kings fly?',
    label: 'Kings can move more than one square',
    description: 'A king slides any number of empty diagonal squares, including when jumping.',
  },
  {
    key: 'mandatoryCapture',
    title: 'Mandatory captures',
    label: 'Must jump when a capture is available',
    description: 'When off, you may choose a quiet move even if a jump exists.',
  },
  {
    key: 'multiJumpRequired',
    title: 'Multi-jump chains',
    label: 'Must finish every chain of jumps',
    description: 'When off, you may stop after any jump in a chain.',
  },
  {
    key: 'crowningEndsCapture',
    title: 'Crowning ends a capture',
    label: 'Becoming a king ends that turn',
    description: 'When off, a newly crowned king keeps jumping if another jump exists.',
  },
  {
    key: 'menCaptureBackwards',
    title: 'Backward captures',
    label: 'Men can jump backwards',
    description: 'Uncrowned pieces still move forward, but may capture an opponent behind them.',
  },
  {
    key: 'maximumCapture',
    title: 'Longest capture rule',
    label: 'Must take the most pieces possible',
    description: 'When several capture chains exist, only the longest ones are legal.',
  },
];

export function normalizeRules(rules?: Partial<RuleSettings> | null): RuleSettings {
  return { ...DEFAULT_RULES, ...(rules ?? {}) };
}

export function matchRulePreset(rules: RuleSettings): string | null {
  for (const preset of RULE_PRESETS) {
    const entries = Object.entries(preset.rules) as Array<[keyof RuleSettings, number | boolean]>;
    if (entries.every(([key, value]) => rules[key] === value)) return preset.id;
  }
  return null;
}

export function describeRules(rules: RuleSettings): string {
  const presetId = matchRulePreset(rules);
  if (presetId) {
    return RULE_PRESETS.find((preset) => preset.id === presetId)?.label ?? 'Classic American';
  }
  const parts: string[] = [];
  parts.push(rules.flyingKings ? 'Flying kings' : 'Stepping kings');
  parts.push(rules.mandatoryCapture ? 'Mandatory captures' : 'Optional captures');
  parts.push(rules.multiJumpRequired ? 'Complete jump chains' : 'Optional jump chains');
  parts.push(rules.crowningEndsCapture ? 'Crowning ends a chain' : 'New kings keep jumping');
  if (rules.menCaptureBackwards) parts.push('Backward captures');
  if (rules.maximumCapture) parts.push('Longest capture required');
  if (rules.drawAfterQuietMoves > 0) {
    parts.push(`Draw after ${rules.drawAfterQuietMoves / 2} quiet moves`);
  } else {
    parts.push('No quiet-move draw');
  }
  return parts.join(' · ');
}
