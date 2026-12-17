import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractFlashcardDeckTitle,
  flashcardsToCsv,
  flashcardsToMarkdown,
  looksLikeFlashcardDeckJson,
  parseFlashcardsContent,
} from './flashcards';

test('parseFlashcardsContent parses structured JSON deck with hints and tags', () => {
  const raw = JSON.stringify({
    title: 'Biologi Sel Dasar',
    topic: 'Biologi SMA',
    cards: [
      {
        front: 'Apa fungsi mitokondria?',
        back: 'Menghasilkan energi ATP melalui respirasi seluler.',
        hint: 'Sering disebut powerhouse of the cell.',
        tag: 'Organel',
      },
      {
        question: 'Apa peran ribosom?',
        answer: 'Sintesis protein dari mRNA.',
      },
    ],
  });

  const deck = parseFlashcardsContent(raw);
  assert.equal(deck.title, 'Biologi Sel Dasar');
  assert.equal(deck.topic, 'Biologi SMA');
  assert.equal(deck.cards.length, 2);
  assert.equal(deck.cards[0].front, 'Apa fungsi mitokondria?');
  assert.equal(deck.cards[0].hint, 'Sering disebut powerhouse of the cell.');
  assert.equal(deck.cards[0].tag, 'Organel');
  assert.equal(deck.cards[1].front, 'Apa peran ribosom?');
  assert.equal(deck.cards[1].back, 'Sintesis protein dari mRNA.');
});

test('parseFlashcardsContent recovers completed cards from partial streaming JSON', () => {
  const partial = `{
    "title": "Hukum Newton",
    "cards": [
      { "front": "Bunyi Hukum Newton I?", "back": "Benda diam tetap diam kecuali ada gaya luar.", "hint": "Inersia" },
      { "front": "Rumus Hukum Newton II?", "back": "F = m * a" },
      { "front": "Hukum Newton III?", "back": "Aksi sama dengan`;

  const deck = parseFlashcardsContent(partial);
  assert.equal(deck.title, 'Hukum Newton');
  assert.equal(deck.cards.length, 2);
  assert.equal(deck.cards[0].hint, 'Inersia');
  assert.equal(deck.cards[1].back, 'F = m * a');
  assert.equal(looksLikeFlashcardDeckJson(partial), true);
});

test('parseFlashcardsContent falls back to Q/A Markdown format', () => {
  const md = [
    '# Kosakata Jepang N5',
    'Topic: Bahasa Jepang',
    '',
    'Q: 食べる (たべる)',
    'A: Makan',
    'Hint: Kata kerja kelompok 2 (-eru)',
    '---',
    'Front: 飲む (のむ)',
    'Back: Minum',
    'Tag: Kata Kerja',
  ].join('\n');

  const deck = parseFlashcardsContent(md);
  assert.equal(deck.title, 'Kosakata Jepang N5');
  assert.equal(deck.topic, 'Bahasa Jepang');
  assert.equal(deck.cards.length, 2);
  assert.equal(deck.cards[0].back, 'Makan');
  assert.equal(deck.cards[0].hint, 'Kata kerja kelompok 2 (-eru)');
  assert.equal(deck.cards[1].tag, 'Kata Kerja');
});

test('flashcardsToCsv neutralizes formula prefixes and flashcardsToMarkdown formats study tables', () => {
  const deck = {
    title: 'Formula Safety',
    topic: 'Math',
    cards: [
      { id: 'card-1', front: '2 + 2', back: '=4', hint: 'Basic addition', tag: 'Arithmetic' },
    ],
  };

  const csv = flashcardsToCsv(deck);
  assert.ok(csv.includes('Card #,Topic / Tag,Front (Question),Back (Answer),Hint'));
  assert.ok(csv.includes("'=4"));

  const md = flashcardsToMarkdown(deck);
  assert.ok(md.includes('# Formula Safety'));
  assert.ok(md.includes('| 1 | 2 + 2 | =4 | Basic addition |'));

  assert.equal(extractFlashcardDeckTitle('{"title":"Quick Deck","cards":[]}'), 'Quick Deck');
});
