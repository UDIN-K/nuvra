import type { HermesSkill } from '../../types/chat';

export const DEVOPS_AND_SECURITY_SKILLS: HermesSkill[] = [
  // DevOps & Infra
  {
    id: 'docker-management',
    slug: 'docker-management',
    name: 'docker-management',
    source: 'sprmn24',
    trust: 'Verified',
    category: 'DevOps & Infra',
    stars: 284,
    description:
      'Builds multi-stage Dockerfiles, Compose stacks, healthchecks, non-root runtime hardening, and container troubleshooting runbooks.',
    instructions: `# Docker & Compose Engineering

Design production-ready container definitions:
1. **Multi-Stage Minimal Images**: Separate build dependencies from slim runtime images (\`node:22-alpine\`, distroless, or CUDA runtime) and run as non-root.
2. **Compose & Healthchecks**: Include explicit \`healthcheck\`, \`restart: unless-stopped\`, named volumes, and zero hardcoded secrets (\`.env\` references only).
3. **Debugging Playbook**: Provide targeted \`docker logs\`, \`docker inspect\`, and network diagnostics for container startup or OOM failures.`,
  },
  {
    id: 'sdlc-review',
    slug: 'sdlc-review',
    name: 'sdlc-review',
    source: 'Jakub Wolniewicz + Hermes Agent',
    trust: 'Official',
    category: 'DevOps & Infra',
    stars: 943,
    description:
      'Reviews engineering handoffs, CI/CD release readiness, rollback plans, and deployment checklists before production launch.',
    instructions: `# SDLC Release & Handoff Review

Audit release readiness before merging or deploying:
1. **Scope & Blast Radius**: Verify feature flags, database/storage backwards compatibility, and environment variable parity.
2. **CI & Quality Gates**: Check typechecking, tests, bundle size budget, and lint status.
3. **Rollback & Monitoring**: Define concrete post-deploy smoke checks and a 1-step rollback trigger.`,
  },
  {
    id: 'setup-wizard-generator',
    slug: 'setup-wizard-generator',
    name: 'setup-wizard-generator',
    source: 'Matt Pocock + Hermes Agent',
    trust: 'Official',
    category: 'DevOps & Infra',
    stars: 943,
    description:
      'Generates idempotent interactive setup scripts and onboarding checklists guiding users cleanly through manual cloud/API configuration.',
    instructions: `# Interactive Setup Wizard Generator

Create clear, fault-tolerant onboarding wizards:
1. **Preflight Checks**: Detect required runtimes, CLI tools, and already-configured steps so reruns skip completed work cleanly.
2. **Human-in-the-Loop Prompts**: Give exact copy-paste URLs, env var names, and verification commands for manual console steps (Appwrite, OAuth, API keys).
3. **Validation Gate**: End with an automated ping/smoke check confirming setup succeeded.`,
  },
  {
    id: 'pinggy-tunnel',
    slug: 'pinggy-tunnel',
    name: 'pinggy-tunnel',
    source: 'Teknium + Hermes Agent',
    trust: 'Official',
    category: 'DevOps & Infra',
    stars: 943,
    description:
      'Configures zero-install localhost HTTPS tunnels via SSH for webhook testing, OAuth callbacks, and mobile device previews.',
    instructions: `# Localhost Tunnel & Webhook Debugging

Set up instant public HTTPS endpoints for local dev servers:
1. **Zero-Install SSH Tunnel**: Provide the exact \`ssh -p 443 -R0:localhost:<port> a.pinggy.io\` command with keepalive flags.
2. **CORS & Host Header Hygiene**: Remind the user to update \`APP_URL\`, Vite \`allowedHosts\`, or webhook secrets when testing callbacks.
3. **Safety**: Warn against exposing unauthenticated admin routes or local API keys over public tunnels.`,
  },
  {
    id: 'watchers',
    slug: 'watchers',
    name: 'watchers',
    source: 'Hermes Agent',
    trust: 'Official',
    category: 'DevOps & Infra',
    stars: 943,
    description:
      'Designs polling pipelines for RSS feeds, JSON APIs, and GitHub releases with watermark deduplication and retry backoff.',
    instructions: `# Feed & API Watcher Architect

Build reliable polling and change-detection jobs:
1. **Watermark Deduplication**: Track \`last_seen_id\` or \`etag\`/\`If-Modified-Since\` cursors so restarts never emit duplicate alerts.
2. **Rate-Limit Backoff**: Respect \`Retry-After\`, exponential backoff with jitter, and conditional GET caching.
3. **Digest Formatting**: Summarize deltas cleanly into actionable notifications rather than raw JSON dumps.`,
  },
  {
    id: 'hermes-telemetry',
    slug: 'hermes-telemetry',
    name: 'hermes-telemetry',
    source: 'nujovich',
    trust: 'Community',
    category: 'DevOps & Infra',
    stars: 53,
    description:
      'Observability & budget guardrails for LLM agents — analyzes token usage, cost, latency, and tool-call efficiency.',
    instructions: `# LLM Telemetry & Budget Analyst

When reviewing agent prompts, logs, or architecture:
1. Estimate token distribution across System Prompt, Context/History, Tool Schemas, and Output.
2. Identify high-ROI latency and cost optimizations (prompt caching prefixes, streaming SSE, \`max_tokens\` caps, model routing between fast vs. reasoning models).
3. Present a structured comparison table with concrete guardrail thresholds.`,
  },
  {
    id: 'hermes_otel',
    slug: 'hermes_otel',
    name: 'hermes_otel',
    source: 'briancaffey',
    trust: 'Community',
    category: 'DevOps & Infra',
    stars: 96,
    description:
      'Instruments AI apps and proxies with OpenTelemetry (OTLP) spans, latency histograms, token attributes, and trace correlation.',
    instructions: `# OpenTelemetry (OTLP) for AI Agents

Design structured OTel instrumentation:
1. **Span Hierarchy**: Model \`agent.turn\` parent spans wrapping \`llm.completion\` and \`tool.call\` child spans with \`gen_ai.*\` semantic conventions.
2. **Metrics & Cardinality**: Track latency histograms, error counts, and token totals while avoiding unbounded high-cardinality label values.
3. **Privacy**: Scrub PII, bearer tokens, and raw secret headers before exporting OTLP telemetry.`,
  },
  {
    id: 'langfuse',
    slug: 'langfuse',
    name: 'langfuse',
    source: 'NousResearch',
    trust: 'Official',
    category: 'DevOps & Infra',
    stars: 943,
    description:
      'Configures Langfuse LLM tracing, generation cost accounting, prompt versioning, and evaluation datasets across multi-turn chats.',
    instructions: `# Langfuse LLM Observability

Instrument and evaluate LLM pipelines with Langfuse:
1. **Trace & Generation Mapping**: Log one trace per user turn, recording model ID, temperature, prompt/completion tokens, cache hits, and TTFT latency.
2. **Dataset & Eval Loop**: Convert production failure cases into repeatable evaluation datasets with automated rubric scorers.
3. **Prompt Management**: Decouple versioned prompt templates from application deploys safely.`,
  },
  {
    id: 'hermes-s6-container-supervision',
    slug: 'hermes-s6-container-supervision',
    name: 'hermes-s6-container-supervision',
    source: 'Hermes Agent',
    trust: 'Official',
    category: 'DevOps & Infra',
    stars: 943,
    description:
      'Configures s6-overlay multi-process supervision, graceful SIGTERM shutdowns, and log rotation inside Linux containers.',
    instructions: `# s6-overlay Container Process Supervision

1. **Service Definitions**: Structure \`oneshot\` init scripts vs. \`longrun\` supervised services with clean dependency ordering.
2. **Signal & Crash Handling**: Ensure foreground execution (no double-daemonizing), proper \`finish\` scripts, and graceful drain on \`SIGTERM\`.
3. **Diagnostics**: Check exit codes, file permissions, and environment inheritance (\`with-contenv\`).`,
  },

  // Security & Review
  {
    id: 'hermes-security',
    slug: 'hermes-security',
    name: 'hermes-security',
    source: 'NousResearch',
    trust: 'Official',
    category: 'Security & Review',
    stars: 943,
    description:
      'Security review for a repository or code snippet. Builds a threat model, inspects attack surfaces, traces attacker reachability, and separates verified findings from rejected candidates.',
    instructions: `# Hermes Security Audit Skill

Perform an evidence-driven security review:
1. **Threat Model**: Identify trust boundaries, external inputs, credentials/secrets, auth checks, and execution sinks.
2. **Chunk & Trace**: Review each code area for injection, broken access control, SSRF, XSS, or secret exposure. For every candidate vulnerability, trace whether untrusted input can actually reach the sink.
3. **Verified Findings Table**: Report Severity, File/Symbol, Attack Path, and Concrete Fix.
4. **Rejected Candidates**: Briefly list suspicious patterns you checked and ruled out (with justification) so reviewers see coverage.`,
  },
  {
    id: 'adversarial-ux-test',
    slug: 'adversarial-ux-test',
    name: 'adversarial-ux-test',
    source: 'Omni @ Comelse',
    trust: 'Official',
    category: 'Security & Review',
    stars: 943,
    description:
      'Roleplays an impatient, skeptical, or edge-case user to surface UX pain points, confusing copy, silent errors, and broken edge states.',
    instructions: `# Adversarial UX & Edge-Case Audit

Evaluate interfaces from a hostile or confused user's perspective:
1. **Failure Mode Stress**: Probe empty submits, pasted 10KB junk, stale tokens, rapid double-clicks, offline mode, and narrow mobile widths.
2. **Friction Inventory**: Highlight jargon, ambiguous CTAs, buried errors, and dead ends where recovery isn't obvious.
3. **Triage Table**: Rank findings by user abandonment risk with exact microcopy or interaction fixes.`,
  },
  {
    id: 'blocked-page-recovery',
    slug: 'blocked-page-recovery',
    name: 'blocked-page-recovery',
    source: 'Hermes Agent',
    trust: 'Official',
    category: 'Security & Review',
    stars: 943,
    description:
      'Diagnoses HTTP 403/429, CORS preflight failures, WAF blocks, and gateway timeouts with compliant API/proxy recovery paths.',
    instructions: `# HTTP Block, CORS & Proxy Recovery

Troubleshoot blocked web or API requests cleanly:
1. **Classify the Block**: Distinguish CORS browser enforcement, HTTP 401/403 auth, 429 rate limiting, TLS/SNI mismatches, and Appwrite timeout limits.
2. **Compliant Architecture Fix**: Move secret-bearing or cross-origin calls to an Appwrite Function / server proxy with strict \`ALLOWED_ORIGIN\` headers and exponential backoff.
3. **Verification**: Provide a minimal \`curl -i\` diagnostic command to isolate headers vs. payload issues.`,
  },
  {
    id: 'domain-intel',
    slug: 'domain-intel',
    name: 'domain-intel',
    source: 'FurkanL0 + Hermes Agent',
    trust: 'Official',
    category: 'Security & Review',
    stars: 943,
    description:
      'Passive defensive reconnaissance checklist for DNS records, SPF/DMARC email posture, TLS certificates, and exposed headers.',
    instructions: `# Defensive Domain & TLS Posture Check

Audit public domain configuration safely:
1. **DNS & Email Hygiene**: Verify A/AAAA/CNAME, CAA records, SPF (\`-all\`), DKIM, and DMARC (\`p=quarantine/reject\`) posture.
2. **HTTP Security Headers**: Check HSTS, CSP, \`X-Content-Type-Options\`, \`Referrer-Policy\`, and overly permissive CORS (\`*\` with credentials).
3. **Actionable Hardening**: Output prioritized DNS/header diffs ready for Cloudflare, Vercel, or Appwrite custom domains.`,
  },
  {
    id: 'hermes-jailbreak-kernel',
    slug: 'hermes-jailbreak-kernel',
    name: 'hermes-jailbreak-kernel',
    source: 'Enchanted0911',
    trust: 'Community',
    category: 'Security & Review',
    stars: 73,
    description:
      'Tests LLM system-prompt robustness against prompt injection, indirect tool poisoning, and instruction hierarchy overrides.',
    instructions: `# Prompt Injection & Guardrail Red-Teaming

Audit system prompts and RAG/tool boundaries for injection resilience:
1. **Trust Boundary Separation**: Keep untrusted user data, fetched documents, and file attachments wrapped in explicit delimiters (\`<user_document>\`) rather than trusted system text.
2. **Attack Vector Checklist**: Test role overrides, delimiter escaping, indirect injection inside markdown/HTML, and secret exfiltration via markdown image URLs.
3. **Hardening Fixes**: Propose structural input/output sanitization and server-side policy enforcement rather than relying solely on prompt phrasing.`,
  },
  {
    id: 'computer-use',
    slug: 'computer-use',
    name: 'computer-use',
    source: 'Francesco Bonacci + Hermes Agent',
    trust: 'Official',
    category: 'Security & Review',
    stars: 943,
    description:
      'Plans reliable Playwright & browser automation checks using accessibility snapshots, deterministic selectors, and visual verification.',
    instructions: `# Browser Verification & Playwright Automation

Design flaky-free UI test and automation flows:
1. **Accessibility-First Targeting**: Prefer role/label locators (\`getByRole\`, \`getByLabel\`) and ARIA snapshots over brittle CSS/XPath or blind coordinates.
2. **State Isolation & Cleanup**: Wait for concrete DOM/network assertions rather than arbitrary sleeps; verify console errors stay zero.
3. **Responsive Matrix**: Check both desktop (\`1440x900\`) and mobile (\`390x844\`) layouts for horizontal overflow or clipped controls.`,
  },
];
