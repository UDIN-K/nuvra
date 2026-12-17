import type { HermesSkill, SkillCategory } from '../types/chat';

/**
 * Converts a GitHub blob URL (or passes through raw URLs) to a CORS-friendly raw markdown URL.
 */
export function toRawGitHubUrl(inputUrl: string): string {
  const trimmed = inputUrl.trim();
  if (!/^https?:\/\/.+/i.test(trimmed)) {
    throw new Error('Enter a valid http:// or https:// URL pointing to a SKILL.md file.');
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname === 'github.com') {
      const parts = parsed.pathname.split('/').filter(Boolean);
      // Format: /{owner}/{repo}/blob/{branch}/{...path}
      if (parts.length >= 5 && parts[2] === 'blob') {
        const [owner, repo, , branch, ...rest] = parts;
        return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${rest.join('/')}`;
      }
      // If user pasted a repo skill folder URL without /blob/, default to main/SKILL.md
      if (parts.length >= 4 && parts[2] === 'tree') {
        const [owner, repo, , branch, ...rest] = parts;
        return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${rest.join('/')}/SKILL.md`;
      }
    }
    return trimmed;
  } catch {
    throw new Error('Invalid URL format.');
  }
}

export type ParseSkillResult =
  | { ok: true; skill: HermesSkill }
  | { ok: false; error: string };

const VALID_CATEGORIES: SkillCategory[] = [
  'Agentic AI',
  'Coding & Workflows',
  'DevOps & Infra',
  'Security & Review',
  'NVIDIA & AI',
  'Finance & Business',
  'Memory & Docs',
  'Research & Strategy',
  'Custom',
];

function stripQuotes(value: string): string {
  const t = value.trim();
  if (
    (t.startsWith('"') && t.endsWith('"')) ||
    (t.startsWith("'") && t.endsWith("'"))
  ) {
    return t.slice(1, -1).trim();
  }
  return t;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'custom-skill';
}

/**
 * Parses a Hermes / Claude SKILL.md document (YAML frontmatter + Markdown instructions)
 * into a structured HermesSkill object.
 */
export function parseSkillMarkdown(
  rawMarkdown: string,
  options: {
    sourceUrl?: string;
    category?: SkillCategory;
    fallbackName?: string;
  } = {}
): ParseSkillResult {
  const normalized = rawMarkdown.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return { ok: false, error: 'SKILL.md content cannot be empty.' };
  }

  let name = '';
  let description = '';
  let source = 'Custom';
  let category: SkillCategory = options.category || 'Custom';
  let body = normalized;

  const fmMatch = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (fmMatch) {
    const yamlBlock = fmMatch[1];
    body = fmMatch[2].trim();

    let currentKey = '';
    for (const line of yamlBlock.split('\n')) {
      const keyMatch = line.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/);
      if (keyMatch) {
        currentKey = keyMatch[1].toLowerCase();
        const rawVal = keyMatch[2].trim();
        if (rawVal === '>' || rawVal === '|') continue;
        const val = stripQuotes(rawVal);
        if (currentKey === 'name' && val) name = val;
        if (currentKey === 'description' && val) description = val;
        if ((currentKey === 'author' || currentKey === 'source') && val) source = val;
        if (currentKey === 'category' && VALID_CATEGORIES.includes(val as SkillCategory)) {
          category = val as SkillCategory;
        }
      } else if (currentKey === 'description' && /^\s+/.test(line)) {
        description = description ? `${description} ${line.trim()}` : line.trim();
      }
    }
  }

  if (!name) {
    const headingMatch = body.match(/^#\s+(.+)$/m);
    if (headingMatch) {
      name = headingMatch[1].trim();
    } else if (options.fallbackName) {
      name = options.fallbackName.trim();
    }
  }

  if (!name) {
    return {
      ok: false,
      error: 'Could not detect a skill name. Add a `name:` frontmatter field or a `# Heading`.',
    };
  }

  if (!body) {
    return {
      ok: false,
      error: 'Skill instructions body cannot be empty.',
    };
  }

  if (!description) {
    const firstPara = body
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('#') && !l.startsWith('```') && !l.startsWith('-'));
    description = firstPara ? firstPara.slice(0, 180) : `Custom SKILL.md workflow for ${name}.`;
  }

  const slug = slugify(name);

  return {
    ok: true,
    skill: {
      id: `custom-${slug}-${Date.now().toString(36)}`,
      slug,
      name,
      source,
      trust: 'Custom',
      category,
      description,
      instructions: body,
      sourceUrl: options.sourceUrl,
      isCustom: true,
    },
  };
}

export interface CombinedPromptOptions {
  aiModeLabel?: string;
  aiModeInstruction?: string;
  effortLabel?: string;
  effortInstruction?: string;
  /** Optional model-specific thinking toggle directive (e.g. "detailed thinking on" or "/think"). */
  reasoningDirective?: string;
  /** Optional live web search tool instructions when auto/on web search is enabled. */
  webSearchToolInstruction?: string;
  /** Optional live web search results context. */
  webSearchContext?: string;
}

/**
 * Builds the combined system prompt injecting active AI mode, effort level, and Hermes skills cleanly.
 */
export function buildCombinedSystemPrompt(
  baseSystemPrompt: string,
  styleInstruction: string,
  extendedThinking: boolean,
  activeSkills: HermesSkill[],
  options: CombinedPromptOptions = {}
): string {
  const parts: string[] = [];

  if (options.reasoningDirective?.trim()) {
    parts.push(options.reasoningDirective.trim());
  }
  if (baseSystemPrompt.trim()) {
    parts.push(baseSystemPrompt.trim());
  }
  if (options.aiModeInstruction?.trim()) {
    parts.push(
      `<ai_mode name="${options.aiModeLabel || 'Custom'}">\n${options.aiModeInstruction.trim()}\n</ai_mode>`
    );
  }
  if (options.effortInstruction?.trim()) {
    parts.push(
      `<effort_level level="${options.effortLabel || 'Medium'}">\n${options.effortInstruction.trim()}\n</effort_level>`
    );
  }
  if (styleInstruction.trim()) {
    parts.push(styleInstruction.trim());
  }
  if (extendedThinking) {
    parts.push('Think carefully step-by-step before giving your final answer.');
  }

  if (options.webSearchToolInstruction?.trim()) {
    parts.push(
      `<web_search_tool>\n${options.webSearchToolInstruction.trim()}\n</web_search_tool>`
    );
  }

  if (options.webSearchContext?.trim()) {
    parts.push(
      `<web_search_results>\n${options.webSearchContext.trim()}\n</web_search_results>`
    );
  }

  if (activeSkills.length > 0) {
    const skillsSection = activeSkills
      .map(
        (s) =>
          `### Skill: ${s.slug} (by ${s.source})\nPurpose: ${s.description}\n\n${s.instructions.trim()}`
      )
      .join('\n\n---\n\n');

    parts.push(
      `The user has activated the following Hermes Marketplace skill(s) for this conversation. Follow their workflow, constraints, and formatting rules precisely:\n\n<active_skills>\n${skillsSection}\n</active_skills>`
    );
  }

  return parts.join('\n\n');
}
