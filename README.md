<div align="center">

<a href="https://github.com/UDIN-K/nuvra">
  <img src="./docs/banner.svg" alt="Nuvra Studio — Open-Source AI Workspace for Appwrite & NVIDIA NIM" width="100%" />
</a>

<br />
<br />

<h1>Nuvra Studio</h1>

<p>
  <strong>Self-hostable, zero-secret AI workspace powered by NVIDIA NIM, Appwrite Functions, autonomous web search, sandboxed live artifacts, interactive study flashcards, and per-user multi-key failover.</strong>
</p>

<p>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-10B981?style=flat-square" alt="License: MIT" /></a>
  <a href="https://github.com/UDIN-K/nuvra/stargazers"><img src="https://img.shields.io/github/stars/UDIN-K/nuvra?style=flat-square&color=18181B&labelColor=27272A" alt="GitHub Stars" /></a>
  <a href="https://github.com/UDIN-K/nuvra/issues"><img src="https://img.shields.io/github/issues/UDIN-K/nuvra?style=flat-square&color=059669&labelColor=27272A" alt="GitHub Issues" /></a>
  <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white" alt="React 19" /></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" /></a>
  <a href="https://vite.dev/"><img src="https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 8" /></a>
  <a href="https://tailwindcss.com/"><img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" /></a>
  <a href="https://appwrite.io/"><img src="https://img.shields.io/badge/Proxy-Appwrite_Functions-FD366E?style=flat-square&logo=appwrite&logoColor=white" alt="Appwrite Functions" /></a>
  <a href="./vite.config.ts"><img src="https://img.shields.io/badge/PWA-Installable-0F172A?style=flat-square&logo=pwa&logoColor=white" alt="PWA Ready" /></a>
</p>

<p>
  <a href="#workspace-preview">Preview</a> ·
  <a href="#capabilities">Capabilities</a> ·
  <a href="#architecture--key-routing">Architecture</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#deployment-guides">Deployment</a> ·
  <a href="#proxy-api-reference">Proxy API</a> ·
  <a href="#security-model">Security</a> ·
  <a href="#contributing">Contributing</a> ·
  <a href="#license">License</a>
</p>

</div>

---

## Overview

Most open-source AI interfaces force a trade-off between security and simplicity: either upstream API keys are bundled directly into client-side JavaScript, or deploying a single chat workspace requires Docker Compose, Redis, and a dedicated VPS.

**Nuvra Studio** separates static presentation from trusted execution:

- **Zero Client Secrets** — Compiles to a pure static SPA (`dist/`). No upstream API keys or database credentials are embedded in browser assets.
- **Multi-Source Key Failover** — Route inference through a zero-dependency **Appwrite Node.js Function** using a server fallback key, local user headers, or an encrypted per-user key pool with automatic rotation on `401`, `403`, and `429`.
- **Interactive Workspace Outputs** — Renders sandboxed live `HTML/CSS/JS`, `React TSX/JSX`, `SVG`, `Mermaid`, `Slides`, `CSV`, interactive **Study Flashcards**, and **Clarifying Question Forms** directly inside the thread, with zero-server exports to `PDF`, `DOCX`, `PPTX`, `XLSX`, `CSV`, `PNG`, and `Markdown`.
- **Instant Local Evaluation** — Clone and launch in under two minutes with built-in **Preview Mode**, then attach Appwrite Functions and NVIDIA NIM (or any OpenAI-compatible `/v1` provider) when ready for production.

---

## Workspace Preview

<table>
  <tr>
    <td align="center">
      <strong>Light Mode — Split-Pane Chat, Study Flashcards, Question Cards & Live Artifacts</strong><br /><br />
      <img src="./docs/preview-workspace.svg" alt="Nuvra Studio Light Mode Workspace — Chat thread with DuckDuckGo web search, interactive flashcards, clickable question prompts, and live HTML artifact preview" width="100%" />
    </td>
  </tr>
  <tr>
    <td align="center">
      <strong>Dark Mode — Reasoning Traces, Quick Prompt Picker, Mermaid Diagrams & Key Vault</strong><br /><br />
      <img src="./docs/preview-features.svg" alt="Nuvra Studio Dark Mode & Account Vault — Reasoning trace, Quick Prompt Picker popover, Mermaid flowchart preview, and per-user rotating NVIDIA NIM API keys" width="100%" />
    </td>
  </tr>
