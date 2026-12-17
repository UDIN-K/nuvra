import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatQuestionAnswersReply,
  hasAnyQuestionAnswer,
  looksLikeQuestionPromptJson,
  parseQuestionPromptContent,
} from './questionPrompt';

test('parseQuestionPromptContent parses structured JSON single, multi, and text questions', () => {
  const raw = JSON.stringify({
    title: 'Sesuaikan Flashcard',
    description: 'Jawab sebentar agar materi hafalan pas dengan levelmu.',
    submitLabel: 'Buat Flashcard',
    questions: [
      {
        id: 'level',
        question: 'Level pemahaman saat ini?',
        type: 'single',
        options: ['Pemula', 'Menengah', 'Lanjutan'],
        allowCustom: true,
      },
      {
        id: 'topics',
        question: 'Topik apa saja yang diprioritaskan?',
        type: 'multi',
        options: ['Konsep inti', 'Contoh kode', 'Latihan interview'],
      },
      {
        id: 'note',
        question: 'Target jumlah kartu atau catatan khusus?',
        type: 'text',
        placeholder: 'Misal: 12 kartu bahasa Indonesia',
      },
    ],
  });

  assert.equal(looksLikeQuestionPromptJson(raw), true);
  const parsed = parseQuestionPromptContent(raw);
  assert.ok(parsed);
  assert.equal(parsed.title, 'Sesuaikan Flashcard');
  assert.equal(parsed.submitLabel, 'Buat Flashcard');
  assert.equal(parsed.questions.length, 3);
  assert.equal(parsed.questions[0].type, 'single');
  assert.equal(parsed.questions[1].type, 'multi');
  assert.equal(parsed.questions[2].type, 'text');
});

test('parseQuestionPromptContent supports Markdown fallback and formatQuestionAnswersReply formats clean user response', () => {
  const md = [
    '# Detail Proyek',
    '1. Platform utama yang ditargetkan?',
    '- Web',
    '- Mobile',
    '2. Fitur yang dibutuhkan? (pilih beberapa)',
    '- [ ] Auth login',
    '- [ ] Export PDF',
    '3. Deadline atau catatan tambahan?',
  ].join('\n');

  const form = parseQuestionPromptContent(md);
  assert.ok(form);
  assert.equal(form.title, 'Detail Proyek');
  assert.equal(form.questions.length, 3);
  assert.equal(form.questions[0].type, 'single');
  assert.equal(form.questions[1].type, 'multi');
  assert.equal(form.questions[2].type, 'text');

  assert.equal(hasAnyQuestionAnswer(form, {}), false);

  const answers = {
    [form.questions[0].id]: { selected: ['Web'], customText: '' },
    [form.questions[1].id]: { selected: ['Auth login', 'Export PDF'], customText: 'Dark mode' },
    [form.questions[2].id]: { selected: [], customText: 'Minggu depan rilis' },
  };
  assert.equal(hasAnyQuestionAnswer(form, answers), true);

  const formatted = formatQuestionAnswersReply(form, answers);
  assert.ok(formatted.includes('Berikut jawaban saya:'));
  assert.ok(formatted.includes('1. **Platform utama yang ditargetkan?**: Web'));
  assert.ok(formatted.includes('Auth login, Export PDF, Dark mode'));
  assert.ok(formatted.includes('3. **Deadline atau catatan tambahan?**: Minggu depan rilis'));
});
