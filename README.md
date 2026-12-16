<div align="center" id="top">

<img src="./docs/banner.svg" alt="Nuvra Studio — Open-Source AI Workspace for Appwrite & NVIDIA NIM" width="100%" />

<br />
<br />

[![GitHub Stars](https://img.shields.io/github/stars/UDIN-K/nuvra?style=flat-square&color=059669&labelColor=18181b)](https://github.com/UDIN-K/nuvra/stargazers)
[![GitHub Forks](https://img.shields.io/github/forks/UDIN-K/nuvra?style=flat-square&color=059669&labelColor=18181b)](https://github.com/UDIN-K/nuvra/network/members)
[![GitHub Issues](https://img.shields.io/github/issues/UDIN-K/nuvra?style=flat-square&color=059669&labelColor=18181b)](https://github.com/UDIN-K/nuvra/issues)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-059669?style=flat-square&labelColor=18181b)](./LICENSE)
![React 19](https://img.shields.io/badge/React-19-059669?style=flat-square&logo=react&logoColor=white&labelColor=18181b)
![Top Language](https://img.shields.io/github/languages/top/UDIN-K/nuvra?style=flat-square&color=059669&labelColor=18181b)
![Vite 8](https://img.shields.io/badge/Vite-8-059669?style=flat-square&logo=vite&logoColor=white&labelColor=18181b)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-059669?style=flat-square&logo=tailwindcss&logoColor=white&labelColor=18181b)
![Appwrite](https://img.shields.io/badge/Appwrite-Functions-059669?style=flat-square&logo=appwrite&logoColor=white&labelColor=18181b)
![NVIDIA NIM](https://img.shields.io/badge/NVIDIA-NIM-059669?style=flat-square&logo=nvidia&logoColor=white&labelColor=18181b)

<p align="center">
  <strong>A fast, self-hostable AI workspace &amp; agent studio built for static hosting.</strong><br />
  Keep API keys strictly server-side with an Appwrite Function proxy for NVIDIA NIM, load portable <code>SKILL.md</code> workflows, preview live HTML/SVG artifacts, and optionally sync accounts on shared cPanel hosting.
</p>

<p align="center">
  <a href="#features">Features</a> &nbsp;&middot;&nbsp;
  <a href="#architecture">Architecture</a> &nbsp;&middot;&nbsp;
  <a href="#quick-start">Quick Start</a> &nbsp;&middot;&nbsp;
  <a href="#hermes-skills">Hermes Skills</a> &nbsp;&middot;&nbsp;
  <a href="#deployment">Deployment</a> &nbsp;&middot;&nbsp;
  <a href="#api-reference">API</a> &nbsp;&middot;&nbsp;
  <a href="#contributing">Contributing</a>
</p>

</div>

---

## Why Nuvra Studio?

Most static AI frontends ask you to paste API keys directly into browser `localStorage` — exposing secrets to anyone with DevTools or a misbehaving extension. **Nuvra Studio** keeps the frontend completely static while isolating every secret behind lightweight, deploy-anywhere backends:

- **Zero secrets in the browser** — Host the React SPA on Appwrite Sites, Vercel, Cloudflare Pages, Netlify, or cPanel `public_html`.
- **Zero-dependency inference proxy** — Forward completions and live model discovery through [`backend/appwrite-function`](./backend/appwrite-function) (plain Node.js 18+, no `npm install` required).
- **Works out of the box** — Ships with a built-in **Preview Mode** (streaming responses, reasoning traces, and interactive artifacts) plus a **browser-local account fallback**, so you can explore the entire workspace with zero backend setup.
- **No-SSH cross-device sync** — Need accounts, cloud history, and file uploads on budget hosting? Drop [`backend/cpanel-php-api`](./backend/cpanel-php-api) (PHP 8.1+ PDO + MySQL) into cPanel File Manager.

---

<h2 id="features">Features</h2>

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Agentic Modes &amp; Effort Control</h3>
      Switch between <strong>5 AI modes</strong> (<code>Standard</code>, <code>Self-Improve</code>, <code>Agentic Code</code>, <code>System Architect</code>, <code>Deep Research</code>) and <strong>4 effort levels</strong> (<code>Low</code>, <code>Medium</code>, <code>High</code>, <code>Max</code>) that tune token budgets, temperature, and extended thinking per chat.
    </td>
    <td width="50%" valign="top">
      <h3>67 Built-in Hermes Skills (<code>SKILL.md</code>)</h3>
      Browse, install, and toggle portable agent workflows across 8 categories (6 pre-installed). Import custom <code>SKILL.md</code> specs directly from a <strong>GitHub URL</strong> (auto-converted to raw) or by pasting YAML frontmatter + Markdown.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Live Split-Pane Artifacts &amp; Exports</h3>
      Automatically extracts fenced <code>html</code>, <code>svg</code>, <code>document</code>, <code>slides</code>, <code>markdown</code>, and <code>csv</code> snippets into a side panel (with sandboxed <code>iframe</code> for HTML/SVG). Export any reply, artifact, or full conversation directly in the browser to <strong>PDF</strong>, <strong>Word (.docx)</strong>, <strong>PowerPoint (.pptx)</strong>, <strong>Excel (.xlsx)</strong>, <strong>CSV</strong>, or <strong>Markdown</strong> — 100% static with lazy-loaded modules.
    </td>
    <td width="50%" valign="top">
      <h3>Collapsible Reasoning Traces</h3>
      Inspect step-by-step thinking cleanly without cluttering the final answer. Supports both OpenAI/NIM <code>reasoning_content</code> fields (e.g. DeepSeek R1) and inline <code>&lt;think&gt;...&lt;/think&gt;</code> blocks during streaming.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Flexible NVIDIA NIM Routing</h3>
      Connect via <strong>Direct Appwrite Function URL</strong> or the <strong>Appwrite Execution API</strong> (<code>/executions</code>), run one-click connection checks, sync the live <code>/v1/models</code> catalog, and copy ready-to-deploy proxy code straight from the settings modal.
    </td>
    <td width="50%" valign="top">
      <h3>Complete Chat Workspace</h3>
      Full-text sidebar search, pinned chats, inline rename, date-bucket grouping (<em>Today</em>, <em>Yesterday</em>, <em>Previous 7 days</em>, <em>Older</em>), message editing, regeneration with <strong>response variant switching</strong>, Markdown export, and light/dark mode.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Prompt Library &amp; Response Styles</h3>
      Includes 6 built-in prompt templates plus custom template creation with optional system prompts. Pick from 5 response styles: <code>Normal</code>, <code>Concise</code>, <code>Explanatory</code>, <code>Formal</code>, and <code>Bahasa Indonesia</code>.
    </td>
    <td width="50%" valign="top">
      <h3>PDF/Office Uploads &amp; Lean Markdown</h3>
      Attach <strong>PDF</strong>, <strong>DOCX</strong>, <strong>XLSX</strong>, and <strong>PPTX</strong> files (up to 10 MB, parsed client-side with a bundled <code>pdf.js</code> worker — no backend needed), text/code files (<code>.ts</code>, <code>.tsx</code>, <code>.js</code>, <code>.py</code>, <code>.json</code>, <code>.md</code>, <code>.sql</code>, <code>.csv</code>, <code>.html</code>, <code>.css</code>, <code>.txt</code>), and images (<code>PNG</code>, <code>JPEG</code>, <code>WEBP</code>).
    </td>
  </tr>
</table>

---

<h2 id="architecture">Architecture</h2>

```mermaid
flowchart LR
    subgraph Browser["Browser — Static SPA (Untrusted)"]
        UI["Nuvra Studio<br/>React 19 · Vite 8 · Tailwind 4"]
        LS[("localStorage<br/>Cache &amp; Local Fallback")]
        UI <--> LS
    end

    subgraph Appwrite["Appwrite Cloud / Self-Hosted"]
        FN["Appwrite Function (Node.js)<br/>CORS · Optional X-Proxy-Secret<br/>Holds NVIDIA_API_KEY"]
    end

    subgraph Upstream["NVIDIA NIM"]
        NIM["integrate.api.nvidia.com<br/>/v1/models &amp; /v1/chat/completions"]
    end

    subgraph Cpanel["Optional cPanel Shared Hosting"]
        PHP["PHP 8.1+ REST API<br/>PDO · bcrypt · SHA-256 Tokens"]
        DB[("MySQL 8 / MariaDB")]
        UP[("uploads/<br/>MIME-verified")]
        PHP <--> DB
        PHP <--> UP
    end

    UI -- "HTTPS (JSON / SSE)" --> FN
    FN -- "Bearer NVIDIA_API_KEY" --> NIM
    UI -. "Bearer Session Token (Optional)" .-> PHP
```

### Connection Modes

| Mode | Endpoint Pattern | Best For | Notes |
| --- | --- | --- | --- |
| **Preview** *(default)* | Built-in local simulator | Trying the UI immediately | Deterministic streaming replies, thinking traces, and HTML/SVG artifacts — no keys needed. |
| **Function URL** | `https://<id>.appwrite.global` | Production interactive chat | Client supports `text/event-stream` (SSE) and JSON responses; restricts access via `ALLOWED_ORIGIN` and optional `PROXY_SECRET`. |
| **Appwrite Execution API** | `POST {endpoint}/functions/{id}/executions` | Stricter Appwrite RBAC | Sends `X-Appwrite-Project` and unwraps Appwrite's `responseBody` envelope automatically (buffered response). |

---

## Models, Modes &amp; Effort Levels

### Curated NVIDIA NIM Models

Once connected to Appwrite, click **Refresh** in the model selector or settings modal to pull the live NVIDIA NIM `/v1/models` catalog (curated entries remain pinned at the top).

| Model | Model ID | Provider | Context | Tag |
| --- | --- | --- | --- | --- |
| **Llama 3.3 70B** *(default)* | `meta/llama-3.3-70b-instruct` | Meta via NVIDIA NIM | 128K | `Fast` |
| **DeepSeek R1** | `deepseek-ai/deepseek-r1` | DeepSeek via NVIDIA NIM | 64K | `Reasoning` |
| **Nemotron 70B** | `nvidia/llama-3.1-nemotron-70b-instruct` | NVIDIA | 128K | `Balanced` |
| **Qwen 2.5 Coder 32B** | `qwen/qwen2.5-coder-32b-instruct` | Qwen via NVIDIA NIM | 32K | `Code` |
| **Mixtral 8x22B** | `mistralai/mixtral-8x22b-instruct-v0.1` | Mistral via NVIDIA NIM | 64K | `MoE` |

### AI Modes

| Mode | Behavior |
| --- | --- |
| **Standard** | Balanced workspace assistant for general tasks and writing. |
| **Self-Improve** | Formulates a candidate solution, audits it for gaps/edge cases/security flaws, then returns the refined output. |
| **Agentic Code** | End-to-end engineering: architecture breakdown, interface contracts, complete code without placeholders, and verification commands. |
| **System Architect** | Analyzes requirements, trust boundaries, data flow, failure modes, and cost/latency tradeoffs before recommending a design. |
| **Deep Research** | Decomposes prompts into sub-questions, weighs competing evidence, separates facts from assumptions, and synthesizes conclusions. |

### Effort Levels

| Effort | Max Tokens | Temperature | Extended Thinking |
| --- | :---: | :---: | :---: |
| **Low** | `1024` (capped) | `0.3` (capped at `0.4`) | Off |
| **Medium** *(default)* | `2048` | `0.6` | User toggle |
| **High** | `4096` (min) | `0.5` (capped at `0.5`) | Forced On |
| **Max** | `8192` (min) | `0.4` (capped at `0.4`) | Forced On |

---

<h2 id="hermes-skills">Hermes Skills Marketplace (67 Built-in)</h2>

Active skills are automatically merged into the conversation's system prompt alongside the chosen AI mode, effort preset, and response style. Six skills are pre-installed out of the box (`ethos-explore`, `hermes-security`, `dynamic-workflow`, `grill-me`, `dcf-model`, `docker-management`).

| Category | Count | Example Slugs |
| --- | :---: | --- |
| **Coding &amp; Workflows** | 12 | `dynamic-workflow`, `grill-me`, `ast-grep`, `code-wiki`, `codebase-inspection`, `github` |
| **NVIDIA &amp; AI** | 12 | `nemo-fabric-integrate`, `accelerated-computing-cudf`, `deepstream-dev`, `cuopt-numerical-optimization-formulation`, `dspy`, `axolotl` |
| **DevOps &amp; Infra** | 9 | `docker-management`, `sdlc-review`, `hermes-telemetry`, `langfuse`, `hermes-s6-container-supervision` |
| **Finance &amp; Business** | 8 | `dcf-model`, `3-statement-model`, `comps-analysis`, `lbo-model`, `merger-model`, `excel-author` |
| **Agentic AI** | 7 | `ethos-explore`, `ethos-orchestrate`, `ethos-write`, `advanced-delegation`, `mcp-serve` |
| **Research &amp; Strategy** | 7 | `arxiv`, `competitor-news-monitor`, `duckduckgo-search`, `darwinian-evolver`, `indonesian-tech-editorial` |
| **Security &amp; Review** | 6 | `hermes-security`, `adversarial-ux-test`, `blocked-page-recovery`, `domain-intel`, `hermes-jailbreak-kernel` |
| **Memory &amp; Docs** | 6 | `hermes-memory-wiki`, `obsidian`, `google-workspace`, `email-inbox-triage`, `live-dashboard` |

<details>
<summary><strong>Importing a custom <code>SKILL.md</code> (click to view format)</strong></summary>

Open **Skills** from the sidebar and click **Import `SKILL.md`**. Paste a GitHub blob URL (automatically converted to `raw.githubusercontent.com`) or paste Markdown directly:

```markdown
---
name: api-contract-reviewer
description: Reviews REST API payloads for backward compatibility and edge cases.
author: your-handle
category: Coding & Workflows
---

# API Contract Reviewer

1. Check request and response schemas for breaking changes.
2. Flag missing validation, pagination limits, or ambiguous error codes.
3. Propose additive, backward-compatible revisions with concrete JSON examples.
```

</details>

---

<h2 id="quick-start">Quick Start</h2>

### Prerequisites

- **Node.js 18+** (Node.js 22 recommended)
- **npm** (included with Node.js)

### Run Locally

```bash
# 1. Clone the repository
git clone https://github.com/UDIN-K/nuvra.git
cd nuvra

# 2. Install dependencies
npm install

# 3. (Optional) Copy environment template for pre-filled endpoints
cp .env.example .env

# 4. Start the dev server on http://localhost:3000
npm run dev
```

Open `http://localhost:3000` — Nuvra Studio starts immediately in **Preview Mode** so you can send prompts, test skills, inspect reasoning traces, preview HTML/SVG artifacts, and try the Demo account without configuring any server.

### Scripts &amp; Testing

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite development server at `http://0.0.0.0:3000` |
| `npm run build` | Build production static bundle into `dist/` |
| `npm run preview` | Preview the production `dist/` bundle locally |
| `npm run lint` | Run TypeScript type-checking (`tsc --noEmit`) |
| `npx tsx --test src/utils/*.test.ts src/services/*.test.ts` | Run the unit tests (parsers, documents, skills, Appwrite &amp; cPanel clients) |

---

## Environment Variables

All frontend variables are optional — you can also configure endpoints at runtime inside the **Appwrite Connection** and **Account → cPanel Sync** modals.

| Variable | Scope | Required | Description |
| --- | --- | :---: | --- |
| `VITE_APPWRITE_FUNCTION_URL` | Frontend (build-time) | No | Direct Appwrite Function domain URL (e.g. `https://xxx.appwrite.global`). |
| `VITE_APPWRITE_ENDPOINT` | Frontend (build-time) | No | Appwrite API endpoint (defaults to `https://cloud.appwrite.io/v1`). |
| `VITE_APPWRITE_PROJECT_ID` | Frontend (build-time) | No | Appwrite Project ID (used with Execution API mode). |
| `VITE_APPWRITE_FUNCTION_ID` | Frontend (build-time) | No | Appwrite Function ID (used with Execution API mode). |
| `VITE_CPANEL_API_URL` | Frontend (build-time) | No | Base URL of your optional cPanel PHP sync API (e.g. `https://api.yourdomain.com`). |
| `NVIDIA_API_KEY` | Appwrite Function only | Yes *(live)* | NVIDIA NIM API key from [build.nvidia.com](https://build.nvidia.com). Never expose to the browser. |
| `ALLOWED_ORIGIN` | Appwrite Function only | Recommended | Comma-separated allowed frontend origins for CORS (avoid `*` in production). |
| `PROXY_SECRET` | Appwrite Function only | No | Optional shared secret enforced via the `X-Proxy-Secret` request header. |

---

<h2 id="deployment">Deployment</h2>

<details>
<summary><strong>1. Deploy the Static Frontend (Appwrite Sites / Vercel / Cloudflare / cPanel)</strong></summary>

1. Optionally set your `VITE_*` build-time variables.
2. Run `npm run build` — outputs static assets to `dist/`.
3. Upload or point your static host's publish directory to `dist/`.

</details>

<details>
<summary><strong>2. Deploy the Appwrite NVIDIA NIM Proxy (<code>backend/appwrite-function</code>)</strong></summary>

1. In Appwrite Console, create a new **Node.js 18 / 20 / 22** Function.
2. Point the root directory to `backend/appwrite-function`, set entrypoint to `src/main.js`, and leave the build command empty (zero external dependencies).
3. Add environment variables under **Settings → Variables**:
   - `NVIDIA_API_KEY` = your key from `build.nvidia.com`
   - `ALLOWED_ORIGIN` = your deployed frontend origin (comma-separated supported)
   - `PROXY_SECRET` *(optional)*
4. Set **Execute access** to `Any` for direct browser calls (guarded by `ALLOWED_ORIGIN`).
5. Copy the Function Domain URL into Nuvra Studio's **Appwrite Connection** modal, click **Test**, and **Sync Models**.

> Full Indonesian walkthrough: [`backend/appwrite-function/README.md`](./backend/appwrite-function/README.md)

</details>

<details>
<summary><strong>3. Deploy the Optional cPanel PHP + MySQL Sync API (<code>backend/cpanel-php-api</code>)</strong></summary>

Designed for standard shared hosting with **no SSH required** (PHP 8.1+ with `pdo_mysql`, `fileinfo`, and `mbstring`).

1. Create a MySQL database &amp; user in cPanel and import [`backend/cpanel-php-api/schema.sql`](./backend/cpanel-php-api/schema.sql) via phpMyAdmin.
2. Create an API subdomain (e.g. `api.yourdomain.com`) with SSL enabled and upload the contents of `backend/cpanel-php-api/` to its document root.
3. Copy `config.example.php` to `config.php` and fill in `db_name`, `db_user`, `db_pass`, and `allowed_origins`.
4. Verify `GET https://api.yourdomain.com/health` returns `{"ok":true,"service":"nuvra-cpanel-php-api"}`.
5. Enter the URL in Nuvra Studio under **Account → cPanel Sync** (or set `VITE_CPANEL_API_URL`).

> Full Indonesian walkthrough: [`backend/cpanel-php-api/README.md`](./backend/cpanel-php-api/README.md)

</details>

---

<h2 id="api-reference">API Reference (Optional cPanel Sync)</h2>

<details>
<summary><strong>View all 13 REST endpoints</strong></summary>

| Method | Endpoint | Auth | Description |
| --- | --- | :---: | --- |
| `GET` | `/health` | Public | Health check (`{ ok: true, service }`) |
| `POST` | `/auth/register` | Public | Register a new account and return a bearer token |
| `POST` | `/auth/login` | Public | Authenticate and issue a session token |
| `POST` | `/auth/logout` | Bearer | Revoke the active session token |
| `GET` | `/auth/me` | Bearer | Fetch current authenticated user |
| `PUT` | `/auth/profile` | Bearer | Update display name and hex avatar color |
| `PUT` | `/auth/password` | Bearer | Rotate password (verifies current password) |
| `GET` | `/sync/state` | Bearer | Pull latest synced workspace snapshot |
| `PUT` | `/sync/state` | Bearer | Save merged workspace snapshot (chats, prompts, skills) |
| `GET` | `/uploads` | Bearer | List uploaded files for the current user |
| `POST` | `/uploads` | Bearer | Upload a file (`multipart/form-data`, field `file`) |
| `GET` / `DELETE` | `/uploads/{id}` | Bearer | Download or delete an owned upload |

</details>

---

## Project Structure

```text
nuvra/
├── backend/
│   ├── appwrite-function/          # Zero-dep Node.js Appwrite Function proxy for NVIDIA NIM
│   │   ├── src/main.js
│   │   ├── package.json
│   │   └── README.md
│   └── cpanel-php-api/             # Optional PHP 8.1+ PDO / MySQL auth, sync & upload API
│       ├── index.php
│       ├── schema.sql
│       ├── config.example.php
│       ├── .htaccess
│       ├── uploads/.htaccess       # Blocks direct script execution in uploads/
│       └── README.md
├── docs/
│   └── banner.svg                  # README hero banner
├── src/
│   ├── components/                 # Sidebar, ChatComposer, MessageItem, ArtifactPanel, Modals
│   ├── data/
│   │   ├── models.ts               # Curated NVIDIA NIM models, modes, effort & prompt templates
│   │   ├── hermesSkills.ts         # Hermes Skills registry (67 skills, 6 pre-installed)
│   │   └── skills/                 # Modular skill catalogs across 8 categories
│   ├── services/                   # appwriteClient, cpanelSyncClient (+ unit tests)
│   ├── types/                      # Shared TypeScript interfaces
│   ├── utils/                      # chatStorage, messageParser, skillParser (+ unit tests)
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
├── .env.example
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## Security Highlights

- **Strict secret boundary** — `NVIDIA_API_KEY` stays strictly inside Appwrite Function environment variables; `config.php` and `.env*` are gitignored.
- **CORS &amp; proxy hardening** — The Appwrite proxy enforces `ALLOWED_ORIGIN` and optional `X-Proxy-Secret`; the cPanel API uses an explicit origin allowlist (never `*` on authenticated endpoints).
- **Sandboxed artifact rendering** — Previewed HTML/SVG artifacts render inside an isolated `iframe` with `sandbox="allow-scripts"` (no `allow-same-origin`).
- **Hardened PHP backend** — Non-emulated PDO prepared statements, `bcrypt` password hashing, `random_bytes(32)` tokens stored as SHA-256 hashes, extension + `finfo` MIME validation, `realpath` traversal checks, and `uploads/.htaccess` protection.

---

## Roadmap

- [ ] Native SSE token streaming inside the bundled `backend/appwrite-function` proxy (the frontend SSE parser is already built in)
- [ ] Optional `X-Proxy-Secret` header input and vision payload forwarding for image attachments
- [ ] Additional OpenAI-compatible provider presets alongside NVIDIA NIM
- [ ] Conversation folders / tags and JSON workspace import/export
- [ ] Full UI internationalization (English / Bahasa Indonesia toggle)

---

<h2 id="contributing">Contributing</h2>

Contributions, bug reports, and new `SKILL.md` submissions are welcome!

1. Fork the repository and create a feature branch (`git checkout -b feat/your-feature`).
2. Keep changes focused and verify locally:
   ```bash
   npm run lint
   npm run build
   npx tsx --test src/utils/*.test.ts src/services/*.test.ts
   ```
3. Open a Pull Request describing the change and why it helps.

## License

Released under the [Apache License 2.0](./LICENSE) — see [NOTICE](./NOTICE) for required attribution details. Third-party skill references remain credited to their respective authors and ecosystems (such as Hermes Agent and NVIDIA) and are subject to their original upstream licenses.

---

<div align="center">
  Built by <a href="https://github.com/UDIN-K"><strong>@UDIN-K</strong></a> &nbsp;&middot;&nbsp; If Nuvra Studio is useful to you, consider dropping a <strong>&#11088;</strong> on GitHub.<br /><br />
  <a href="#top"><sub>Back to top &uarr;</sub></a>
</div>
