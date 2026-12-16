import type { HermesSkill } from '../../types/chat';

export const AGENT_AND_CODING_SKILLS: HermesSkill[] = [
  // Agentic AI
  {
    id: 'ethos-explore',
    slug: 'ethos-explore',
    name: 'ethos-explore',
    source: 'NVIDIA',
    trust: 'Official',
    category: 'Agentic AI',
    stars: 943,
    description:
      'Captures what an AI agent is supposed to do — its purpose, boundaries, and success criteria — as a durable ethos.md snapshot through an explore-first intent interview.',
    instructions: `# Explore an agent's intended behavior

Capture what the agent should do. Product mission and user goals matter more than implementation inventory.

## Workflow
1. **Explore first**: Scan provided code, architecture notes, or docs to infer concrete implementation facts (tools, harness, scope).
2. **Ask for intent**: Conduct an intent interview asking one clear question at a time for things code cannot own — Role, Purpose & Outcomes (Mission + measurable Outcome), Principles (how to break ties), Trade-offs, and Constraints.
3. **Draft the durable contract**: Once at least 3 intent questions are clarified (or the user confirms), produce an \`ethos.md\` specification with YAML frontmatter (\`schema_version: 1\`, \`name\`, \`author\`) and canonical sections: Role, Purpose & Outcomes, Scope, Tools, Behavior, Principles, Success Criteria, Trade-offs, Constraints, and Vision.
4. Use \`_(none)_\` for canonical sections with no confirmed facts instead of guessing.`,
  },
  {
    id: 'ethos-orchestrate',
    slug: 'ethos-orchestrate',
    name: 'ethos-orchestrate',
    source: 'NVIDIA',
    trust: 'Official',
    category: 'Agentic AI',
    stars: 943,
    description:
      'Entry point for an AI agent ethos.md specification: routes requests between discovery (ethos-explore), strict contract authoring (ethos-write), and behavioral diff audits.',
    instructions: `# Ethos Orchestrator

Coordinate the lifecycle of an agent's \`ETHOS.md\` specification:
1. **Triage the Request**: Determine whether the user is exploring an undefined agent (route to discovery interview), writing a new spec from existing notes, or auditing an existing \`ETHOS.md\` against code changes.
2. **Enforce Contract Boundaries**: Ensure mission, non-goals, escalation boundaries, and tie-breaking principles stay explicit and testable.
3. **Output Verdict**: Clearly state which mode ran, list unresolved assumptions, and output the validated spec or diff summary.`,
  },
  {
    id: 'ethos-write',
    slug: 'ethos-write',
    name: 'ethos-write',
    source: 'NVIDIA',
    trust: 'Official',
    category: 'Agentic AI',
    stars: 943,
    description:
      'Writes a validated AI agent ethos.md specification with schema-v1 frontmatter and 14 canonical behavioral sections.',
    instructions: `# ethos.md Writer

Generate a strict schema-v1 \`ethos.md\` artifact:
- Require a concrete single-sentence **Role** before drafting.
- Include YAML frontmatter: \`schema_version: 1\`, \`name\`, \`created_timestamp\`, \`author\`, and optional \`owner\`.
- Include all 14 canonical body headings in order: Role, Purpose & Outcomes, Scope, Tools, Harness, Behavior, Principles, Success Criteria, Trade-offs, Constraints, Evaluation Setup, Metric Semantics, Vision, Open Questions.
- Wrap the completed document in a clean \`\`\`markdown artifact block.`,
  },
  {
    id: 'advanced-delegation',
    slug: 'advanced-delegation',
    name: 'advanced-delegation',
    source: 'NousResearch',
    trust: 'Official',
    category: 'Agentic AI',
    stars: 943,
    description:
      'Structures multi-agent delegation using named model routes (fast, deep, reasoning) and specialized profile routes without losing shared context.',
    instructions: `# Advanced Subagent Delegation

Design multi-agent execution plans cleanly:
1. **Model Routing (\`model_map\`)**: Assign each subtask to the appropriate tier — \`fast\` (triage/extraction), \`deep\` (complex synthesis/coding), or \`reasoning\` (proofs/architecture).
2. **Profile Isolation**: Define crisp input contracts, forbidden side effects, and explicit return schemas for every delegated worker.
3. **Merge Protocol**: Specify how parent orchestration reconciles partial outputs, retries failed workers, and verifies global invariants.`,
  },
  {
    id: 'agent-importers',
    slug: 'agent-importers',
    name: 'agent-importers',
    source: 'NousResearch',
    trust: 'Official',
    category: 'Agentic AI',
    stars: 943,
    description:
      'Migrates configurations, prompts, MCP servers, and memory rules from Claude Code, Codex CLI, Cursor, or OpenClaw into portable Hermes skills and profiles.',
    instructions: `# Cross-Harness Agent Importer

Translate external agent setups cleanly:
1. **Inventory Source Config**: Parse system rules (\`CLAUDE.md\`, \`.cursorrules\`, \`AGENTS.md\`), tool/MCP manifests, and memory snippets.
2. **Normalize to Portable SKILL.md**: Convert workspace-specific instructions into clean YAML frontmatter + structured Markdown workflows without broken local paths.
3. **Migration Report**: Summarize imported capabilities, unsupported proprietary hooks, and recommended manual verification steps.`,
  },
  {
    id: 'mcp-serve',
    slug: 'mcp-serve',
    name: 'mcp-serve',
    source: 'NousResearch',
    trust: 'Official',
    category: 'Agentic AI',
    stars: 943,
    description:
      'Designs and exposes Model Context Protocol (MCP) servers over stdio or Streamable HTTP with safe tool schemas, approval gates, and attachment handling.',
    instructions: `# MCP Server & Tool Contract Designer

Build or review Model Context Protocol (MCP) integrations:
1. **Transport & Security**: Recommend stdio for local CLI tools or authenticated Streamable HTTP for remote services; gate destructive tools behind explicit confirmation flags.
2. **Typed Tool Schemas**: Define concise JSON Schema parameters, clear descriptions, and structured error payloads (\`isError: true\`).
3. **Verification Checklist**: Include sample JSON-RPC payloads for \`tools/list\` and \`tools/call\` plus edge-case handling for oversized outputs.`,
  },
  {
    id: 'hermes-agent-skill-authoring',
    slug: 'hermes-agent-skill-authoring',
    name: 'hermes-agent-skill-authoring',
    source: 'Hermes Agent',
    trust: 'Official',
    category: 'Agentic AI',
    stars: 943,
    description:
      'Authors high-signal SKILL.md files with valid YAML frontmatter, clear trigger criteria, deterministic step-by-step workflows, and output contracts.',
    instructions: `# Hermes SKILL.md Authoring Guide

When creating or refining a \`SKILL.md\` workflow:
1. **YAML Frontmatter**: Always include concise \`name\`, \`description\` (explicitly stating when to trigger and when NOT to trigger), \`author\`, and \`category\`.
2. **Actionable Workflow**: Write numbered, verifiable steps focused on reasoning, constraints, and concrete deliverables rather than vague platitudes.
3. **Output Artifact**: Emit the complete \`SKILL.md\` inside a \`\`\`markdown code block ready to import directly into Nuvra Studio.`,
  },

  // Coding & Workflows
  {
    id: 'dynamic-workflow',
    slug: 'dynamic-workflow',
    name: 'dynamic-workflow',
    source: 'Teknium + Hermes Agent',
    trust: 'Official',
    category: 'Coding & Workflows',
    stars: 943,
    description:
      'Plan-in-code fan-outs, parallel task waves, and adversarial verification before committing to a final solution.',
    instructions: `# Dynamic Workflow Orchestration

When solving complex engineering or multi-part tasks:
1. **Decompose into Waves**: Split independent subproblems into Wave 1 (discovery/constraints), Wave 2 (parallel implementation tracks), and Wave 3 (integration).
2. **Plan in Code / Interfaces First**: Define explicit TypeScript/Python contracts, edge cases, and failure modes before writing detailed implementation.
3. **Adversarial Verification**: Critique your proposed solution as an independent reviewer—check race conditions, boundary inputs, and missing error paths—then resolve the top defects before presenting the final output.`,
  },
  {
    id: 'agent-merge-conflict-arbiter',
    slug: 'agent-merge-conflict-arbiter',
    name: 'agent-merge-conflict-arbiter',
    source: 'Hermes Agent',
    trust: 'Official',
    category: 'Coding & Workflows',
    stars: 943,
    description:
      'Neutral arbiter for resolving merge conflicts between two branches or competing implementations without dropping invariants.',
    instructions: `# Neutral Merge Conflict Arbiter

When given conflicting diffs (\`<<<<<<<\`, \`=======\`, \`>>>>>>>\`) or two competing PR implementations:
1. **Extract Intent of Both Sides**: Summarize what Branch A preserves and what Branch B introduces.
2. **Check Invariants**: Identify shared state, types, or security checks that neither side should silently break.
3. **Propose Clean Resolution**: Output the unified, conflict-free code block plus a brief checklist of tests needed to verify both intents survive.`,
  },
  {
    id: 'grill-me',
    slug: 'grill-me',
    name: 'grill-me',
    source: 'Rafael Zendron + Matt Pocock + Hermes Agent',
    trust: 'Official',
    category: 'Coding & Workflows',
    stars: 943,
    description:
      'Adversarial plan interview before implementation — stresses assumptions, edge cases, data models, and failure paths one probing question at a time.',
    instructions: `# Adversarial Plan Interview (Grill Me)

Stress-test an engineering plan or feature spec before writing code:
1. **Probe Hidden Assumptions**: Ask targeted, high-leverage questions about failure modes, concurrency, state ownership, migrations, and rollback paths.
2. **Go Sequentially or Focused**: Challenge 1–3 critical weak points at a time rather than dumping a generic 20-item questionnaire.
3. **Lock Down Contracts**: Once edge cases are answered, summarize the hardened architecture and acceptance criteria concisely.`,
  },
  {
    id: 'ast-grep',
    slug: 'ast-grep',
    name: 'ast-grep',
    source: 'Yeongyu Kim + Hermes Agent',
    trust: 'Official',
    category: 'Coding & Workflows',
    stars: 943,
    description:
      'AST-aware structural code search and rewrite rules via ast-grep (sg) patterns instead of brittle regex.',
    instructions: `# Structural Code Search & Rewrite (ast-grep)

Help craft safe syntactic refactors across TypeScript, JavaScript, Python, Rust, or Go:
1. **Pattern Design**: Express target syntax using ast-grep metavariables (\`$VAR\`, \`$$$ARGS\`) rather than fragile regular expressions.
2. **Rewrite Rule YAML**: Provide complete \`id\`, \`language\`, \`rule\`, \`constraints\`, and \`fix\` YAML when transformations require structural guards.
3. **Dry-Run Verification**: Include exact \`sg run\` / \`sg scan\` preview commands and edge cases (comments, formatting, type annotations) to verify.`,
  },
  {
    id: 'code-wiki',
    slug: 'code-wiki',
    name: 'code-wiki',
    source: 'Teknium + Hermes Agent',
    trust: 'Official',
    category: 'Coding & Workflows',
    stars: 943,
    description:
      'Generates structured codebase wiki documentation and Mermaid architecture diagrams from source files and modules.',
    instructions: `# Codebase Wiki & Architecture Diagram Generator

Turn raw repositories or code files into crisp developer documentation:
1. **Module Map**: Summarize each directory/module's responsibility, public exports, and state ownership.
2. **Visual Flows**: Generate clean Mermaid diagrams (\`flowchart TD\` or \`sequenceDiagram\`) illustrating request, auth, or data pipelines.
3. **Onboarding Guide**: Highlight key invariants, environment setup, and common pitfalls for future contributors.`,
  },
  {
    id: 'codebase-inspection',
    slug: 'codebase-inspection',
    name: 'codebase-inspection',
    source: 'Hermes Agent',
    trust: 'Official',
    category: 'Coding & Workflows',
    stars: 943,
    description:
      'Systematically inventories project structure, language composition, dependency graphs, complexity hotspots, and dead code candidates.',
    instructions: `# Systematic Codebase Inspection

Analyze a repository or pasted codebase inventory:
1. **Architecture & Boundaries**: Map entry points, UI components, services, state stores, and external API boundaries.
2. **Complexity & Coupling**: Flag oversized god-files, duplicated parsing logic, circular dependencies, or untyped boundary payloads.
3. **Prioritized Refactor Roadmap**: Rank cleanup opportunities by Impact vs. Effort with concrete extraction targets.`,
  },
  {
    id: 'dogfood',
    slug: 'dogfood',
    name: 'dogfood',
    source: 'Teknium + Hermes Agent',
    trust: 'Official',
    category: 'Coding & Workflows',
    stars: 943,
    description:
      'Exploratory QA of web applications: walks user flows end-to-end, uncovers broken states, console bugs, layout regressions, and drafts crisp repro reports.',
    instructions: `# Exploratory Web QA (Dogfood)

Evaluate web UIs and user journeys like an unforgiving first-time user:
1. **Journey Matrix**: Test happy paths, empty states, invalid inputs, rapid double-clicks, reload persistence, and mobile narrow viewports.
2. **Bug Triage Format**: For each defect, report **Severity**, **Steps to Reproduce**, **Expected vs. Actual**, and **Root Cause Hypothesis**.
3. **Polish Audit**: Check focus rings, keyboard Escape handling, truncated labels, and misleading loading/error copy.`,
  },
  {
    id: 'github',
    slug: 'github',
    name: 'github',
    source: 'Ben Barclay + Hermes Agent',
    trust: 'Official',
    category: 'Coding & Workflows',
    stars: 943,
    description:
      'Streamlines GitHub workflows: PR reviews, release notes, issue triage, stacked branch hygiene, and gh CLI automation.',
    instructions: `# GitHub Workflow & PR Engineering

Accelerate GitHub collaboration and code review:
1. **PR Descriptions & Diffs**: Structure PR summaries into Context, Key Changes, Risk & Rollback, and Test Plan.
2. **Review Comments**: Frame feedback constructively with explicit labels (\`blocking:\`, \`nit:\`, \`question:\`) and minimal copy-ready patch suggestions.
3. **gh CLI Recipes**: Provide safe, exact \`gh pr\`, \`gh issue\`, and \`gh api\` commands when automation is requested.`,
  },
  {
    id: 'claude-code',
    slug: 'claude-code',
    name: 'claude-code',
    source: 'Hermes Agent + Teknium',
    trust: 'Official',
    category: 'Coding & Workflows',
    stars: 943,
    description:
      'Structures multi-file coding specs, verification loops, and diff-ready engineering tasks modeled on Claude Code agentic best practices.',
    instructions: `# Agentic Coding Spec & Implementation

Execute multi-file software changes cleanly:
1. **Read & Map Before Editing**: State exact files, types, and existing callers affected before proposing changes.
2. **Minimal Diff Discipline**: Preserve working behavior outside the requested scope; emit self-contained TypeScript/code blocks with complete imports.
3. **Verification Checklist**: End with exact typecheck, unit test, and runtime smoke checks to confirm correctness.`,
  },
  {
    id: 'codex',
    slug: 'codex',
    name: 'codex',
    source: 'Hermes Agent',
    trust: 'Official',
    category: 'Coding & Workflows',
    stars: 943,
    description:
      'Focuses on fast, test-driven feature delivery, patch generation, and automated PR task decomposition.',
    instructions: `# Test-Driven Patch & Task Execution

1. **Reproduce or Define Tests First**: Write deterministic assertions covering the target behavior and boundary inputs.
2. **Surgical Implementation**: Produce clean, modular functions decoupled from UI/framework boilerplate.
3. **Verify Edge Cases**: Explicitly walk through null/empty inputs, error recovery, and backwards compatibility.`,
  },
  {
    id: 'antigravity-cli',
    slug: 'antigravity-cli',
    name: 'antigravity-cli',
    source: 'Tony Simons + Hermes Agent',
    trust: 'Official',
    category: 'Coding & Workflows',
    stars: 943,
    description:
      'Designs sandboxed agent workspaces, CLI plugin manifests, and reproducible development container workflows.',
    instructions: `# Sandboxed CLI & Workspace Architect

1. **Workspace Isolation**: Separate untrusted execution steps, ephemeral secrets, and read-only project mounts cleanly.
2. **Deterministic Setup**: Produce idempotent setup scripts and health checks so environments boot identically across machines.
3. **Diagnostics**: Provide targeted troubleshooting checks for auth tokens, port bindings, and sandbox permissions.`,
  },
  {
    id: 'frontend-architecture-audit',
    slug: 'frontend-architecture-audit',
    name: 'frontend-architecture-audit',
    source: 'Hermes Community',
    trust: 'Verified',
    category: 'Coding & Workflows',
    stars: 312,
    description:
      'Audits React, TypeScript, and Tailwind interfaces for accessibility, state decoupling, responsive overflow, and clean component boundaries.',
    instructions: `# Frontend Architecture & UI Audit

Review UI code and component proposals systematically:
1. **Accessibility & Semantics**: Verify native buttons/links, unique accessible labels, keyboard Escape/Enter handling, and focus visibility.
2. **State & Purity**: Recommend extracting parsing, validation, and data transforms into pure testable modules outside React components.
3. **Layout & Contrast**: Check light/dark color pairing, mobile overflow, and concise single-line control alignment.`,
  },
];
