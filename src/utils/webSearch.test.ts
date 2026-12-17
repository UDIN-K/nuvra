import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSearchQueryFromPrompt,
  buildWebSearchToolInstruction,
  cycleWebSearchMode,
  decideAutoWebSearch,
  decodeHtmlEntities,
  extractModelSearchRequest,
  formatWebSearchContext,
  isPotentialSearchTagPrefix,
  parseDuckDuckGoHtml,
  parseDuckDuckGoInstantAnswer,
  parseWikipediaSearchResults,
  resolveWebSearchMode,
  sanitizeWebUrl,
  stripHtmlTags,
  stripModelSearchTags,
} from './webSearch';
import { buildCombinedSystemPrompt } from './skillParser';
import { runWebSearch } from '../services/appwriteClient';
import type { AppwriteConfig } from '../types/chat';

test('sanitizeWebUrl unwraps DuckDuckGo and Bing News redirects and blocks unsafe hosts', () => {
  assert.equal(
    sanitizeWebUrl('//duckduckgo.com/l/?uddg=https%3A%2F%2Fdocs.appwrite.io%2Ffunctions&rut=123'),
    'https://docs.appwrite.io/functions'
  );
  assert.equal(
    sanitizeWebUrl(
      'http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=https%3a%2f%2fkontan.co.id%2fnews%2fharga-emas'
    ),
    'https://kontan.co.id/news/harga-emas'
  );
  assert.equal(
    sanitizeWebUrl(
      'https://duckduckgo.com/l/?uddg=javascript%3Aalert(1)'
    ),
    ''
  );
  assert.equal(sanitizeWebUrl('https://nvidia.com/en-us/ai/'), 'https://nvidia.com/en-us/ai/');
  assert.equal(sanitizeWebUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeWebUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(sanitizeWebUrl('http://127.0.0.1:3000/secret'), '');
  assert.equal(sanitizeWebUrl('http://169.254.169.254/latest/meta-data/'), '');
  assert.equal(sanitizeWebUrl('http://10.0.0.1/internal'), '');
  assert.equal(sanitizeWebUrl('http://[::1]/admin'), '');
  assert.equal(sanitizeWebUrl('http://localhost/admin'), '');
  assert.equal(sanitizeWebUrl('https://user:pass@example.com/'), '');
});

test('decodeHtmlEntities and stripHtmlTags clean HTML snippets safely', () => {
  assert.equal(
    decodeHtmlEntities('Appwrite &amp; NVIDIA &quot;NIM&quot; &#x2014; v1&#39;s'),
    'Appwrite & NVIDIA "NIM" — v1\'s'
  );
  assert.equal(
    stripHtmlTags('<b>DuckDuckGo</b> &amp; <em>Privacy</em> Search'),
    'DuckDuckGo & Privacy Search'
  );
});

test('parseDuckDuckGoHtml extracts results regardless of attribute order, skips ads, and deduplicates', () => {
  const sampleHtml = `
    <div class="result">
      <a class="result__a" href="https://duckduckgo.com/y.js?ad_domain=example.com">Sponsored Ad</a>
      <a class="result__snippet">Ad snippet</a>
    </div>
    <div class="result">
      <h2 class="result__title">
        <a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fbuild.nvidia.com%2Fexplore%2Fdiscover">NVIDIA NIM &amp; Build</a>
      </h2>
      <a class="result__snippet">Run <b>Llama 3.3</b> and DeepSeek R1 inference endpoints.</a>
    </div>
    <div class="result">
      <h2 class="result__title">
        <a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fbuild.nvidia.com%2Fexplore%2Fdiscover">Duplicate Link</a>
      </h2>
      <a class="result__snippet">Should be deduplicated.</a>
    </div>
    <div class="result">
      <h2 class="result__title">
        <a href="https://appwrite.io/docs/products/functions" rel="nofollow" class="result__a">Appwrite Functions Docs</a>
      </h2>
      <div class="result__snippet">Deploy serverless Node.js functions in seconds.</div>
    </div>
  `;

  const parsed = parseDuckDuckGoHtml(sampleHtml, 5);
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[0], {
    title: 'NVIDIA NIM & Build',
    url: 'https://build.nvidia.com/explore/discover',
    snippet: 'Run Llama 3.3 and DeepSeek R1 inference endpoints.',
    displayUrl: 'build.nvidia.com',
    source: 'duckduckgo',
  });
  assert.equal(parsed[1].url, 'https://appwrite.io/docs/products/functions');
  assert.equal(parsed[1].displayUrl, 'appwrite.io');
});