</table>

---

## Capabilities

### Agentic Reasoning & Autonomous Search

| Feature | Details |
| :--- | :--- |
| **5 Agent Modes** | Switch per prompt between **Standard**, **Self-Improve**, **Agentic Code**, **System Architect**, and **Deep Research**. |
| **Adaptive Effort & Context Compaction** | Adjust chunk output budgets across **Low (`1K`)**, **Medium (`2K`)**, **High (`8K`)**, and **Max (`16K`)**. Automatically compacts earlier conversation turns (`cold-cache safe`) near model context limits and resumes interrupted streams via checkpoints. |
| **Autonomous Web Search (`Auto / On / Off`)** | Performs up to 3 autonomous search rounds via **DuckDuckGo + Wikipedia** inside the serverless proxy—zero paid search API keys required. |
| **Reasoning Trace Inspection** | Captures native `reasoning_content` and `<think>` blocks cleanly inside collapsible reasoning panels with word counts. |
| **OpenAI-Compatible Catalog Sync** | Preconfigured for **NVIDIA NIM** (`DeepSeek R1`, `Llama 3.3 70B`, `Nemotron`, `Qwen Coder`, Vision models) with live catalog refresh and support for custom `/v1` endpoints (`OpenRouter`, `Groq`, `Together`, `Ollama`, `vLLM`). |

### Interactive Artifacts, Learning & Prompt Workflows

| Feature | Details |
| :--- | :--- |
| **Live Split-Pane Artifacts** | Render and iterate on `HTML/CSS/JS`, `React TSX/JSX` (compiled in-browser via Sucrase with Tailwind & Lucide), `SVG`, `Mermaid`, `Slides`, `Document`, and `CSV` inside a sandboxed preview pane. |
| **Client-Side Document Exports** | Export artifacts and tables directly from the browser to **PDF**, **Word (`.docx`)**, **PowerPoint (`.pptx`)**, **Excel (`.xlsx`)**, **CSV**, **PNG**, or **Markdown**. |
| **Interactive Flashcards** | Generate ChatGPT-style flip study cards with hint toggles, mastery progress tracking (`Still learning` / `Mastered`), shuffle/filter controls, and keyboard shortcuts (`Space`, `←`, `→`, `1`, `2`). |
| **AI Clarifying Question Cards** | Structured interactive forms (`single`, `multi`, or custom text inputs) allowing the model to clarify ambiguous goals before execution. |
| **67 Hermes Skills & Prompt Library** | Curated catalog of **67 portable `SKILL.md` workflows** with GitHub raw importer, paired with a searchable **Quick Prompt Picker** and custom template manager. |

### Multimodal Input, Accounts & Sync

| Feature | Details |
| :--- | :--- |
| **Attachments & Offline OCR** | Drag and drop `PDF`, `DOCX`, `XLSX`, `PPTX`, `ZIP`, source code files, and images; run offline **Tesseract.js OCR (`eng+ind`)** on screenshots or dictate prompts via Web Speech Voice Input. |
| **Accounts, Avatars & Cloud Sync** | Built-in sign-in, square-cropped **Profile Avatar** uploader, optional cross-device workspace sync, and up to **100 MB** attachment storage via **cPanel PHP 8 + MySQL** (zero SSH required). |
| **Mobile-First PWA** | Responsive touch-sized controls across modals, sidebar, composer, and artifact views, plus installable Progressive Web App support on desktop, iOS, and Android. |

---

## Architecture & Key Routing

```text
┌────────────────────────────────────────────────────────────────────────────┐
│  Browser SPA (React 19 · TypeScript · Vite 8 · Tailwind CSS 4 · PWA)       │
│  • Chat threads, Markdown / KaTeX / Mermaid, Flashcards, Question Forms    │
│  • Sandboxed iframe Artifacts, Client OCR (Tesseract), DOCX/PPTX/PDF/XLSX  │
└───────────────┬──────────────────────────────────────────┬─────────────────┘
                │ HTTPS (SSE Stream / JSON)                │ HTTPS (Optional)
                ▼                                          ▼
┌──────────────────────────────────────────┐  ┌──────────────────────────────┐
│  Appwrite Function (Node.js · 0 Deps)    │  │  cPanel PHP 8 + MySQL API    │
│  backend/appwrite-function/src/main.js   │  │  backend/cpanel-php-api/     │
│  • ALLOWED_ORIGIN CORS allow-list        │  │  • User Auth & Sessions      │
│  • Multi-key failover (401 / 403 / 429)  ├─▶│  • Cropped Profile Avatars   │
│  • DuckDuckGo + Wikipedia web search     │  │  • Encrypted User Key Vault  │
│  • SSE streaming & idle timeout reset    │  │  • Chat Sync & File Uploads  │
└───────────────┬──────────────────────────┘  └──────────────────────────────┘
                │ HTTPS (OpenAI-compatible /v1)
                ▼
┌──────────────────────────────────────────┐
│  NVIDIA NIM / OpenAI-Compatible API      │
│  https://integrate.api.nvidia.com/v1     │
└──────────────────────────────────────────┘
```

