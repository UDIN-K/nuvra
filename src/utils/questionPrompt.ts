export type QuestionPromptType = 'single' | 'multi' | 'text';

export interface QuestionPromptItem {
  id: string;
  question: string;
  type: QuestionPromptType;
  options: string[];
  allowCustom: boolean;
  placeholder?: string;
}

export interface QuestionPromptForm {
  title: string;
  description?: string;
  submitLabel: string;
  questions: QuestionPromptItem[];
}

export interface QuestionAnswerDraft {
  selected: string[];
  customText: string;
}

export type QuestionAnswersMap = Record<string, QuestionAnswerDraft>;

function cleanStr(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function stripOuterFence(raw: string): string {
  const trimmed = (raw || '').trim();
  const match = trimmed.match(
    /^(?:`{3,}|~{3,})\s*[a-zA-Z0-9_-]*[^\n]*\n([\s\S]*?)(?:\n(?:`{3,}|~{3,})\s*)?$/
  );
  return match ? match[1].trim() : trimmed;
}

function normalizeOptions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    let label = '';
    if (typeof item === 'string' || typeof item === 'number') {
      label = String(item).trim();
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      label = cleanStr(obj.label) || cleanStr(obj.value) || cleanStr(obj.title) || cleanStr(obj.text);
    }
    if (!label || seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    out.push(label);
  }
  return out.slice(0, 10);
}

function normalizeRawQuestion(raw: unknown, idx: number): QuestionPromptItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const question =
    cleanStr(obj.question) ||
    cleanStr(obj.prompt) ||
    cleanStr(obj.label) ||
    cleanStr(obj.text) ||
    cleanStr(obj.title) ||
    cleanStr(obj.pertanyaan);

  if (!question) return null;

  const options = normalizeOptions(obj.options ?? obj.choices ?? obj.opsi ?? obj.pilihan);

  const rawType = cleanStr(obj.type).toLowerCase();
  const multiHint =
    obj.multi === true ||
    obj.multiSelect === true ||
    obj.isMultiSelect === true ||
    obj.is_multi_select === true ||
    obj.multiple === true;

  let type: QuestionPromptType;
  if (rawType === 'text' || rawType === 'input' || rawType === 'textarea' || rawType === 'free') {
    type = 'text';
  } else if (
    multiHint ||
    rawType === 'multi' ||
    rawType === 'multiselect' ||
    rawType === 'multi-select' ||
    rawType === 'checkbox'
  ) {
    type = options.length > 0 ? 'multi' : 'text';
  } else if (options.length > 0) {
    type = 'single';
  } else {
    type = 'text';
  }

  const allowCustom =
    type === 'text'
      ? false
      : typeof obj.allowCustom === 'boolean'
      ? obj.allowCustom
      : typeof obj.allow_custom === 'boolean'
      ? obj.allow_custom
      : typeof obj.allowOther === 'boolean'
      ? obj.allowOther
      : true;

  const placeholder =
    cleanStr(obj.placeholder) ||
    cleanStr(obj.hint) ||
    (type === 'text' ? 'Tulis jawabanmu di sini…' : 'Tulis jawaban lain…');

  const id = cleanStr(obj.id) || `q_${idx + 1}`;

  return {
    id,
    question,
    type,
    options,
    allowCustom,
    placeholder,
  };
}

function parseJsonQuestionForm(cleaned: string): QuestionPromptForm | null {
  if (!cleaned || (cleaned[0] !== '{' && cleaned[0] !== '[')) return null;

  try {
    const parsed = JSON.parse(cleaned) as unknown;
    if (Array.isArray(parsed)) {
      const questions = parsed
        .map((q, idx) => normalizeRawQuestion(q, idx))
        .filter((q): q is QuestionPromptItem => q !== null);
      if (questions.length === 0) return null;
      return {
        title: 'Butuh detail tambahan',
        submitLabel: 'Kirim Jawaban',
        questions,
      };
    }

    if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      const rawList = Array.isArray(obj.questions)
        ? obj.questions
        : Array.isArray(obj.items)
        ? obj.items
        : Array.isArray(obj.prompts)
        ? obj.prompts
        : Array.isArray(obj.fields)
        ? obj.fields
        : null;
      if (!rawList) return null;

      const questions = rawList
        .map((q, idx) => normalizeRawQuestion(q, idx))
        .filter((q): q is QuestionPromptItem => q !== null);
      if (questions.length === 0) return null;

      const title =
        cleanStr(obj.title) ||
        cleanStr(obj.heading) ||
        'Butuh detail tambahan';
      const description =
        cleanStr(obj.description) ||
        cleanStr(obj.subtitle) ||
        undefined;
      const submitLabel =
        cleanStr(obj.submitLabel) ||
        cleanStr(obj.submit_label) ||
        'Kirim Jawaban';

      return {
        title,
        ...(description ? { description } : {}),
        submitLabel,
        questions,
      };
    }
  } catch {
    return null;
  }

  return null;
}