test('parseDuckDuckGoInstantAnswer extracts AbstractText and nested RelatedTopics', () => {
  const payload = {
    Heading: 'DuckDuckGo',
    AbstractText: 'DuckDuckGo is an internet search engine focused on privacy.',
    AbstractURL: 'https://en.wikipedia.org/wiki/DuckDuckGo',
    RelatedTopics: [
      {
        Text: 'DuckDuckGo Bangs - Shortcuts for searching specific sites',
        FirstURL: 'https://duckduckgo.com/bangs',
      },
      {
        Topics: [
          {
            Text: 'Privacy Browser - Mobile and desktop browser',
            FirstURL: 'https://duckduckgo.com/app',
          },
        ],
      },
    ],
  };

  const results = parseDuckDuckGoInstantAnswer(payload, 5);
  assert.equal(results.length, 3);
  assert.equal(results[0].title, 'DuckDuckGo');
  assert.equal(results[0].displayUrl, 'en.wikipedia.org');
  assert.equal(results[1].title, 'DuckDuckGo Bangs');
  assert.equal(results[2].url, 'https://duckduckgo.com/app');
});

test('parseWikipediaSearchResults parses clean snippets and canonical URLs', () => {
  const payload = {
    query: {
      search: [
        {
          title: 'React (software)',
          snippet: '<span class="searchmatch">React</span> is a JavaScript library',
        },
        {
          title: 'Emas',
          snippet: 'Harga emas ditentukan oleh pasar.',
        },
      ],
    },
  };
  const results = parseWikipediaSearchResults(payload, 'en', 5);
  assert.equal(results.length, 2);
  assert.equal(results[0].url, 'https://en.wikipedia.org/wiki/React_(software)');
  assert.equal(results[0].snippet, 'React is a JavaScript library…');
  assert.equal(results[0].source, 'wikipedia');
  assert.equal(results[1].snippet, 'Harga emas ditentukan oleh pasar.');
});

test('resolveWebSearchMode defaults to auto, preserves explicit off, and cycles cleanly', () => {
  assert.equal(resolveWebSearchMode(undefined), 'auto');
  assert.equal(resolveWebSearchMode({ webSearchEnabled: false }), 'auto');
  assert.equal(resolveWebSearchMode({ webSearchEnabled: true }), 'on');
  assert.equal(resolveWebSearchMode({ webSearchMode: 'off', webSearchEnabled: false }), 'off');
  assert.equal(resolveWebSearchMode({ webSearchMode: 'on' }), 'on');
  assert.equal(resolveWebSearchMode({ webSearchMode: 'auto' }), 'auto');

  assert.equal(cycleWebSearchMode('auto'), 'on');
  assert.equal(cycleWebSearchMode('on'), 'off');
  assert.equal(cycleWebSearchMode('off'), 'auto');
});

test('decideAutoWebSearch triggers on fresh/explicit/volatile ID & EN prompts and skips casual/offline prompts', () => {
  assert.equal(decideAutoWebSearch('harga emas hari ini'), true);
  assert.equal(decideAutoWebSearch('kurs dollar ke rupiah sekarang'), true);
  assert.equal(decideAutoWebSearch('berita terbaru indonesia'), true);
  assert.equal(decideAutoWebSearch('cuaca jakarta besok'), true);
  assert.equal(decideAutoWebSearch('siapa presiden indonesia'), true);
  assert.equal(decideAutoWebSearch('tolong cariin dokumentasi vite 8'), true);
  assert.equal(decideAutoWebSearch('cari di web tentang jadwal liga inggris'), true);
  assert.equal(decideAutoWebSearch('what is the latest Vite release in 2026?'), true);
  assert.equal(decideAutoWebSearch('spesifikasi samsung galaxy s25 ultra'), true);
  assert.equal(decideAutoWebSearch('cek fakta berita kenaikan ump 2026'), true);
  assert.equal(decideAutoWebSearch('bitcoin price today'), true);
  assert.equal(decideAutoWebSearch('quantum computing overview', { aiMode: 'research' }), true);

  assert.equal(decideAutoWebSearch('halo apa kabar'), false);
  assert.equal(decideAutoWebSearch('makasih'), false);
  assert.equal(decideAutoWebSearch('125 * 48 = ?'), false);
  assert.equal(decideAutoWebSearch('buatkan tombol react dengan tailwind'), false);
  assert.equal(decideAutoWebSearch('write a function to reverse a string'), false);
  assert.equal(decideAutoWebSearch('terjemahkan ke bahasa inggris: harga emas hari ini'), false);
  assert.equal(decideAutoWebSearch('siapa penemu bahasa Zig?'), false);
});

test('buildSearchQueryFromPrompt strips filler phrases and code blocks', () => {
  assert.equal(
    buildSearchQueryFromPrompt('Apa rilis terbaru Vite 8?\n```ts\nconst x = 1;\n```'),
    'Apa rilis terbaru Vite 8?'
  );
  assert.equal(
    buildSearchQueryFromPrompt('tolong cariin di web tentang harga emas antam hari ini'),
    'harga emas antam hari ini'
  );
  assert.equal(
    buildSearchQueryFromPrompt('please search the web for React 19 release notes'),
    'React 19 release notes'
  );
});