### Upstream API Key Resolution Priority

When handling inference requests, the Appwrite Function proxy resolves upstream API keys in deterministic order and rotates automatically upon `401`, `403`, or `429` responses:

1. **Authenticated User Vault** — Resolves encrypted personal keys from `AUTH_API_URL/auth/api-keys/resolve` (optionally authenticated with `AUTH_BRIDGE_SECRET`).
2. **Client Session Header** — Accepts `X-Upstream-Api-Key` from local workspace accounts when `ALLOW_CLIENT_API_KEY=true`.
3. **Server Default Key** — Falls back to `UPSTREAM_API_KEY` / `NVIDIA_API_KEY` unless `REQUIRE_USER_API_KEY=true`.

---

## Quick Start

Run the workspace locally in **Preview Mode** in under two minutes—no API keys or backend servers required.

### Prerequisites

- **Node.js 20+** and **npm**

### Local Development

```bash
git clone https://github.com/UDIN-K/nuvra.git
cd nuvra
npm install
npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)** to explore the workspace, interactive flashcards, prompt templates, artifact sandbox, and browser document exports.

---

## Deployment Guides

| Deployment Track | Estimated Setup | Requirements | Reference |
| :--- | :--- | :--- | :--- |
| **1. Appwrite Proxy + NVIDIA NIM** | ~5 minutes | Free [NVIDIA Build](https://build.nvidia.com/) + [Appwrite](https://cloud.appwrite.io/) accounts | [`backend/appwrite-function/README.md`](./backend/appwrite-function/README.md) |
| **2. Static Frontend Hosting** | ~3 minutes | Vercel, Netlify, Cloudflare Pages, or Appwrite Sites | [Frontend Hosting](#2-deploy-the-static-frontend) |
| **3. cPanel PHP + MySQL Sync (Optional)** | ~10 minutes | Shared hosting with PHP 8.1+ (`pdo_mysql`, `fileinfo`, `mbstring`) & MySQL | [`backend/cpanel-php-api/README.md`](./backend/cpanel-php-api/README.md) |

### 1. Deploy the Appwrite Function Proxy

1. Obtain an API key (`nvapi-...`) from **[build.nvidia.com](https://build.nvidia.com/)**.
2. In **Appwrite Console → Functions**, create a **Node.js (18 / 20 / 22)** function:
   - **Root directory:** `backend/appwrite-function`
   - **Entrypoint:** `src/main.js`
   - **Build command:** *(empty — zero external dependencies)*
   > You can also download a pre-packaged function zip directly from **Connections & Server** inside the Nuvra Studio sidebar.
3. Under **Settings → Execute Access**, grant **`Any`** so authorized origins from `ALLOWED_ORIGIN` can call the proxy.
4. Configure **Settings → Environment Variables**:

| Variable | Required | Description | Example |
| :--- | :--- | :--- | :--- |
| `ALLOWED_ORIGIN` | **Yes** | Comma-separated allowed browser origins (no trailing slash) | `https://nuvra.vercel.app,http://localhost:3000` |
| `NVIDIA_API_KEY` | Recommended | Default server `nvapi-...` fallback key | `nvapi-xxxxxxxx...` |
| `AUTH_API_URL` | Optional | Base URL of your cPanel PHP API for encrypted per-user key resolution | `https://api.yourdomain.com` |
| `AUTH_BRIDGE_SECRET` | Optional | Shared secret sent as `X-Bridge-Secret` when resolving user keys | `change-me-random-secret` |
| `ALLOW_CLIENT_API_KEY` | Optional | Accept `X-Upstream-Api-Key` header from local accounts (`true` default) | `true` |
| `REQUIRE_USER_API_KEY` | Optional | Disable server fallback and require user-supplied keys (`false` default) | `false` |
| `UPSTREAM_BASE_URL` | Optional | Custom OpenAI-compatible `/v1` endpoint (defaults to NVIDIA NIM) | `https://integrate.api.nvidia.com/v1` |
| `UPSTREAM_API_KEY` | Optional | Default key paired with a custom `UPSTREAM_BASE_URL` | `sk-...` |
| `UPSTREAM_TIMEOUT_MS` | Optional | First-byte / idle stream timeout in ms (`5000`–`600000`, default `90000`) | `120000` |
| `PROXY_SECRET` | Optional | Optional shared header (`X-Proxy-Secret`) required from clients | `change-me-proxy-secret` |
| `ALLOW_LOCAL_UPSTREAM` | Optional | Allow LAN/localhost upstreams (`Ollama` / `vLLM`) on self-hosted Appwrite | `false` |

