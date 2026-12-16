import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCombinedSystemPrompt,
  parseSkillMarkdown,
  toRawGitHubUrl,
} from './skillParser';
import { HERMES_MARKETPLACE_SKILLS } from '../data/hermesSkills';
import type { HermesSkill } from '../types/chat';

test('toRawGitHubUrl converts GitHub blob URLs to raw.githubusercontent.com', () => {
  const blobUrl = 'https://github.com/NVIDIA/skills/blob/main/skills/ethos-explore/SKILL.md';
  assert.equal(
    toRawGitHubUrl(blobUrl),
    'https://raw.githubusercontent.com/NVIDIA/skills/main/skills/ethos-explore/SKILL.md'
  );

  const rawUrl = 'https://raw.githubusercontent.com/foo/bar/main/SKILL.md';
  assert.equal(toRawGitHubUrl(rawUrl), rawUrl);

  assert.throws(() => toRawGitHubUrl('javascript:alert(1)'));
});

test('parseSkillMarkdown parses YAML frontmatter and multiline description', () => {
  const md = `---
name: api-contract-auditor
description: >
  Audit REST and GraphQL schemas for breaking changes before shipping.
author: Nous Community
category: Coding & Workflows
---

# API Contract Auditor

1. Inspect request/response shapes.
2. Flag breaking field removals or type changes.`;

  const res = parseSkillMarkdown(md);
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.skill.name, 'api-contract-auditor');
    assert.equal(res.skill.source, 'Nous Community');
    assert.equal(res.skill.category, 'Coding & Workflows');
    assert.equal(
      res.skill.description,
      'Audit REST and GraphQL schemas for breaking changes before shipping.'
    );
    assert.match(res.skill.instructions, /Flag breaking field removals/);
    assert.equal(res.skill.isCustom, true);
  }
});

test('parseSkillMarkdown supports DevOps & Infra and Finance & Business categories', () => {
  const md = `---
name: k8s-rollout-audit
category: DevOps & Infra
author: Hermes Ops
---

# Rollout Audit

Check readiness probes before rollout.`;
  const res = parseSkillMarkdown(md);
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.skill.category, 'DevOps & Infra');
  }
});

test('parseSkillMarkdown rejects empty input and supports heading fallback', () => {
  const emptyRes = parseSkillMarkdown('   ');
  assert.equal(emptyRes.ok, false);

  const headingOnly = parseSkillMarkdown('# Prompt Reviewer\n\nScore clarity and specificity.');
  assert.equal(headingOnly.ok, true);
  if (headingOnly.ok) {
    assert.equal(headingOnly.skill.name, 'Prompt Reviewer');
    assert.equal(headingOnly.skill.description, 'Score clarity and specificity.');
  }
});

test('buildCombinedSystemPrompt appends active Hermes skills cleanly', () => {
  const sampleSkill: HermesSkill = {
    id: 'hermes-security',
    slug: 'hermes-security',
    name: 'hermes-security',
    source: 'NousResearch',
    trust: 'Official',
    category: 'Security & Review',
    description: 'Threat-model security review.',
    instructions: 'Build a threat model and trace attacker reachability.',
  };

  const combined = buildCombinedSystemPrompt(
    'Base system prompt.',
    'Be concise.',
    true,
    [sampleSkill]
  );

  assert.match(combined, /Base system prompt\./);
  assert.match(combined, /Be concise\./);
  assert.match(combined, /Think carefully step-by-step/);
  assert.match(combined, /<active_skills>/);
  assert.match(combined, /### Skill: hermes-security \(by NousResearch\)/);
  assert.match(combined, /Build a threat model/);
});

test('buildCombinedSystemPrompt injects AI mode and effort level instructions', () => {
  const combined = buildCombinedSystemPrompt(
    'Base prompt.',
    '',
    false,
    [],
    {
      aiModeLabel: 'Agentic Code',
      aiModeInstruction: 'Plan, implement cleanly, and emit verification checks.',
      effortLabel: 'High',
      effortInstruction: 'Verify edge cases step-by-step.',
    }
  );

  assert.match(combined, /<ai_mode name="Agentic Code">/);
  assert.match(combined, /Plan, implement cleanly, and emit verification checks\./);
  assert.match(combined, /<effort_level level="High">/);
  assert.match(combined, /Verify edge cases step-by-step\./);
});

test('HERMES_MARKETPLACE_SKILLS has comprehensive unique entries across all categories', () => {
  assert.ok(HERMES_MARKETPLACE_SKILLS.length >= 60);
  const ids = new Set<string>();
  const categories = new Set<string>();
  for (const s of HERMES_MARKETPLACE_SKILLS) {
    assert.ok(!ids.has(s.id), `Duplicate skill id: ${s.id}`);
    ids.add(s.id);
    categories.add(s.category);
    assert.ok(s.instructions.trim().length > 40, `Instructions too short for ${s.id}`);
    assert.ok(s.description.trim().length > 20, `Description too short for ${s.id}`);
  }
  for (const expected of [
    'Agentic AI',
    'Coding & Workflows',
    'DevOps & Infra',
    'Security & Review',
    'NVIDIA & AI',
    'Finance & Business',
    'Memory & Docs',
    'Research & Strategy',
  ]) {
    assert.ok(categories.has(expected), `Missing category: ${expected}`);
  }
});
