import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_AUTO_RESUME_ATTEMPTS,
  appendWithOverlapDedupe,
  buildAutoResumePlan,
  classifyStreamInterruption,
  detectIncompleteCompletion,
  mergeResumedOutput,
  sleepAbortable,
  splitStreamOutput,
  trimWithHeadTail,
} from './streamRecovery';
import type { ChatMessage } from '../types/chat';

const BASE_HISTORY: ChatMessage[] = [
  { id: 'u1', role: 'user', content: 'Audit this PHP login function.', createdAt: 1 },
];

test('splitStreamOutput separates native reasoning, closed <think>, and unclosed <think>', () => {
  const open = splitStreamOutput('<think>Checking SQL injection...', '');
  assert.equal(open.reasoning, 'Checking SQL injection...');
  assert.equal(open.answer, '');
  assert.equal(open.hasUnclosedThink, true);

  const closed = splitStreamOutput('<think>Done checking.</think>Use PDO.', '');
  assert.equal(closed.reasoning, 'Done checking.');
  assert.equal(closed.answer, 'Use PDO.');
  assert.equal(closed.hasUnclosedThink, false);

  const native = splitStreamOutput('Final reply', 'Native thought');
  assert.equal(native.reasoning, 'Native thought');
  assert.equal(native.answer, 'Final reply');
  assert.equal(native.hasUnclosedThink, false);
});

test('appendWithOverlapDedupe and mergeResumedOutput stitch chunks without duplicating overlap', () => {
  assert.equal(
    appendWithOverlapDedupe(
      'Gunakan prepared statements untuk',
      'prepared statements untuk mencegah SQL injection.'
    ),
    'Gunakan prepared statements untuk mencegah SQL injection.'
  );

  assert.equal(
    appendWithOverlapDedupe('Hello world.', ' Next sentence.'),
    'Hello world. Next sentence.'
  );

  // Trimmed leading whitespace before repeated overlap
  assert.equal(
    appendWithOverlapDedupe('const total = price * qty;', '  price * qty;\nreturn total;'),
    'const total = price * qty;\nreturn total;'
  );

  const merged = mergeResumedOutput(
    'Step 1: check MD5 hash.',
    'Use prepared statements to',
    'Step 2: switch to password_verify.',
    'prepared statements to prevent injection.'
  );
  assert.equal(
    merged.reasoning,
    'Step 1: check MD5 hash.\n\nStep 2: switch to password_verify.'
  );
  assert.equal(merged.answer, 'Use prepared statements to prevent injection.');
});

test('trimWithHeadTail preserves opening and tail when reasoning exceeds limit', () => {
  const short = 'Short note';
  assert.equal(trimWithHeadTail(short, 500), short);

  const long = `START_GOAL ${'x'.repeat(2000)} END_TAIL`;
  const trimmed = trimWithHeadTail(long, 600);
  assert.ok(trimmed.length <= 600);
  assert.ok(trimmed.startsWith('START_GOAL'));
  assert.ok(trimmed.endsWith('END_TAIL'));
});