### 2. Deploy the Static Frontend

Configure `.env` (see [`.env.example`](./.env.example)) or enter the proxy URL at runtime under **Connections & Server**:

```env
VITE_APPWRITE_FUNCTION_URL=https://your-function-domain.appwrite.global
VITE_CPANEL_API_URL=https://api.yourdomain.com
```

Deploy `npm run build` (`dist/`) to **Vercel**, **Netlify**, **Cloudflare Pages**, **GitHub Pages**, or **Appwrite Sites**, and ensure your live origin is included in `ALLOWED_ORIGIN`.

### 3. Enable Optional cPanel PHP + MySQL Cloud Sync

1. Create a MySQL database and user in cPanel and import `backend/cpanel-php-api/schema.sql` via **phpMyAdmin**.
2. Upload `backend/cpanel-php-api/` to a subdomain document root (e.g. `api.yourdomain.com`) with PHP **8.1+**.
3. Copy `config.example.php` to `config.php` and configure `db_name`, `db_user`, `db_pass`, and `allowed_origins`.
4. Verify `https://api.yourdomain.com/health` returns `{"ok":true,...}`, then wire `VITE_CPANEL_API_URL` on the frontend and `AUTH_API_URL` on your Appwrite Function.

---

## Proxy API Reference

| Component | Method & Route | Purpose |
| :--- | :--- | :--- |
| **Appwrite Proxy** | `GET /` | Health status, streaming support check, and active key routing order |
| **Appwrite Proxy** | `GET \| POST ?action=models` | Fetches live model catalog from `UPSTREAM_BASE_URL/models` |
| **Appwrite Proxy** | `GET \| POST ?action=web-search` | Multi-provider free web search (`DuckDuckGo` + `Wikipedia`) |
| **Appwrite Proxy** | `POST /` | Proxies SSE streaming (`res.sendStream`) or JSON chat completions |
| **cPanel PHP API** | `GET /health` | Readiness check and effective max upload byte limit (`100 MB` via `.user.ini`) |
| **cPanel PHP API** | Auth / Sync / Upload Routes | Account registration, sessions, workspace sync, avatars, and file uploads |

---

## Security Model

- **Static Client Isolation**: Compiled frontend assets contain zero hardcoded upstream keys or database secrets.
- **CORS Allow-List Enforcement**: `ALLOWED_ORIGIN` is validated across both the Appwrite Function and cPanel PHP API.
- **Sandboxed Artifact Execution**: Generated `HTML` and `React TSX/JSX` code renders inside isolated `iframe` sandboxes.
- **Strict Vision Input Filtering**: Image payloads are validated as base64 data URIs (`PNG`, `JPEG`, `WEBP`, `GIF`, max 6 per request); external upstream image URL fetches are rejected by the proxy.
- **Local-First Fallback**: Without a sync backend configured, conversations and preferences remain stored strictly in browser `localStorage`.