test('autonomous model search tag helpers extract, buffer, and strip cleanly', () => {
  assert.equal(
    extractModelSearchRequest('<web_search>penemu bahasa Zig</web_search>'),
    'penemu bahasa Zig'
  );
  assert.equal(
    extractModelSearchRequest(
      '<think>I should look this up, not emit <web_search>wrong</web_search> inside think.</think>\n<web_search>Zig creator</web_search>'
    ),
    'Zig creator'
  );
  assert.equal(
    extractModelSearchRequest('Example:\n```xml\n<web_search>ignored</web_search>\n```'),
    null
  );
  assert.equal(extractModelSearchRequest('Halo, saya siap membantu!'), null);

  assert.equal(isPotentialSearchTagPrefix('<'), true);
  assert.equal(isPotentialSearchTagPrefix('<web_'), true);
  assert.equal(isPotentialSearchTagPrefix('  <web_search>foo'), true);
  assert.equal(isPotentialSearchTagPrefix('<think>done</think>\n<web_s'), true);
  assert.equal(isPotentialSearchTagPrefix('<think>still thinking <web_search>'), false);
  assert.equal(isPotentialSearchTagPrefix('Halo dunia'), false);

  assert.equal(
    stripModelSearchTags('Hasil:\n<web_search>foo</web_search>\n```xml\n<web_search>keep</web_search>\n```'),
    'Hasil:\n\n```xml\n<web_search>keep</web_search>\n```'
  );
});

test('formatWebSearchContext and buildWebSearchToolInstruction integrate into system prompt', () => {
  const tool = buildWebSearchToolInstruction({ nowIso: '2026-12-17', remainingSearches: 2 });
  assert.ok(tool.includes('2026-12-17'));
  assert.ok(tool.includes('<web_search>'));

  const context = formatWebSearchContext(
    'Vite 8',
    [
      {
        title: 'Vite 8 Release Notes',
        url: 'https://vite.dev/blog/announcing-vite8',
        snippet: 'Vite 8 introduces Rolldown bundler improvements.',
        displayUrl: 'vite.dev',
        publishedAt: '2026-12-16',
        source: 'bing-news',
      },
    ],
    '2026-12-17'
  );
  assert.ok(context.includes('[1] Vite 8 Release Notes (Bing News · 2026-12-16)'));
  assert.ok(context.includes('untrusted external reference data'));

  const system = buildCombinedSystemPrompt('Base system', '', false, [], {
    webSearchToolInstruction: tool,
    webSearchContext: context,
  });
  assert.ok(system.includes('<web_search_tool>'));
  assert.ok(system.includes('<web_search_results>'));
  assert.ok(system.includes('https://vite.dev/blog/announcing-vite8'));

  const emptyCtx = formatWebSearchContext('zzz', [], '2026-12-17', 'No results');
  assert.ok(emptyCtx.includes('returned no results'));
});

test('runWebSearch uses backend v2 results directly and falls back to Wikipedia when legacy v1 returns empty', async () => {
  const origFetch = globalThis.fetch;
  const cfg: AppwriteConfig = {
    mode: 'function-url',
    functionUrl: 'https://api-nuvra.appwrite.network/',
    endpoint: '',
    projectId: '',
    functionId: '',
  };

  try {
    // Case 1: v2 backend succeeds
    const calls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      return new Response(
        JSON.stringify({
          ok: true,
          provider: 'bing-news',
          providersUsed: ['bing-news'],
          webSearchVersion: 2,
          query: 'harga emas hari ini',
          results: [
            {
              title: 'Harga Emas Hari Ini',
              url: 'https://kontan.co.id/emas',
              snippet: 'Naik Rp10.000 per gram.',
              source: 'bing-news',
              publishedAt: '2026-12-17',
            },
            {
              title: 'Blocked link',
              url: 'javascript:alert(1)',
              snippet: 'Should be stripped.',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const v2 = await runWebSearch(cfg, 'harga emas hari ini');
    assert.equal(calls.length, 1);
    assert.equal(v2.results.length, 1);
    assert.equal(v2.results[0].source, 'bing-news');
    assert.equal(v2.results[0].publishedAt, '2026-12-17');
    assert.equal(v2.warning, undefined);

    // Case 2: legacy v1 backend returns empty -> triggers Wikipedia fallback + redeploy warning
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('api-nuvra.appwrite.network')) {
        return new Response(
          JSON.stringify({ ok: true, provider: 'duckduckgo', query: 'React', results: [] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('api.duckduckgo.com')) {
        return new Response(JSON.stringify({}), { status: 200 });
      }
      if (url.includes('wikipedia.org')) {
        return new Response(
          JSON.stringify({
            query: {
              search: [{ title: 'React (software)', snippet: 'A UI library' }],
            },
          }),
          { status: 200 }
        );
      }
      return new Response('', { status: 404 });
    }) as typeof fetch;

    const fb = await runWebSearch(cfg, 'React');
    assert.equal(fb.provider, 'browser-fallback');
    assert.equal(fb.results.length, 1);
    assert.equal(fb.results[0].source, 'wikipedia');
    assert.ok(fb.warning?.includes('Deploy ZIP Builder'));
  } finally {
    globalThis.fetch = origFetch;
  }
});
