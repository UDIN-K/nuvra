import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeWorkspaceSnapshots } from '../services/cpanelSyncClient';
import { createConversation } from './chatStorage';
import {
  MAX_BACKUP_BYTES,
  parseWorkspaceBackup,
  serializeWorkspaceBackup,
  WORKSPACE_BACKUP_FORMAT,
} from './workspaceBackup';

test('serializeWorkspaceBackup and parseWorkspaceBackup round-trip and strip image dataUrl', () => {
  const conv = createConversation({
    id: 'c1',
    title: 'Design Notes',
    updatedAt: 500,
    messages: [
      {
        id: 'm1',
        role: 'user',
        content: 'Look at this',
        createdAt: 400,
        attachments: [
          {
            id: 'a1',
            name: 'shot.png',
            size: 1000,
            mimeType: 'image/png',
            kind: 'image',
            content: '[Image attached: shot.png]',
            dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
            meta: 'IMG · 10×10 · 1 KB',
          },
        ],
      },
    ],
  });

  const json = serializeWorkspaceBackup({
    conversations: [conv],
    customPrompts: [
      {
        id: 'p1',
        title: 'Summary',
        category: 'Writing',
        description: 'Short summary',
        prompt: 'Summarize:',
        isCustom: true,
      },
    ],
    customSkills: [
      {
        id: 's1',
        slug: 'my-skill',
        name: 'My Skill',
        source: 'Local',
        trust: 'Custom',
        category: 'Custom',
        description: 'Desc',
        instructions: 'Do X',
        sourceUrl: 'https://example.com/skill',
        isCustom: true,
      },
    ],
    installedSkillIds: ['s1'],
    updatedAt: 500,
  });

  assert.ok(json.includes(WORKSPACE_BACKUP_FORMAT));
  assert.equal(json.includes('data:image/png'), false);

  const parsed = parseWorkspaceBackup(json);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.deepEqual(parsed.counts, {
      conversations: 1,
      customPrompts: 1,
      customSkills: 1,
      installedSkillIds: 1,
    });
    assert.equal(parsed.snapshot.conversations[0].messages[0].attachments?.[0].dataUrl, undefined);
    assert.equal(parsed.snapshot.conversations[0].messages[0].attachments?.[0].meta, 'IMG · 10×10 · 1 KB');
    assert.equal(parsed.snapshot.customSkills[0].sourceUrl, 'https://example.com/skill');
  }
});

test('parseWorkspaceBackup rejects invalid inputs and sanitizes unsafe URLs/fields', () => {
  assert.equal(parseWorkspaceBackup('').ok, false);
  assert.equal(parseWorkspaceBackup('{not json').ok, false);
  assert.equal(parseWorkspaceBackup('[]').ok, false);
  assert.equal(
    parseWorkspaceBackup(JSON.stringify({ format: 'other-app', conversations: [] })).ok,
    false
  );
  assert.equal(parseWorkspaceBackup(JSON.stringify({ foo: 'bar' })).ok, false);
  assert.equal(parseWorkspaceBackup('x'.repeat(MAX_BACKUP_BYTES + 1)).ok, false);

  const raw = JSON.stringify({
    format: WORKSPACE_BACKUP_FORMAT,
    version: 1,
    conversations: [
      {
        id: 'c2',
        title: 'Imported',
        updatedAt: 900,
        temperature: 99,
        maxTokens: 999999,
        messages: [
          {
            id: 'm1',
            role: 'user',
            content: 'Hi',
            attachments: [
              {
                name: 'pic.png',
                kind: 'image',
                content: 'x',
                dataUrl: 'data:image/png;base64,AAA=',
              },
            ],
          },
          { id: 'bad', role: 'admin', content: 'skip' },
        ],
      },
      { id: '', messages: [] },
    ],
    customSkills: [
      {
        id: 's2',
        name: 'Safe Skill',
        instructions: 'Steps',
        sourceUrl: 'javascript:alert(1)',
        marketplaceUrl: 'https://github.com/example/skill',
      },
    ],
  });

  const parsed = parseWorkspaceBackup(raw);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.snapshot.conversations.length, 1);
    const c = parsed.snapshot.conversations[0];
    assert.equal(c.temperature, 2);
    assert.equal(c.maxTokens, 16384);
    assert.equal(c.messages.length, 1);
    assert.equal(c.messages[0].attachments?.[0].dataUrl, undefined);
    assert.equal(parsed.snapshot.customSkills[0].sourceUrl, undefined);
    assert.equal(
      parsed.snapshot.customSkills[0].marketplaceUrl,
      'https://github.com/example/skill'
    );

    const merged = mergeWorkspaceSnapshots(
      {
        conversations: [createConversation({ id: 'c2', title: 'Older', updatedAt: 100 })],
        customPrompts: [],
        customSkills: [],
        installedSkillIds: [],
        updatedAt: 100,
      },
      parsed.snapshot
    );
    assert.equal(merged.conversations[0].title, 'Imported');
  }
});