test('classifyStreamInterruption retries transient drops and rejects fatal or stalled errors', () => {
  // Timeout mid-stream
  assert.deepEqual(
    classifyStreamInterruption(
      { name: 'StreamCompletionError', message: 'Upstream timed out', isTimeout: true },
      { hasPartial: true, attempt: 0, stalledCount: 0, chunkAddedChars: 120 }
    ),
    { shouldRetry: true, reason: 'timeout' }
  );

  // Silent truncation
  assert.deepEqual(
    classifyStreamInterruption(
      { name: 'StreamCompletionError', message: 'Stream ended before completion', isTruncated: true },
      { hasPartial: true, attempt: 1, stalledCount: 0, chunkAddedChars: 80 }
    ),
    { shouldRetry: true, reason: 'truncated' }
  );

  // HTTP 504 gateway timeout before first byte (first stall ok)
  assert.deepEqual(
    classifyStreamInterruption(
      { name: 'StreamCompletionError', message: 'HTTP 504', statusCode: 504 },
      { hasPartial: false, attempt: 0, stalledCount: 0, chunkAddedChars: 0 }
    ),
    { shouldRetry: true, reason: 'timeout' }
  );

  // Two consecutive zero-progress stalls -> stop retrying
  assert.equal(
    classifyStreamInterruption(
      { name: 'StreamCompletionError', message: 'HTTP 504', statusCode: 504 },
      { hasPartial: false, attempt: 1, stalledCount: 1, chunkAddedChars: 0 }
    ).shouldRetry,
    false
  );

  // User AbortError -> never retry
  const abort = new Error('aborted');
  abort.name = 'AbortError';
  assert.equal(
    classifyStreamInterruption(abort, {
      hasPartial: true,
      attempt: 0,
      stalledCount: 0,
      chunkAddedChars: 50,
    }).shouldRetry,
    false
  );

  // Auth/client errors -> never retry
  assert.equal(
    classifyStreamInterruption(
      { message: 'Unauthorized: invalid API key', statusCode: 401 },
      { hasPartial: false, attempt: 0, stalledCount: 0, chunkAddedChars: 0 }
    ).shouldRetry,
    false
  );

  // CORS misconfiguration on first byte -> never retry
  assert.equal(
    classifyStreamInterruption(
      { message: 'CORS / Network blocked — add ALLOWED_ORIGIN' },
      { hasPartial: false, attempt: 0, stalledCount: 0, chunkAddedChars: 0 }
    ).shouldRetry,
    false
  );

  // CORS-like wording after chunks already arrived -> socket drop, retry
  assert.equal(
    classifyStreamInterruption(
      { message: 'CORS / Network blocked (NetworkError)' },
      { hasPartial: true, attempt: 0, stalledCount: 0, chunkAddedChars: 100 }
    ).shouldRetry,
    true
  );

  // Attempt budget exhausted -> stop
  assert.equal(
    classifyStreamInterruption(
      { message: 'timed out', isTimeout: true },
      {
        hasPartial: true,
        attempt: MAX_AUTO_RESUME_ATTEMPTS,
        stalledCount: 0,
        chunkAddedChars: 50,
      }
    ).shouldRetry,
    false
  );
});

test('detectIncompleteCompletion catches length, unclosed think, and reasoning-only outputs', () => {
  assert.equal(
    detectIncompleteCompletion({
      mergedReasoning: '',
      mergedAnswer: 'Cut off mid',
      hasUnclosedThink: false,
      finishReason: 'length',
      hasSearchRequest: false,
      attempt: 0,
      chunkAddedChars: 11,
    }),
    'length'
  );

  assert.equal(
    detectIncompleteCompletion({
      mergedReasoning: 'Still analyzing...',
      mergedAnswer: '',
      hasUnclosedThink: true,
      finishReason: 'stop',
      hasSearchRequest: false,
      attempt: 0,
      chunkAddedChars: 18,
    }),
    'incomplete-thinking'
  );

  assert.equal(
    detectIncompleteCompletion({
      mergedReasoning: 'Thought finished, no answer token yet.',
      mergedAnswer: '',
      hasUnclosedThink: false,
      finishReason: 'stop',
      hasSearchRequest: false,
      attempt: 0,
      chunkAddedChars: 38,
    }),
    'incomplete-thinking'
  );

  // Normal finished reply
  assert.equal(
    detectIncompleteCompletion({
      mergedReasoning: 'Checked',
      mergedAnswer: 'All good.',
      hasUnclosedThink: false,
      finishReason: 'stop',
      hasSearchRequest: false,
      attempt: 0,
      chunkAddedChars: 16,
    }),
    null
  );

  // Search request emitted -> let outer search loop handle it
  assert.equal(
    detectIncompleteCompletion({
      mergedReasoning: 'Need live search',
      mergedAnswer: '',
      hasUnclosedThink: false,
      finishReason: 'stop',
      hasSearchRequest: true,
      attempt: 0,
      chunkAddedChars: 16,
    }),
    null
  );
});