If you discover a security issue, please report it responsibly via [GitHub Issues](https://github.com/UDIN-K/nuvra/issues) without including live credentials or tokens.

---

## Troubleshooting

<details>
<summary><strong>The workspace stays in "Preview Mode" instead of calling real models</strong></summary>

Preview Mode activates when no Appwrite Function URL is configured. Deploy `backend/appwrite-function/`, enter its Function Domain URL in **Connections & Server** (or `VITE_APPWRITE_FUNCTION_URL`), and configure either `NVIDIA_API_KEY` on the function or a personal key under **Account Settings**.
</details>

<details>
<summary><strong>CORS or 403 errors when calling the Appwrite Function</strong></summary>

1. Confirm `ALLOWED_ORIGIN` in Appwrite Function **Environment Variables** matches your exact browser origin without a trailing slash (for example, `https://nuvra.vercel.app`).
2. Confirm **Execute Access** is set to **`Any`**.
</details>

<details>
<summary><strong>Rate limit (429) or expired key (401) during generation</strong></summary>

Add backup keys inside **Account → API Key Pool**. When an active key fails with `401`, `403`, or `429`, the proxy automatically rotates to the next standby key before falling back to the server key.
</details>

<details>
<summary><strong>File uploads return 413 Payload Too Large on cPanel</strong></summary>

Ensure your hosting honors `backend/cpanel-php-api/.user.ini` (`upload_max_filesize = 100M`, `post_max_size = 105M`), or raise those limits in **MultiPHP INI Editor** for your API subdomain.
</details>

---

## Project Structure

```text
├── src/
│   ├── components/
│   │   ├── AccountModal.tsx          # Profile, cropped avatar upload, cloud sync & key pool
│   │   ├── AppwriteModal.tsx         # Proxy & cPanel URL setup + Appwrite bundle download
│   │   ├── ArtifactPanel.tsx         # Live split-pane sandbox (HTML/TSX/SVG/Mermaid/Slides/CSV)
│   │   ├── ChatComposer.tsx          # Agent modes, effort selector, Prompt Picker, Web Auto, OCR, Voice
│   │   ├── FlashcardDeckPreview.tsx  # Interactive flip flashcards with mastery progress
│   │   ├── MarkdownRenderer.tsx      # Code highlighting, KaTeX math & responsive tables
│   │   ├── MessageItem.tsx           # Web sources, reasoning traces & stream recovery UI
│   │   ├── PromptLibraryModal.tsx    # Built-in and custom prompt templates
│   │   ├── QuestionPromptCard.tsx    # Interactive AI-generated single/multi/text forms
│   │   └── SkillLibraryModal.tsx     # 67 Hermes Skills browser + SKILL.md importer
│   ├── data/
│   │   ├── models.ts                 # Model catalog, modes, effort budgets & prompt templates
│   │   └── hermesSkills.ts           # Curated Hermes Agent skills registry
│   ├── services/                     # Appwrite client, cPanel sync client & export utilities
│   └── utils/                        # Context compaction, web search, stream recovery & OCR
├── backend/
│   ├── appwrite-function/            # Zero-dependency Node.js AI proxy, web search & key failover
│   └── cpanel-php-api/               # Optional PHP 8 + MySQL auth, sync, avatar & upload API
├── docs/                             # README banner and workspace showcase SVGs
└── public/                           # App icons & static assets
```

---

## Verification & Tests

Run type checking, production bundling, and unit tests before submitting changes:

```bash
npm run lint
npm run build
node --check backend/appwrite-function/src/main.js
node --test backend/appwrite-function/src/main.test.mjs
npx tsx --test src/utils/*.test.ts src/services/*.test.ts
```

---

## Contributing

Contributions covering bug fixes, UI refinements, new Hermes skills, and backend adapters are welcome:

1. **Fork** [`UDIN-K/nuvra`](https://github.com/UDIN-K/nuvra) and clone your fork.
2. **Create a branch** for your change (`git checkout -b feat/your-improvement`).
3. **Verify checks pass** (`npm run lint`, `npm run build`, and test suites above).
4. **Open a Pull Request** describing the change, motivation, and screenshots for UI updates.

### Acknowledgements

- **Inference & Catalog**: [NVIDIA NIM](https://build.nvidia.com/) and OpenAI-compatible API ecosystems
- **Serverless Proxy**: [Appwrite Functions](https://appwrite.io/)
- **Skill Registry**: Upstream Hermes Agent and NVIDIA `SKILL.md` conventions (see [`NOTICE`](./NOTICE))

---

## License

Released under the **[MIT License](./LICENSE)** — Copyright (c) 2026 **Muhammad Syafri Syamsudin Syah** ([@UDIN-K](https://github.com/UDIN-K)). See [`./NOTICE`](./NOTICE) for third-party attribution notices.
