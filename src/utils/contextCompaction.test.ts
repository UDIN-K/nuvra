import assert from 'node:assert/strict';
import test from 'node:test';
import type { ChatMessage } from '../types/chat';
import {
  isContextOverflowError,
  parseContextWindowTokens,
  prepareApiHistoryWithCompaction,
} from './contextCompaction';

function makeMessages(count: number, charsEach = 400): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push({
      id: `m_${i + 1}`,
      role: i % 2 === 0 ? 'user' : 'assistant',
      content: `${i % 2 === 0 ? 'Pertanyaan' : 'Jawaban'} ke-${i + 1}: ` + 'x'.repeat(charsEach),
      createdAt: 1000 + i * 100,
    });
  }
  return out;
}

test('parseContextWindowTokens parses K, M, and Live values accurately', () => {
  assert.equal(parseContextWindowTokens('32K'), 32_768);
  assert.equal(parseContextWindowTokens('128K'), 131_072);
  assert.equal(parseContextWindowTokens('1M'), 1_048_576);
  assert.equal(parseContextWindowTokens('2M'), 2_097_152);
  assert.equal(parseContextWindowTokens('Live'), 65_536);
});

test('prepareApiHistoryWithCompaction keeps normal turns append-only (no cold-cache churn)', () => {
  const messages = makeMessages(10, 500); // ~1600 tokens total
  const result = prepareApiHistoryWithCompaction({
    messages,
    systemPrompt: 'You are helpful.',
    modelContextWindow: '128K',
    maxOutputTokens: 2048,
  });

  assert.equal(result.didCompact, false);
  assert.equal(result.apiMessages.length, 10);
  assert.equal(result.effectiveSystemPrompt, 'You are helpful.');
});

test('prepareApiHistoryWithCompaction compacts once when hitting >=82% of context window and preserves checkpoint for warm subsequent turns', () => {
  // 32K context window (32,768 tokens), reserve 4096 -> ~28,672 budget, 82% trigger ~23,511 tokens.
  // 20 messages * ~4,800 chars (~1,420 tokens each) -> ~28,400 tokens -> triggers compaction!
  const messages = makeMessages(20, 4800);
  const first = prepareApiHistoryWithCompaction({
    messages,
    systemPrompt: 'Base prompt',
    modelContextWindow: '32K',
    maxOutputTokens: 4096,
  });

  assert.equal(first.didCompact, true);
  assert.ok(first.updatedCompaction);
  assert.ok(first.apiMessages.length < messages.length);
  assert.ok(first.effectiveSystemPrompt.includes('Compacted Earlier Conversation Context'));

  // Next turn appends 2 short messages: checkpoint MUST stay unchanged so prefix cache remains warm!
  const nextTurn = [
    ...messages,
    { id: 'm_21', role: 'user' as const, content: 'Lanjut pertanyaan berikutnya', createdAt: 9000 },
  ];
  const second = prepareApiHistoryWithCompaction({
    messages: nextTurn,
    systemPrompt: 'Base prompt',
    modelContextWindow: '32K',
    maxOutputTokens: 4096,
    existingCompaction: first.updatedCompaction,
  });

  assert.equal(second.didCompact, false);
  assert.equal(second.effectiveSystemPrompt, first.effectiveSystemPrompt);
  assert.equal(second.apiMessages.length, first.apiMessages.length + 1);
  assert.equal(second.apiMessages[second.apiMessages.length - 1].id, 'm_21');
});

test('forceCompact compacts even shorter high-token history on upstream context overflow error', () => {
  const messages = makeMessages(6, 2000);
  const result = prepareApiHistoryWithCompaction({
    messages,
    systemPrompt: 'Base prompt',
    modelContextWindow: '128K',
    maxOutputTokens: 2048,
    forceCompact: true,
  });

  assert.equal(result.didCompact, true);
  assert.ok(result.updatedCompaction);
  assert.ok(result.apiMessages.length < messages.length);
});

test('isContextOverflowError detects upstream token/context limit failures', () => {
  assert.equal(
    isContextOverflowError(new Error('This model maximum context length is 32768 tokens')),
    true
  );
  assert.equal(isContextOverflowError({ statusCode: 413, message: 'Payload Too Large' }), true);
  assert.equal(isContextOverflowError(new Error('Rate limit exceeded')), false);
});