function parseMarkdownFallbackForm(cleaned: string): QuestionPromptForm | null {
  const lines = cleaned.replace(/\r\n/g, '\n').split('\n');
  let title = 'Butuh detail tambahan';
  const questions: QuestionPromptItem[] = [];
  let current: { question: string; options: string[]; multi: boolean } | null = null;

  const flush = () => {
    if (!current || !current.question.trim()) return;
    questions.push({
      id: `q_${questions.length + 1}`,
      question: current.question.trim(),
      type:
        current.options.length > 0
          ? current.multi
            ? 'multi'
            : 'single'
          : 'text',
      options: current.options,
      allowCustom: current.options.length > 0,
      placeholder:
        current.options.length > 0 ? 'Tulis jawaban lain…' : 'Tulis jawabanmu di sini…',
    });
    current = null;
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const headingMatch = trimmed.match(/^#\s+(.+)$/);
    if (headingMatch && questions.length === 0 && !current) {
      title = headingMatch[1].trim();
      continue;
    }

    const qMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (qMatch) {
      flush();
      const qText = qMatch[1].trim();
      const multi = /\b(?:pilih\s+(?:beberapa|lebih\s+dari\s+satu)|multi(?:ple)?|bisa\s+lebih\s+dari\s+1)\b/i.test(
        qText
      );
      current = { question: qText, options: [], multi };
      continue;
    }

    const optMatch = trimmed.match(/^[-*+]\s+(?:\[([ xX]?)\]\s*)?(.+)$/);
    if (optMatch && current) {
      if (optMatch[1] !== undefined) {
        current.multi = true;
      }
      const opt = optMatch[2].trim();
      if (opt && !current.options.includes(opt)) {
        current.options.push(opt);
      }
    }
  }

  flush();
  if (questions.length === 0) return null;

  return {
    title,
    submitLabel: 'Kirim Jawaban',
    questions,
  };
}

export function looksLikeQuestionPromptJson(code: string): boolean {
  const trimmed = (code || '').trim();
  if (!trimmed || (trimmed[0] !== '{' && trimmed[0] !== '[')) return false;
  try {
    const parsed = parseJsonQuestionForm(trimmed);
    return Boolean(parsed && parsed.questions.length > 0);
  } catch {
    return (
      /"questions"\s*:\s*\[/i.test(trimmed) &&
      /"question"\s*:/i.test(trimmed)
    );
  }
}

export function parseQuestionPromptContent(raw: string): QuestionPromptForm | null {
  const cleaned = stripOuterFence(raw);
  if (!cleaned) return null;

  const fromJson = parseJsonQuestionForm(cleaned);
  if (fromJson) return fromJson;

  return parseMarkdownFallbackForm(cleaned);
}

export function hasAnyQuestionAnswer(
  form: QuestionPromptForm,
  answers: QuestionAnswersMap
): boolean {
  return form.questions.some((q) => {
    const draft = answers[q.id];
    if (!draft) return false;
    return draft.selected.length > 0 || draft.customText.trim().length > 0;
  });
}

export function formatQuestionAnswersReply(
  form: QuestionPromptForm,
  answers: QuestionAnswersMap
): string {
  const lines: string[] = [];
  let count = 0;

  form.questions.forEach((q) => {
    const draft = answers[q.id];
    if (!draft) return;

    const parts: string[] = [];
    if (q.type !== 'text' && draft.selected.length > 0) {
      parts.push(...draft.selected);
    }
    const custom = draft.customText.trim();
    if (custom) {
      parts.push(custom);
    }

    if (parts.length > 0) {
      count += 1;
      lines.push(`${count}. **${q.question}**: ${parts.join(', ')}`);
    }
  });

  if (lines.length === 0) return '';
  return `Berikut jawaban saya:\n${lines.join('\n')}`;
}
