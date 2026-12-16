import assert from 'node:assert/strict';
import test from 'node:test';
import type { Conversation } from '../types/chat';
import {
  APPWRITE_CONFIG_STORAGE_KEY,
  CONVERSATIONS_STORAGE_KEY,
  createConversation,
  loadAppwriteConfig,
  saveAppwriteConfig,
  saveConversations,
} from './chatStorage';

function installMockStorage(maxBytes = Infinity) {
  const store = new Map<string, string>();
  const mock: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      if (value.length > maxBytes) {
        const err = new Error('Quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      }
      store.set(key, value);
    },
  };
  const previous = (globalThis as { localStorage?: Storage }).localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    value: mock,
    configurable: true,
    writable: true,
  });
  return {
    store,
    restore() {
      if (previous === undefined) {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      } else {
        Object.defineProperty(globalThis, 'localStorage', {
          value: previous,
          configurable: true,
          writable: true,
        });
      }
    },
  };
}

test('saveAppwriteConfig and loadAppwriteConfig never persist or reload proxySecret', () => {
  const env = installMockStorage();
  try {
    saveAppwriteConfig({
      mode: 'function-url',
      functionUrl: 'https://demo.appwrite.global/',
      endpoint: '',
      projectId: '',
      functionId: '',
      proxySecret: 'never-save-me',
    });
    const raw = env.store.get(APPWRITE_CONFIG_STORAGE_KEY) || '';
    assert.equal(raw.includes('never-save-me'), false);
    assert.equal(loadAppwriteConfig().proxySecret, undefined);

    // Even if a legacy entry had proxySecret, loadAppwriteConfig discards it
    env.store.set(
      APPWRITE_CONFIG_STORAGE_KEY,
      JSON.stringify({
        mode: 'function-url',
        functionUrl: 'https://demo.appwrite.global/',
        proxySecret: 'legacy-secret',
      })
    );
    assert.equal(loadAppwriteConfig().proxySecret, undefined);
  } finally {
    env.restore();
  }
});

test('saveConversations strips image dataUrl while preserving in-memory object', () => {
  const env = installMockStorage();
  try {
    const conv: Conversation = createConversation({
      id: 'c1',
      messages: [
        {
          id: 'm1',
          role: 'user',
          content: 'Check image',
          createdAt: 1,
          attachments: [
            {
              id: 'a1',
              name: 'pic.jpg',
              size: 500,
              mimeType: 'image/jpeg',
              kind: 'image',
              content: '[Image attached: pic.jpg]',
              dataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
              meta: 'IMG · 100×100 · 1 KB',
            },
          ],
        },
      ],
    });

    const res = saveConversations([conv]);
    assert.equal(res.ok, true);
    assert.equal(res.trimmed, undefined);
    // Original React object untouched
    assert.equal(
      conv.messages[0].attachments?.[0].dataUrl,
      'data:image/jpeg;base64,/9j/4AAQ'
    );
    // Stored payload stripped of dataUrl but keeps metadata
    const stored = JSON.parse(
      env.store.get(CONVERSATIONS_STORAGE_KEY) || '[]'
    ) as Conversation[];
    assert.equal(stored[0].messages[0].attachments?.[0].dataUrl, undefined);
    assert.equal(stored[0].messages[0].attachments?.[0].meta, 'IMG · 100×100 · 1 KB');
  } finally {
    env.restore();
  }
});

test('saveConversations trims older attachment text on QuotaExceededError and reports failure when still full', () => {
  const older = createConversation({
    id: 'old',
    systemPrompt: 'sys',
    updatedAt: 100,
    messages: [
      {
        id: 'm-old',
        role: 'user',
        content: 'Old doc',
        createdAt: 100,
        attachments: [
          {
            id: 'a-old',
            name: 'big.pdf',
            size: 9000,
            mimeType: 'application/pdf',
            kind: 'document',
            content: 'A'.repeat(4000),
          },
        ],
      },
    ],
  });
  const newer = createConversation({
    id: 'new',
    systemPrompt: 'sys',
    updatedAt: 200,
    messages: [
      {
        id: 'm-new',
        role: 'user',
        content: 'New doc',
        createdAt: 200,
        attachments: [
          {
            id: 'a-new',
            name: 'keep.txt',
            size: 1000,
            mimeType: 'text/plain',
            kind: 'text',
            content: 'B'.repeat(800),
          },
        ],
      },
    ],
  });

  const fullLen = JSON.stringify([older, newer]).length;
  // Tight enough to reject untrimmed (fullLen ~ 5.5 KB), spacious enough once older 4000-char doc is trimmed (~2 KB)
  const env = installMockStorage(fullLen - 500);
  try {
    const res = saveConversations([older, newer]);
    assert.equal(res.ok, true);
    assert.equal(res.trimmed, true);
    const stored = JSON.parse(
      env.store.get(CONVERSATIONS_STORAGE_KEY) || '[]'
    ) as Conversation[];
    const storedOld = stored.find((c) => c.id === 'old')!;
    const storedNew = stored.find((c) => c.id === 'new')!;
    assert.ok(storedOld.messages[0].attachments![0].content.includes('trimmed'));
    assert.equal(storedNew.messages[0].attachments![0].content, 'B'.repeat(800));
  } finally {
    env.restore();
  }

  const tinyEnv = installMockStorage(20);
  try {
    const res = saveConversations([older]);
    assert.equal(res.ok, false);
    assert.ok(res.error);
  } finally {
    tinyEnv.restore();
  }
});
