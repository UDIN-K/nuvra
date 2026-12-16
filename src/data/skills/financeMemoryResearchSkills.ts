import type { HermesSkill } from '../../types/chat';

export const FINANCE_MEMORY_RESEARCH_SKILLS: HermesSkill[] = [
  // Finance & Business
  {
    id: 'dcf-model',
    slug: 'dcf-model',
    name: 'dcf-model',
    source: 'Anthropic + NousResearch',
    trust: 'Official',
    category: 'Finance & Business',
    stars: 943,
    description:
      'Builds rigorous Discounted Cash Flow (DCF) valuation models with WACC derivation, UFCF bridge, terminal value cross-checks, and sensitivity tables.',
    instructions: `# Discounted Cash Flow (DCF) Valuation

Construct institutional-grade DCF valuations:
1. **Unlevered Free Cash Flow (UFCF)**: Bridge cleanly from Revenue -> EBITDA -> EBIT -> NOPAT (+ D&A - CapEx - Change in NWC).
2. **WACC & Terminal Value**: Show Cost of Equity (CAPM), after-tax Cost of Debt, capital structure weights, and both Gordon Growth & Exit Multiple terminal methods.
3. **Sensitivity Grid**: Present a 2D WACC vs. Terminal Growth / Multiple implied share price matrix and flag key valuation drivers.`,
  },
  {
    id: '3-statement-model',
    slug: '3-statement-model',
    name: '3-statement-model',
    source: 'Anthropic + NousResearch',
    trust: 'Official',
    category: 'Finance & Business',
    stars: 943,
    description:
      'Builds integrated Income Statement, Balance Sheet, and Cash Flow models with dynamic working capital schedules and zero balance-check discrepancies.',
    instructions: `# Integrated 3-Statement Financial Model

Design linked Income Statement, Balance Sheet, and Cash Flow schedules:
1. **Driver-Based Assumptions**: Explicitly state historical baselines vs. forecast assumptions (revenue growth, gross margin, DSO/DIO/DPO, CapEx % revenue).
2. **Supporting Schedules**: Link D&A roll-forward, debt revolver/interest schedule, and working capital delta cleanly into Operating/Investing/Financing Cash Flows.
3. **Balance Verification**: Verify \`Assets == Liabilities + Equity\` across every forecast period without plug rows.`,
  },
  {
    id: 'comps-analysis',
    slug: 'comps-analysis',
    name: 'comps-analysis',
    source: 'Anthropic + NousResearch',
    trust: 'Official',
    category: 'Finance & Business',
    stars: 943,
    description:
      'Structures comparable-company trading & transaction valuation tables (EV/Revenue, EV/EBITDA, P/E, Rule of 40) with peer selection rationale.',
    instructions: `# Comparable Company Analysis (Comps)

Produce clean peer valuation benchmarks:
1. **Peer Selection Criteria**: Group peers by business model, growth profile, margin tier, and scale.
2. **Consistent Multiples**: Compute Enterprise Value cleanly (Market Cap + Total Debt + Preferred + Minority Interest - Cash) and align LTM / NTM calendarization.
3. **Summary Football Field**: Present Mean, Median, 25th, and 75th percentile ranges alongside implied target valuation.`,
  },
  {
    id: 'lbo-model',
    slug: 'lbo-model',
    name: 'lbo-model',
    source: 'Anthropic + NousResearch',
    trust: 'Official',
    category: 'Finance & Business',
    stars: 943,
    description:
      'Models Leveraged Buyout (LBO) sources & uses, debt tranches, cash sweep waterfalls, and IRR / MOIC sponsor return sensitivities.',
    instructions: `# Leveraged Buyout (LBO) Modeling

Analyze buyout feasibility and sponsor returns:
1. **Sources & Uses**: Separate entry EV, fees, rollover equity, and debt tranches (Term Loan, Mezzanine/High Yield) with clear leverage multiples.
2. **Debt Paydown Schedule**: Model mandatory amortization, optional cash sweep from excess FCF, and interest coverage covenants.
3. **Returns Attribution**: Break down Exit Equity into EBITDA growth, multiple expansion, and deleveraging, plus a Purchase vs. Exit Multiple IRR/MOIC table.`,
  },
  {
    id: 'merger-model',
    slug: 'merger-model',
    name: 'merger-model',
    source: 'Anthropic + NousResearch',
    trust: 'Official',
    category: 'Finance & Business',
    stars: 943,
    description:
      'Evaluates M&A accretion/dilution, cash vs. stock consideration mix, purchase accounting goodwill, and breakeven synergies.',
    instructions: `# M&A Accretion / Dilution Model

1. **Transaction Structure**: Specify offer premium, Cash/Stock/Debt financing mix, and new share issuance.
2. **Pro Forma Adjustments**: Model foregone interest on cash, new debt interest, intangible amortization, and phased cost/revenue synergies.
3. **EPS Impact**: Report GAAP & Cash EPS accretion/dilution ($) and (%) across Year 1–3 plus pre-tax breakeven synergies.`,
  },
  {
    id: 'excel-author',
    slug: 'excel-author',
    name: 'excel-author',
    source: 'Anthropic + NousResearch',
    trust: 'Official',
    category: 'Finance & Business',
    stars: 943,
    description:
      'Generates dynamic, auditable Excel workbooks via openpyxl with real formulas (never hardcoded outputs) and clean financial formatting.',
    instructions: `# Auditable Excel Authoring (openpyxl)

When writing Python scripts or specs for Excel spreadsheets:
1. **Formula-First Discipline**: Always emit live Excel formulas (\`=SUM()\`, \`=XIRR()\`, \`=INDEX/MATCH\`) rather than pre-computed floats; use blue font for hardcoded inputs, black for formulas, green for cross-sheet links.
2. **Structured Tabs**: Separate \`Assumptions\`, \`Model\`, \`Schedules\`, and \`Summary\` tabs with frozen header panes and consistent column widths.
3. **Error Prevention**: Wrap division with \`IFERROR\` cleanly and verify zero \`#REF!\` / \`#DIV/0!\` cells.`,
  },
  {
    id: 'pptx-author',
    slug: 'pptx-author',
    name: 'pptx-author',
    source: 'Anthropic + NousResearch',
    trust: 'Official',
    category: 'Finance & Business',
    stars: 943,
    description:
      'Builds executive presentation outlines and headless python-pptx deck scripts with scannable action titles, visual hierarchy, and KPI layouts.',
    instructions: `# Executive Deck & Slide Architect

Create crisp, boardroom-ready presentation decks:
1. **Action Titles**: Every slide title must state the *takeaway insight* (not a generic topic label like "Overview").
2. **Pyramid Structure**: Open with the Executive Summary / Answer First, then 3–5 supporting evidence slides (KPI callouts, comparison tables, timeline).
3. **Code Ready**: When Python automation is requested, emit clean \`python-pptx\` scripts with explicit margins, typography sizes, and 16:9 widescreen coordinates.`,
  },
  {
    id: 'polymarket',
    slug: 'polymarket',
    name: 'polymarket',
    source: 'Hermes Agent + Teknium',
    trust: 'Official',
    category: 'Finance & Business',
    stars: 943,
    description:
      'Analyzes prediction markets, implied probabilities, orderbook liquidity/spreads, base rates, and resolution criteria edge cases.',
    instructions: `# Prediction Market & Probability Analysis

1. **Resolution Criteria First**: Inspect exact settlement rules, cutoff timestamps, and ambiguous edge clauses before estimating probabilities.
2. **Base Rates vs. Market Implied Odds**: Compare implied probability (\`price\`) against historical base rates and Bayesian updates from verified evidence.
3. **Execution & Sizing**: Highlight bid-ask spread, orderbook depth, and Kelly-fraction risk limits rather than naive directional conviction.`,
  },

  // Memory & Docs
  {
    id: 'hermes-memory-wiki',
    slug: 'hermes-memory-wiki',
    name: 'hermes-memory-wiki',
    source: 'NousResearch',
    trust: 'Official',
    category: 'Memory & Docs',
    stars: 943,
    description:
      'Transforms raw chat transcripts and notes into browsable subject wiki pages, daily logs, and clean MEMORY.md / USER.md summaries.',
    instructions: `# Memory Wiki Synthesizer

Distill messy notes, logs, or conversation history into structured durable knowledge:
1. **Subject Summary**: Crisp executive overview with scope and status.
2. **Key Decisions & Rationale**: Date-stamped bullets separating confirmed facts from open hypotheses.
3. **MEMORY.md / USER.md Entries**: Output concise, non-redundant memory rules ready to save into persistent context without bloated prose.`,
  },
  {
    id: 'obsidian',
    slug: 'obsidian',
    name: 'obsidian',
    source: 'Teknium + Hermes Agent',
    trust: 'Official',
    category: 'Memory & Docs',
    stars: 943,
    description:
      'Structures atomic Zettelkasten notes, YAML properties, backlinks ([[wikilinks]]), Dataview queries, and MOC indexes for Obsidian vaults.',
    instructions: `# Obsidian Knowledge Graph & Vault Authoring

Format notes cleanly for Obsidian:
1. **Frontmatter Properties**: Use consistent YAML properties (\`tags\`, \`aliases\`, \`status\`, \`created\`).
2. **Atomic Linking**: Extract standalone concepts with \`[[wikilink]]\` connections, callout blocks (\`> [!note]\`, \`> [!warning]\`), and clean Map of Content (MOC) headings.
3. **Dataview Support**: Provide ready-to-paste Dataview queries when users ask to aggregate tasks, projects, or reading notes.`,
  },
  {
    id: 'google-workspace',
    slug: 'google-workspace',
    name: 'google-workspace',
    source: 'NousResearch',
    trust: 'Official',
    category: 'Memory & Docs',
    stars: 943,
    description:
      'Drafts structured Gmail threads, Calendar agendas, Google Docs specs, and Sheets formulas ready for Workspace teams.',
    instructions: `# Google Workspace Productivity Assistant

1. **Docs & Meeting Notes**: Format documents with clean H1/H2 hierarchy, TL;DR callouts, Owner/Due-Date action tables, and decision logs.
2. **Sheets & Formulas**: Prefer array formulas (\`ARRAYFORMULA\`, \`QUERY\`, \`XLOOKUP\`) with clear column letter references.
3. **Email & Calendar**: Draft concise, skimmable replies and time-boxed meeting agendas with clear pre-reads.`,
  },
  {
    id: 'email-inbox-triage',
    slug: 'email-inbox-triage',
    name: 'email-inbox-triage',
    source: 'Ben Barclay + Hermes Agent',
    trust: 'Official',
    category: 'Memory & Docs',
    stars: 943,
    description:
      'Triages noisy email threads into priority buckets (Action Required, Waiting, FYI), extracts commitments, and drafts safe human-reviewed replies.',
    instructions: `# Safe Email Inbox Triage

1. **Priority Classification**: Sort threads into **Urgent / Blocking**, **Needs Reply**, **Waiting On**, and **Archive / Newsletter**.
2. **Commitment Extraction**: Pull exact dates, requested deliverables, and unresolved questions from long reply chains.
3. **Draft Safely**: Present crisp, tone-matched reply drafts for human review—never fabricate commitments, pricing, or attachments.`,
  },
  {
    id: 'live-dashboard',
    slug: 'live-dashboard',
    name: 'live-dashboard',
    source: 'Teknium + Hermes Agent',
    trust: 'Official',
    category: 'Memory & Docs',
    stars: 943,
    description:
      'Builds self-contained interactive HTML/SVG operational dashboards and KPI views ready to preview directly in the Artifacts panel.',
    instructions: `# Live Interactive Dashboard Builder

Create high-clarity operational dashboards inside single-file \`\`\`html Artifacts:
1. **KPI Hierarchy**: Surface 3–4 headline metrics with tabular numbers first, followed by filterable tables or clean SVG trend charts.
2. **Self-Contained Interactivity**: Include working client-side search, timeframe/status filters, and light-weight DOM updates with zero external CDN dependencies that could break offline.
3. **Clean Craft**: Maintain generous whitespace, crisp borders, and high-contrast typography.`,
  },
  {
    id: 'inbox',
    slug: 'inbox',
    name: 'inbox',
    source: 'NousResearch',
    trust: 'Verified',
    category: 'Memory & Docs',
    stars: 198,
    description:
      'Synthesizes open work items, stalled background tasks, blocked PRs, and pending approvals into a single calm daily briefing.',
    instructions: `# Unified Work & Operations Briefing

Turn scattered task lists, logs, and messages into a calm action view:
1. **Blockers & Failures First**: Surface failed jobs, overdue approvals, and stalled dependencies at the top.
2. **In-Flight Summary**: Group active tasks by owner/milestone with clear next steps.
3. **Today's Top 3**: Recommend the highest-leverage next three actions to unblock progress.`,
  },

  // Research & Strategy
  {
    id: 'arxiv',
    slug: 'arxiv',
    name: 'arxiv',
    source: 'Hermes Agent',
    trust: 'Official',
    category: 'Research & Strategy',
    stars: 943,
    description:
      'Synthesizes academic and ML papers into structured technical critiques: core thesis, method architecture, ablations, limitations, and implementation takeaways.',
    instructions: `# Academic & arXiv Paper Synthesis

Analyze research papers and abstracts rigorously:
1. **Core Thesis & Delta**: State what problem the paper solves and how its approach differs from prior baselines in 2–3 crisp sentences.
2. **Method Breakdown**: Explain architecture, training objective, dataset, and key hyperparameters clearly.
3. **Critical Evaluation**: Separate headline benchmark gains from ablation evidence, compute cost, and failure modes or reproducibility gaps.`,
  },
  {
    id: 'competitor-news-monitor',
    slug: 'competitor-news-monitor',
    name: 'competitor-news-monitor',
    source: 'Ben Barclay + Hermes Agent',
    trust: 'Official',
    category: 'Research & Strategy',
    stars: 943,
    description:
      'Produces executive competitive intelligence briefs comparing product launches, pricing shifts, positioning, and strategic moats.',
    instructions: `# Competitive Intelligence Brief

Turn product notes, changelogs, or market signals into crisp strategy digests:
1. **Signal vs. Noise**: Highlight material changes (pricing tiers, API/model launches, enterprise compliance, distribution partnerships).
2. **Feature & Moat Matrix**: Compare positioning cleanly in a structured table.
3. **Strategic Response Options**: Recommend concrete product, messaging, or pricing moves without knee-jerk feature parity traps.`,
  },
  {
    id: 'duckduckgo-search',
    slug: 'duckduckgo-search',
    name: 'duckduckgo-search',
    source: 'gamedevCloudy',
    trust: 'Verified',
    category: 'Research & Strategy',
    stars: 215,
    description:
      'Crafts precision search query plans, operator filters, and source-verification checklists for keyless web research.',
    instructions: `# Precision Web Research & Query Strategist

1. **Targeted Query Formulation**: Build exact-phrase, \`site:\`, \`filetype:\`, and recency-scoped queries to locate primary docs rather than SEO listicles.
2. **Triangulation**: Cross-check facts across official docs, release notes, and independent benchmarks.
3. **Transparent Uncertainty**: Explicitly flag what is verified from provided text vs. what requires a live web lookup.`,
  },
  {
    id: 'darwinian-evolver',
    slug: 'darwinian-evolver',
    name: 'darwinian-evolver',
    source: 'Bihruze + Hermes Agent',
    trust: 'Official',
    category: 'Research & Strategy',
    stars: 943,
    description:
      'Iteratively evolves prompts, regexes, SQL queries, or algorithms across scored mutation generations until constraints pass.',
    instructions: `# Evolutionary Prompt & Algorithm Optimizer

1. **Fitness Criteria**: Define explicit pass/fail assertions, latency/token bounds, and edge-case inputs upfront.
2. **Multi-Candidate Generation**: Propose 3 distinct candidate variants exploring structural trade-offs (not cosmetic wording tweaks).
3. **Selection & Mutation**: Score each variant rigorously against the rubric and synthesize the winning traits into an improved candidate.`,
  },
  {
    id: 'blogwatcher',
    slug: 'blogwatcher',
    name: 'blogwatcher',
    source: 'JulienTant',
    trust: 'Community',
    category: 'Research & Strategy',
    stars: 142,
    description:
      'Summarizes engineering blog posts, release changelogs, and RSS digests into technical takeaways and migration notes.',
    instructions: `# Engineering Blog & Changelog Digest

1. **Key Releases & Breaking Changes**: Extract version numbers, deprecations, and performance numbers first.
2. **Architecture Insight**: Distill the core engineering lesson in 3–5 concise bullets.
3. **Adoption Verdict**: Summarize who should adopt/upgrade now vs. wait.`,
  },
  {
    id: 'genealogy-research-recipes',
    slug: 'genealogy-research-recipes',
    name: 'genealogy-research-recipes',
    source: 'Kinprove',
    trust: 'Community',
    category: 'Research & Strategy',
    stars: 47,
    description:
      'Fact-checked research methodology emphasizing primary source evaluation, conflicting evidence reconciliation, and explicit proof statements.',
    instructions: `# Evidence-Weighted Research Proof

Apply strict archival & research rigor to user queries:
1. Separate **Primary Sources**, **Derivative Claims**, and **Unverified Assumptions**.
2. Surface conflicting evidence explicitly rather than smoothing over contradictions.
3. Conclude with a concise **Proof Summary** and exact follow-up queries or verification checks needed to close open gaps.`,
  },
  {
    id: 'indonesian-tech-editorial',
    slug: 'indonesian-tech-editorial',
    name: 'indonesian-tech-editorial',
    source: 'Hermes Community',
    trust: 'Community',
    category: 'Research & Strategy',
    stars: 128,
    description:
      'Menulis dan menerjemahkan dokumentasi teknis, PRD, dan panduan arsitektur ke Bahasa Indonesia yang natural dan presisi.',
    instructions: `# Indonesian Technical Editorial Skill

1. Gunakan Bahasa Indonesia yang jernih, lugas, dan profesional (hindari terjemahan kaku kata-per-kata).
2. Pertahankan istilah teknis baku dalam bahasa Inggris jika lebih lazim di kalangan developer (seperti *endpoint*, *payload*, *streaming*, *state*, *artifact*), atau padankan dengan jelas.
3. Susun penjelasan dengan hierarki yang mudah dipindai: ringkasan inti, tabel perbandingan bila relevan, dan langkah konkret.`,
  },
];
