import type { AiModeId, EffortLevel } from '../types/chat';

export type AssistantExpressionPhase =
  | 'generating'
  | 'thinking'
  | 'searching'
  | 'resuming';

export interface AssistantExpression {
  /** Short readable phrase spoken to screen readers and styled with shimmer. */
  text: string;
  /** ASCII/bullet text kaomoji inspired by Hermes; rendered aria-hidden. */
  face: string;
}

export interface SelectAssistantExpressionParams {
  phase: AssistantExpressionPhase;
  aiMode?: AiModeId;
  effortLevel?: EffortLevel;
  /** Optional message identifier used to pick deterministic variety on later ticks. */
  seed?: string;
  /** 0-based elapsed rotation tick (e.g., incremented every ~2.6s while streaming). */
  tick: number;
  /** Latest user prompt (used gently on tick 0 to match intent cues like debugging or greetings). */
  userPrompt?: string;
  /** Accumulated live reasoning trace (inspected near the tail so the face reacts to real thoughts). */
  reasoningText?: string;
  /** Current 1-based auto-resume attempt count when phase is 'resuming'. */
  resumeAttempt?: number;
  /** Existing resume status string when phase is 'resuming' (used to pick a fitting face). */
  resumeStatus?: string;
}

/** Interval between calm expression rotations while waiting or thinking (ms). */
export const EXPRESSION_ROTATE_INTERVAL_MS = 2600;

const STANDARD_GENERATING: AssistantExpression[] = [
  { text: 'thinking', face: '>.<' },
  { text: 'gathering thoughts', face: '(•_•)' },
  { text: 'putting it into words', face: '^_^' },
  { text: 'connecting the dots', face: '(o_o)' },
  { text: 'brewing a reply', face: '^.^' },
];

const STANDARD_THINKING: AssistantExpression[] = [
  { text: 'thinking', face: '>.<' },
  { text: 'pondering', face: '(._.)' },
  { text: 'sorting out the logic', face: '(•_•)?' },
  { text: 'tracing the details', face: '(o_o)' },
  { text: 'working it through', face: '(;>_<)' },
];

const LOW_EFFORT_GENERATING: AssistantExpression[] = [
  { text: 'quick think', face: '>.<' },
  { text: 'typing fast', face: '(^_^)b' },
  { text: 'almost there', face: '^_^' },
];

const MAX_EFFORT_EXPRESSIONS: AssistantExpression[] = [
  { text: 'thinking hard', face: '>.<' },
  { text: 'overclocking neurons', face: '(;>_<)' },
  { text: 'deep focus mode', face: '(*_*)' },
  { text: 'cooking something solid', face: '(^_^)b' },
  { text: 'checking every angle', face: '(;•_•)' },
];

const MODE_EXPRESSIONS: Record<Exclude<AiModeId, 'standard'>, AssistantExpression[]> = {
  'self-improve': [
    { text: 'thinking & auditing', face: '>.<' },
    { text: 'critiquing my draft', face: '(-_-;)' },
    { text: 'polishing the details', face: '(*_*)' },
    { text: 'double-checking logic', face: '(•_•)?' },
    { text: 'leveling this up', face: '(^_^)b' },
  ],
  'agentic-code': [
    { text: 'tracing the code', face: '>.<' },
    { text: 'checking edge cases', face: '(;•_•)' },
    { text: 'wiring the logic', face: '(•_•)' },
    { text: 'squashing sneaky bugs', face: '(;>_<)' },
    { text: 'verifying the flow', face: '(^_^)b' },
  ],
  architect: [
    { text: 'sketching the layout', face: '(•_•)' },
    { text: 'weighing tradeoffs', face: '>.<' },
    { text: 'mapping boundaries', face: '(o_o)' },
    { text: 'checking failure modes', face: '(;•_•)' },
    { text: 'shaping the system', face: '(^_^)b' },
  ],
  research: [
    { text: 'digging deeper', face: '>.<' },
    { text: 'comparing angles', face: '(o_o)' },
    { text: 'untangling threads', face: '(;>_<)' },
    { text: 'checking the facts', face: '(•_•)?' },
    { text: 'synthesizing notes', face: '^_^' },
  ],
};

const LONG_WAIT_EXPRESSIONS: AssistantExpression[] = [
  { text: 'still cooking, hang tight', face: '(;>_<)' },
  { text: 'working my neurons hard', face: '>.<' },
  { text: 'this one takes a moment', face: '(-_-;)' },
  { text: 'almost cracked it', face: '(•_•)' },
];

const SEARCHING_EXPRESSIONS: AssistantExpression[] = [
  { text: 'peeking at the web', face: '(o_o)' },
  { text: 'skimming results', face: '(•_•)' },
  { text: 'checking fresh sources', face: '>.<' },
  { text: 'gathering references', face: '^_^' },
];

const RESUME_FACES = ['>.<', '(;•_•)', '(;>_<)', '(•_•)'];
const RESUME_WRAPUP_FACE = '(^_^)b';
const RESUME_RATE_LIMIT_FACE = '(-_-;)';

const REASONING_INSIGHT_RE =
  /\b(aha|got it|bingo|solved|makes sense|looks good|verified|cleanly|ready to write|now i can write|final answer|conclude|ketemu|beres|oke sekarang)\b/i;
