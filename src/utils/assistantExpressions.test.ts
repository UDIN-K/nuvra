import test from 'node:test';
import assert from 'node:assert/strict';
import { selectAssistantExpression } from './assistantExpressions';

test('standard generating starts with thinking >.< and rotates on subsequent ticks', () => {
  const first = selectAssistantExpression({
    phase: 'generating',
    aiMode: 'standard',
    effortLevel: 'medium',
    tick: 0,
    seed: 'msg_1',
    userPrompt: 'Jelaskan cara kerja DNS secara ringkas',
  });
  assert.deepEqual(first, { text: 'thinking', face: '>.<' });

  const second = selectAssistantExpression({
    phase: 'generating',
    aiMode: 'standard',
    effortLevel: 'medium',
    tick: 1,
    seed: 'msg_1',
    userPrompt: 'Jelaskan cara kerja DNS secara ringkas',
  });
  assert.notEqual(second.text, first.text);
  assert.ok(second.face.length > 0);
});

test('generating reacts gently to greeting and debugging prompt cues on tick 0', () => {
  const greeting = selectAssistantExpression({
    phase: 'generating',
    tick: 0,
    userPrompt: 'halo!',
  });
  assert.equal(greeting.text, 'oh hi, typing back');

  const debug = selectAssistantExpression({
    phase: 'generating',
    tick: 0,
    userPrompt: 'Tolong fix bug login PHP yang error 500 ini',
  });
  assert.equal(debug.text, 'hunting the bug');
  assert.equal(debug.face, '>.<');
});

test('AI modes and effort levels select distinct expressive pools and escalate on long waits', () => {
  const selfImprove = selectAssistantExpression({
    phase: 'generating',
    aiMode: 'self-improve',
    effortLevel: 'max',
    tick: 0,
  });
  assert.match(selfImprove.text, /audit|thinking/i);

  const maxStandard = selectAssistantExpression({
    phase: 'generating',
    aiMode: 'standard',
    effortLevel: 'max',
    tick: 0,
  });
  assert.equal(maxStandard.text, 'thinking hard');

  const lowStandard = selectAssistantExpression({
    phase: 'generating',
    aiMode: 'standard',
    effortLevel: 'low',
    tick: 0,
  });
  assert.equal(lowStandard.text, 'quick think');

  const longWait = selectAssistantExpression({
    phase: 'generating',
    aiMode: 'standard',
    effortLevel: 'medium',
    tick: 4,
  });
  assert.match(longWait.text, /hang tight|still cooking/i);
});

test('thinking phase reacts to live reasoning tail cues for doubt, code, and insight', () => {
  const doubt = selectAssistantExpression({
    phase: 'thinking',
    tick: 0,
    reasoningText: 'First I assumed X, wait actually there is a subtle edge case with nulls.',
  });
  assert.equal(doubt.text, 'wait, checking that');
  assert.equal(doubt.face, '(o_O)');

  const insight = selectAssistantExpression({
    phase: 'thinking',
    tick: 2,
    reasoningText: 'Checking the offset math carefully... aha, got it! The slice is exact.',
  });
  assert.equal(insight.text, 'ooh, got it');
  assert.equal(insight.face, '(^_^)b');

  const code = selectAssistantExpression({
    phase: 'thinking',
    tick: 0,
    reasoningText: 'Inspecting the SQL query parameters for this PHP endpoint handler.',
  });
  assert.equal(code.text, 'tracing the code');
});

test('searching and resuming phases return clear readable text paired with matching faces', () => {
  const searching = selectAssistantExpression({ phase: 'searching', tick: 0 });
  assert.ok(searching.text.includes('web'));
  assert.ok(searching.face.length > 0);

  const resuming = selectAssistantExpression({
    phase: 'resuming',
    tick: 0,
    resumeAttempt: 1,
    resumeStatus: 'Timed out · resuming thinking (2/5)…',
  });
  assert.equal(resuming.text, 'Timed out · resuming thinking (2/5)…');
  assert.equal(resuming.face, '>.<');

  const wrapUp = selectAssistantExpression({
    phase: 'resuming',
    tick: 0,
    resumeAttempt: 4,
    resumeStatus: 'Timed out · finishing answer from thinking (5/5)…',
  });
  assert.equal(wrapUp.face, '(^_^)b');

  const rateLimit = selectAssistantExpression({
    phase: 'resuming',
    tick: 0,
    resumeAttempt: 2,
    resumeStatus: 'Rate limited · reconnecting (3/5)…',
  });
  assert.equal(rateLimit.face, '(-_-;)');
});