test('buildAutoResumePlan transitions cleanly from thinking to wrap-up and answering', () => {
  const emptyPlan = buildAutoResumePlan({
    baseMessages: BASE_HISTORY,
    baseSystemPrompt: 'Be helpful.',
    baseEffort: 'max',
    baseExtendedThinking: true,
    reasoningMode: 'toggle',
    accumulatedReasoning: '',
    accumulatedAnswer: '',
    attempt: 1,
    reason: 'timeout',
  });
  assert.equal(emptyPlan.phase, 'empty');
  assert.equal(emptyPlan.messages.length, 1);
  assert.equal(emptyPlan.effortLevel, 'high');
  assert.equal(emptyPlan.extendedThinking, true);

  const thinkPlan = buildAutoResumePlan({
    baseMessages: BASE_HISTORY,
    baseSystemPrompt: 'Be helpful.',
    baseEffort: 'max',
    baseExtendedThinking: true,
    reasoningMode: 'toggle',
    accumulatedReasoning: 'Step 1: found SQLi.',
    accumulatedAnswer: '',
    attempt: 1,
    reason: 'timeout',
  });
  assert.equal(thinkPlan.phase, 'thinking');
  assert.equal(thinkPlan.extendedThinking, true);
  assert.match(thinkPlan.statusLabel, /resuming thinking \(2\/7\)/i);

  const wrapPlan = buildAutoResumePlan({
    baseMessages: BASE_HISTORY,
    baseSystemPrompt: 'Be helpful.',
    baseEffort: 'max',
    baseExtendedThinking: true,
    reasoningMode: 'toggle',
    accumulatedReasoning: 'Step 1..N thorough notes.',
    accumulatedAnswer: '',
    attempt: MAX_AUTO_RESUME_ATTEMPTS,
    reason: 'timeout',
  });
  assert.equal(wrapPlan.phase, 'wrap-up');
  assert.equal(wrapPlan.extendedThinking, false);
  assert.equal(wrapPlan.effortLevel, 'low');

  const answerPlan = buildAutoResumePlan({
    baseMessages: BASE_HISTORY,
    baseSystemPrompt: 'Be helpful.',
    baseEffort: 'high',
    baseExtendedThinking: true,
    reasoningMode: 'toggle',
    accumulatedReasoning: 'Done checking.',
    accumulatedAnswer: 'Here is the secure version:\n```php',
    attempt: 2,
    reason: 'truncated',
  });
  assert.equal(answerPlan.phase, 'answering');
  assert.equal(answerPlan.effortLevel, 'high');
  assert.equal(answerPlan.extendedThinking, false);
  assert.match(answerPlan.statusLabel, /continuing answer \(3\/7\)/i);

  const maxLengthPlan = buildAutoResumePlan({
    baseMessages: BASE_HISTORY,
    baseSystemPrompt: 'Be helpful.',
    baseEffort: 'max',
    baseExtendedThinking: true,
    reasoningMode: 'toggle',
    accumulatedReasoning: '',
    accumulatedAnswer: 'Part 1 of a very long architecture guide...',
    attempt: 3,
    reason: 'length',
  });
  assert.equal(maxLengthPlan.phase, 'answering');
  assert.equal(maxLengthPlan.effortLevel, 'max');
  assert.equal(maxLengthPlan.extendedThinking, false);
  assert.match(maxLengthPlan.statusLabel, /chunk limit reached.*\(4\/7\)/i);
});

test('sleepAbortable rejects promptly when signal aborts', async () => {
  const controller = new AbortController();
  const promise = sleepAbortable(5000, controller.signal);
  controller.abort();
  await assert.rejects(promise, (err: unknown) => (err as Error)?.name === 'AbortError');
});