const REASONING_DOUBT_RE =
  /\b(wait|actually|hmm+|hold on|oops|wrong|mistake|careful|edge case|subtle|flaw|trap|pitfall|recheck|double[- ]check|tunggu|sebentar|eh salah|hati-hati)\b/i;
const REASONING_CODE_RE =
  /\b(sql|regex|async|await|typescript|javascript|python|php|refactor|function|endpoint|schema|query|injection|null|undefined|stack|compile|test case)\b/i;

const PROMPT_DEBUG_RE =
  /\b(bug|error|fix|crash|broken|fail(?:ed|ing)?|timeout|exception|debug|gagal|rusak|eror|benerin|perbaiki|troubleshoot)\b/i;
const PROMPT_GREETING_RE =
  /^\s*(hi+|hai+|halo+|hello+|hey+|yo+|pagi|siang|sore|malam|makasih|terima kasih|thanks|thx|tq|mantap|keren|tes+|test+)[!.,?\s]*$/i;

function hashSeed(input: string | undefined): number {
  if (!input) return 0;
  let h = 0;
  for (let i = 0; i < input.length; i += 1) {
    h = (h * 31 + input.charCodeAt(i)) >>> 0;
  }
  return h;
}

function pickFromPool(
  pool: AssistantExpression[],
  tick: number,
  seed?: string
): AssistantExpression {
  if (tick <= 0) return pool[0];
  const offset = seed ? hashSeed(seed) % Math.max(1, pool.length - 1) : 0;
  const idx = (tick + offset) % pool.length;
  return idx === 0 && pool.length > 1 ? pool[1] : pool[idx];
}

function matchReasoningCue(
  reasoningText: string | undefined
): AssistantExpression | null {
  if (!reasoningText) return null;
  const trimmed = reasoningText.trim();
  if (trimmed.length < 18) return null;
  const tail = trimmed.slice(-260);
  if (REASONING_INSIGHT_RE.test(tail)) {
    return { text: 'ooh, got it', face: '(^_^)b' };
  }
  if (REASONING_DOUBT_RE.test(tail)) {
    return { text: 'wait, checking that', face: '(o_O)' };
  }
  if (REASONING_CODE_RE.test(tail)) {
    return { text: 'tracing the code', face: '>.<' };
  }
  return null;
}

/**
 * Picks a concise, expressive Hermes-style status phrase + ASCII kaomoji face
 * for the active streaming phase, adapting to mode, effort, prompt cues, and
 * live reasoning text without mutating any state or leaking tags.
 */
export function selectAssistantExpression(
  params: SelectAssistantExpressionParams
): AssistantExpression {
  const tick = Math.max(0, Math.floor(params.tick));
  const aiMode = params.aiMode ?? 'standard';
  const effort = params.effortLevel ?? 'medium';

  if (params.phase === 'resuming') {
    const status = (params.resumeStatus || '').toLowerCase();
    const attemptIdx = Math.max(0, (params.resumeAttempt ?? 1) - 1);
    if (status.includes('finishing answer')) {
      return { text: params.resumeStatus || 'finishing answer…', face: RESUME_WRAPUP_FACE };
    }
    if (status.includes('rate limit')) {
      return { text: params.resumeStatus || 'rate limited…', face: RESUME_RATE_LIMIT_FACE };
    }
    return {
      text: params.resumeStatus || 'reconnecting…',
      face: RESUME_FACES[attemptIdx % RESUME_FACES.length],
    };
  }

  if (params.phase === 'searching') {
    return pickFromPool(SEARCHING_EXPRESSIONS, tick, params.seed);
  }

  if (params.phase === 'thinking') {
    const cue = matchReasoningCue(params.reasoningText);
    if (cue && tick % 2 === 0) {
      return cue;
    }
    if (tick >= 4) {
      return LONG_WAIT_EXPRESSIONS[(tick - 4) % LONG_WAIT_EXPRESSIONS.length];
    }
    if (effort === 'max' && aiMode === 'standard') {
      return pickFromPool(MAX_EFFORT_EXPRESSIONS, tick, params.seed);
    }
    if (aiMode !== 'standard') {
      return pickFromPool(MODE_EXPRESSIONS[aiMode], tick, params.seed);
    }
    return pickFromPool(STANDARD_THINKING, tick, params.seed);
  }

  // phase === 'generating' (waiting for first streamed token)
  if (tick === 0 && params.userPrompt) {
    const prompt = params.userPrompt.trim();
    if (prompt.length > 0 && prompt.length <= 48 && PROMPT_GREETING_RE.test(prompt)) {
      return { text: 'oh hi, typing back', face: '(^o^)/' };
    }
    if (PROMPT_DEBUG_RE.test(prompt)) {
      return { text: 'hunting the bug', face: '>.<' };
    }
  }

  if (tick >= 4) {
    return LONG_WAIT_EXPRESSIONS[(tick - 4) % LONG_WAIT_EXPRESSIONS.length];
  }

  if (effort === 'low' && aiMode === 'standard') {
    return pickFromPool(LOW_EFFORT_GENERATING, tick, params.seed);
  }

  if (effort === 'max' && aiMode === 'standard') {
    return pickFromPool(MAX_EFFORT_EXPRESSIONS, tick, params.seed);
  }

  if (aiMode !== 'standard') {
    return pickFromPool(MODE_EXPRESSIONS[aiMode], tick, params.seed);
  }

  return pickFromPool(STANDARD_GENERATING, tick, params.seed);
}
