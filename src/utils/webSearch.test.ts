import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSearchQueryFromPrompt,
  decodeHtmlEntities,
  formatWebSearchContext,
  parseDuckDuckGoHtml,
  parseDuckDuckGoInstantAnswer,
  sanitizeWebUrl,
  stripHtmlTags,
} from './webSearch';
import { buildCombinedSystemPrompt } from './skillParser';

test('sanitizeWebUrl unwraps DuckDuckGo redirects and blocks unsafe schemes/hosts', () => {
  assert.equal(
    sanitizeWebUrl('//duckduckgo.com/l/?uddg=https%3A%2F%2Fdocs.appwrite.io%2Ffunctions&rut=123'),
    'https://docs.appwrite.io/functions'
  );
  assert.equal(sanitizeWebUrl('https://nvidia.com/en-us/ai/'), 'https://nvidia.com/en-us/ai/');
  assert.equal(sanitizeWebUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeWebUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(sanitizeWebUrl('http://127.0.0.1:3000/secret'), '');
  assert.equal(sanitizeWebUrl('http://169.254.169.254/latest/meta-data/'), '');
  assert.equal(sanitizeWebUrl('http://localhost/admin'), '');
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

test('parseDuckDuckGoHtml extracts organic results, skips ads, and deduplicates URLs', () => {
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
        <a rel="nofollow" class="result__a" href="https://appwrite.io/docs/products/functions">Appwrite Functions Docs</a>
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

test('buildSearchQueryFromPrompt and formatWebSearchContext integrate cleanly into system prompt', () => {
  const query = buildSearchQueryFromPrompt(
    'Apa rilis terbaru Vite 8?\n```ts\nconst x = 1;\n```'
  );
  assert.equal(query, 'Apa rilis terbaru Vite 8?');

  const context = formatWebSearchContext(
    query,
    [
      {
        title: 'Vite 8 Release Notes',
        url: 'https://vite.dev/blog/announcing-vite8',
        snippet: 'Vite 8 introduces Rolldown bundler improvements.',
        displayUrl: 'vite.dev',
        source: 'duckduckgo',
      },
    ],
    '2026-12-16'
  );
  assert.ok(context.includes('[1] Vite 8 Release Notes'));
  assert.ok(context.includes('2026-12-16'));

  const system = buildCombinedSystemPrompt('Base system', '', false, [], {
    webSearchContext: context,
  });
  assert.ok(system.includes('<web_search_results provider="duckduckgo">'));
  assert.ok(system.includes('https://vite.dev/blog/announcing-vite8'));
});
