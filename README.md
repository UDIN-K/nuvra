<div align="center">

<img src="./docs/banner.svg" alt="Nuvra Studio — Open-Source AI Workspace for Appwrite & NVIDIA NIM" width="100%" />

<br />
<br />

[![React 19](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite 8](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Appwrite](https://img.shields.io/badge/Proxy-Appwrite_Functions-FD366E?style=flat-square&logo=appwrite&logoColor=white)](https://appwrite.io/)
[![PWA Ready](https://img.shields.io/badge/PWA-Installable-0F172A?style=flat-square&logo=pwa&logoColor=white)](./vite.config.ts)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-10B981?style=flat-square)](./LICENSE)

**An editorial-grade, self-hostable AI workspace powered by NVIDIA NIM (or any OpenAI-compatible API), Appwrite Functions, free autonomous web search, live split-pane artifacts, interactive study flashcards, and per-user multi-key failover.**

[Preview](#-workspace-preview) · [Features](#-key-features) · [Architecture](#-architecture--request-flow) · [Quick Start](#-option-1-try-locally-in-2-minutes-preview-mode) · [Deploy](#-choose-your-setup-path) · [Security](#-security--privacy-model) · [Contributing](#-contributing) · [License](#-license--attribution)

</div>

---

## 👀 Workspace Preview

### Light Mode — Split-Pane Chat, Study Flashcards, Interactive Questions & Live Artifacts
<img src="./docs/preview-workspace.svg" alt="Nuvra Studio Light Mode Workspace — Chat thread with DuckDuckGo web search, interactive flashcards, clickable question prompts, and live HTML artifact preview" width="100%" />

### Dark Mode — Reasoning Traces, Quick Prompt Picker, Mermaid Diagrams & Multi-Key Vault
<img src="./docs/preview-features.svg" alt="Nuvra Studio Dark Mode & Account Vault — Reasoning trace, Quick Prompt Picker popover, Mermaid flowchart preview, and per-user rotating NVIDIA NIM API keys" width="100%" />

---

## ✨ Why Nuvra Studio?

Most self-hosted AI web apps either expose upstream API keys inside the browser bundle, require heavy container orchestration just to chat, or lock rich outputs behind plain text walls.

**Nuvra Studio** keeps deployment lightweight while maintaining clean server-side boundaries:

1. **Zero Bundled Secrets**: The frontend compiles to static files (`dist/`). Upstream API keys are never embedded in client HTML or JavaScript.
2. **Flexible Key Ownership**: Configure a single fallback key on your Appwrite Function **or** let each signed-in user store an encrypted pool of personal keys (`nvapi-...`) with automatic rotation on `401 / 403 / 429`.
3. **Interactive Workspace Outputs**: Renders sandboxed `HTML/CSS/JS`, `React TSX/JSX`, `SVG`, `Mermaid`, `Slides`, `CSV`, interactive **Study Flashcards**, and clickable **AI Clarifying Question Cards** inline with exports to PDF, DOCX, PPTX, XLSX, CSV, PNG, and Markdown.
4. **Instant Preview Mode**: Clone and launch locally in under 2 minutes without configuring an API key or database first.

---

## 🚀 Key Features

| Capability | Details |
| :--- | :--- |
| **5 Agent Modes** | Switch between **Standard**, **Self-Improve**, **Agentic Code**, **System Architect**, and **Deep Research**. |
| **Adaptive Effort & Context Compaction** | Scale chunk budgets across **Low (`1K`)**, **Medium (`2K`)**, **High (`8K`)**, and **Max (`16K`)**. Automatically summarizes older turns (`cold-cache safe`) near context limits and supports checkpointed stream recovery. |
| **Free Autonomous Web Search (`Auto / On / Off`)** | Executes up to 3 autonomous search rounds via **DuckDuckGo + Wikipedia** through the serverless proxy—no paid search API key required. |
| **Interactive Flashcards & Question Forms** | Generates ChatGPT-style flip **Flashcards** (hint toggle, mastery progress, keyboard navigation `Space / ← → / 1-2`) and structured **Question Cards** (`single`, `multi`, or custom text) when clarifying requirements. |
| **Quick Prompt Picker & 67 Hermes Skills** | Access built-in and custom **Prompt Templates** directly from the composer alongside **67 portable `SKILL.md` skills** and a custom skill importer. |
| **Live Split-Pane Artifacts & Client Exports** | Preview `HTML`, `React TSX/JSX` (Tailwind + Lucide via Sucrese), `SVG`, `Mermaid`, `Slides`, `Document`, and `CSV`, then export directly in-browser to **PDF, Word (`.docx`), PowerPoint (`.pptx`), Excel (`.xlsx`), CSV, PNG, or Markdown**. |
| **Documents, Offline OCR & Voice Input** | Attach `PDF`, `DOCX`, `XLSX`, `PPTX`, `ZIP`, source files, and images up to **50 MB**, run offline **Tesseract.js OCR (`eng+ind`)**, or dictate prompts with Voice Input. |
| **Accounts, Profile Avatars & Multi-Key Pool** | Built-in sign-in, square-cropped **Profile Avatar** upload, optional cross-device sync over **cPanel PHP 8 + MySQL**, and per-user **NVIDIA NIM Key Rotation**. |
| **Responsive Mobile UI & Installable PWA** | Mobile-first touch sizing, light/dark themes, and full Progressive Web App manifest + service worker support. |

---

## 🧭 Architecture & Request Flow

```text
┌────────────────────────────────────────────────────────────────────────────┐
│  Browser SPA (React 19 + TypeScript + Vite 8 + Tailwind CSS 4 + PWA)       │
│  • Chat threads, Markdown/KaTeX/Mermaid, Flashcards, Question Cards        │
│  • Sandboxed Artifact Preview, Client OCR (Tesseract), DOCX/PPTX/PDF/XLSX  │
└───────────────┬──────────────────────────────────────────┬─────────────────┘
                │ HTTPS (SSE Stream / JSON)                │ HTTPS (Optional)
                ▼                                          ▼
┌──────────────────────────────────────────┐  ┌──────────────────────────────┐
│  Appwrite Function (Node.js Zero-Deps)   │  │  cPanel PHP 8 + MySQL API    │
│  backend/appwrite-function/src/main.js   │  │  backend/cpanel-php-api/     │
│  • ALLOWED_ORIGIN CORS enforcement       │  │  • Account Auth & Sessions   │
│  • Automatic multi-key failover          ├─▶│  • Profile & Avatar Storage  │
│  • DuckDuckGo + Wikipedia web search     │  │  • Encrypted User Key Vault  │
│  • SSE streaming & timeout recovery      │  │  • Chat Sync & 50MB Uploads  │
└───────────────┬──────────────────────────┘  └──────────────────────────────┘
                │ HTTPS (OpenAI-compatible /v1)
                ▼
┌──────────────────────────────────────────┐
│  NVIDIA NIM / Compatible AI Provider     │
│  integrate.api.nvidia.com/v1             │
└──────────────────────────────────────────┘
```

---

## 🛠 Choose Your Setup Path

| Goal | Time Needed | Requirements | Guide |
| :--- | :--- | :--- | :--- |
| **Explore the workspace locally** | ~2 min | Node.js 20+ | [Option 1: Local Preview](#-option-1-try-locally-in-2-minutes-preview-mode) |
| **Connect real NVIDIA NIM models** | ~5 min | Free [NVIDIA Build](https://build.nvidia.com/) + [Appwrite](https://cloud.appwrite.io/) accounts | [Option 2: NVIDIA NIM + Appwrite](#-option-2-connect-free-real-ai-nvidia-nim--appwrite) |
| **Deploy the static frontend** | ~3 min | Vercel, Netlify, Cloudflare Pages, or Appwrite Sites | [Option 3: Publish Online](#-option-3-publish-the-website-online) |
| **Enable cloud sync & user key vault** | ~10 min | Shared hosting with PHP 8+ and MySQL (cPanel) | [Option 4: Optional cPanel Cloud Sync](#-option-4-optional-cpanel-php--mysql-sync) |

---

## 💻 Option 1: Try Locally in 2 Minutes (Preview Mode)

No API keys or backend services are required to run and evaluate the UI, artifact renderer, flashcards, prompt library, and client-side document exports.

1. Verify **Node.js 20+** is installed:
   ```bash
   node -v
   ```
2. Clone the repository and start the dev server:
   ```bash
   git clone https://github.com/UDIN-K/nuvra.git
   cd nuvra
   npm install
   npm run dev
   ```
3. Open **[http://localhost:3000](http://localhost:3000)** in your browser.

---

## 🤖 Option 2: Connect Free Real AI (NVIDIA NIM + Appwrite)

Connect the zero-dependency serverless proxy in `backend/appwrite-function/` to talk to live models (`DeepSeek R1`, `Llama 3.3 70B`, `Nemotron`, `Qwen Coder`, Vision models, and synced NIM catalogs) or any OpenAI-compatible `/v1` endpoint.

### Step A — Obtain an NVIDIA NIM API Key
1. Sign in at **[build.nvidia.com](https://build.nvidia.com/)**.
2. Open any model card and click **Get API Key** (`nvapi-...`).

### Step B — Deploy the Appwrite Function Proxy
1. Create a project at **[cloud.appwrite.io](https://cloud.appwrite.io/)** (or self-hosted Appwrite).
2. Create a **Node.js (18 / 20 / 22)** function pointing to:
   - **Root directory:** `backend/appwrite-function`
   - **Entrypoint:** `src/main.js`
   - **Build command:** *(leave empty — zero external npm dependencies)*
   > Tip: Inside Nuvra Studio, open **Connections & Server** to download a ready-to-upload zip bundle.
3. Under **Settings → Execute Access**, enable **`Any`** so authorized browser origins can invoke the function.
4. Configure **Settings → Environment Variables**:

| Variable | Required | Description | Example |
| :--- | :--- | :--- | :--- |
| `ALLOWED_ORIGIN` | **Yes** | Allowed browser origin(s), comma-separated (no trailing slash) | `https://your-site.vercel.app,http://localhost:3000` |
| `NVIDIA_API_KEY` | Recommended | Default server `nvapi-...` fallback key | `nvapi-xxxxxxxx...` |
| `AUTH_API_URL` | Optional | cPanel PHP `index.php` base URL for encrypted per-user key resolution | `https://api.yourdomain.com` |
| `AUTH_BRIDGE_SECRET` | Optional | Shared secret sent via `X-Bridge-Secret` when resolving user keys | `your-random-bridge-secret` |
| `ALLOW_CLIENT_API_KEY` | Optional | Accept `X-Upstream-Api-Key` header from local accounts (`true` by default) | `true` |
| `REQUIRE_USER_API_KEY` | Optional | Set `true` to disable server fallback and require user-supplied keys | `false` |
| `UPSTREAM_BASE_URL` | Optional | Custom OpenAI-compatible `/v1` base URL (default: NVIDIA NIM) | `https://integrate.api.nvidia.com/v1` |
| `UPSTREAM_API_KEY` | Optional | Default API key when using a custom `UPSTREAM_BASE_URL` | `sk-...` |
| `UPSTREAM_TIMEOUT_MS` | Optional | Idle/first-byte upstream timeout in ms (`5000`–`600000`, default `90000`) | `120000` |
| `PROXY_SECRET` | Optional | Optional shared header (`X-Proxy-Secret`) required from browser requests | `your-proxy-token` |

### Step C — Connect Frontend to the Proxy
- **Runtime UI:** Open **Connections & Server** in the sidebar, paste your Appwrite Function Domain URL (`https://...appwrite.global`), and click **Test & Save**.
- **Build-Time `.env`:** Copy `.env.example` to `.env` and configure:
  ```env
  VITE_APPWRITE_FUNCTION_URL=https://your-function-domain.appwrite.global
  VITE_CPANEL_API_URL=https://api.yourdomain.com
  ```

---

## 🌍 Option 3: Publish the Website Online

Nuvra Studio compiles to a static SPA inside `dist/`:

- **Vercel / Netlify / Cloudflare Pages**
  - **Build Command:** `npm run build`
  - **Output Directory:** `dist`
  - **Node Version:** `20+`
  - Set `VITE_APPWRITE_FUNCTION_URL` (and optionally `VITE_CPANEL_API_URL`) in project environment settings, then add your deployed origin to `ALLOWED_ORIGIN` on the Appwrite Function.
- **Static / Appwrite Sites**
  - Run `npm run build` and upload `dist/`.

---

## 🗄 Option 4: Optional cPanel PHP + MySQL Sync

Add user registration/login, cropped profile avatars, cross-device chat synchronization, 50 MB file attachments, and encrypted per-user NVIDIA API key pools using standard shared hosting (zero SSH required):

1. Upload `backend/cpanel-php-api/` contents to your hosting directory (e.g., `public_html/nuvra-api/`).
2. Create a MySQL database & user with full privileges in cPanel.
3. Copy `config.example.php` to `config.php` and configure database credentials and `ALLOWED_ORIGIN`.
4. Visit `https://yourdomain.com/nuvra-api/index.php?action=health` to auto-initialize schema tables.
5. Configure `VITE_CPANEL_API_URL` (or set it in **Connections & Server**) and `AUTH_API_URL` in your Appwrite Function.

Detailed backend references:
- Appwrite Function guide: [`backend/appwrite-function/README.md`](./backend/appwrite-function/README.md)
- cPanel PHP + MySQL guide: [`backend/cpanel-php-api/README.md`](./backend/cpanel-php-api/README.md)

---

## 🔒 Security & Privacy Model

- **Static Client Boundary**: Production builds contain zero hardcoded LLM keys or database secrets.
- **Strict Origin Validation**: `ALLOWED_ORIGIN` enforces CORS allow-lists on both the Appwrite proxy and cPanel PHP API.
- **Sandboxed Artifact Execution**: User-generated `HTML` and `React TSX/JSX` previews execute inside restricted `iframe` sandboxes.
- **Protected Vision Payloads**: Image inputs are constrained to base64 data URIs (`PNG`, `JPEG`, `WEBP`, `GIF`, max 6 per request); external upstream image URL fetches are rejected by the proxy.
- **Transparent Local Storage**: When cloud sync is unconfigured, chats and preferences stay strictly in your browser (`localStorage`).

If you discover a security vulnerability, please open a private security advisory or report it responsibly on [GitHub Issues](https://github.com/UDIN-K/nuvra/issues) without posting live credentials.

---

## 🧯 Troubleshooting & FAQ

<details>
<summary><strong>1. Why does the app show "Preview Mode"?</strong></summary>

Preview Mode activates automatically whenever no Appwrite Function URL is configured. Deploy `backend/appwrite-function/`, paste its domain URL into **Connections & Server** (or `VITE_APPWRITE_FUNCTION_URL`), and configure `NVIDIA_API_KEY` or a personal key under **Account Settings**.
</details>

<details>
<summary><strong>2. I get CORS or 403 errors from Appwrite</strong></summary>

1. Verify `ALLOWED_ORIGIN` in Appwrite Function **Environment Variables** matches your exact origin without a trailing slash (e.g., `https://nuvra.vercel.app`).
2. Verify **Execute Access** includes `Any`.
</details>

<details>
<summary><strong>3. What happens if an NVIDIA key hits rate limit (429) or expires (401)?</strong></summary>

When multiple keys are saved in your **API Key Pool**, the proxy rotates through standby keys automatically during failover before falling back to `NVIDIA_API_KEY` (unless `REQUIRE_USER_API_KEY=true`).
</details>

<details>
<summary><strong>4. Does Web Search require a paid search API key?</strong></summary>

No. Web Search uses DuckDuckGo and Wikipedia server-side inside the Appwrite Function at zero cost. Leave **Web · Auto** enabled so searches run only when fresh facts are needed.
</details>

---

## 📁 Project Structure

```text
├── src/
│   ├── components/
│   │   ├── AccountModal.tsx         # Profile, avatar crop/upload, cloud sync & multi-key pool
│   │   ├── AppwriteModal.tsx        # Proxy & cPanel URL configuration + Function zip export
│   │   ├── ArtifactPanel.tsx        # Split-pane live preview (HTML/TSX/SVG/Mermaid/Slides/Docs/CSV)
│   │   ├── ChatComposer.tsx         # Agent modes, effort levels, Prompt Picker, Web Auto, OCR, Voice
│   │   ├── FlashcardDeckPreview.tsx # Interactive study flashcards with mastery tracking
│   │   ├── MarkdownRenderer.tsx     # Syntax-highlighted code, KaTeX math & responsive tables
│   │   ├── MessageItem.tsx          # Web sources, reasoning traces & checkpoint stream recovery
│   │   ├── PromptLibraryModal.tsx   # Built-in and custom prompt templates
│   │   ├── QuestionPromptCard.tsx   # AI-generated single/multi/text clarifying question forms
│   │   └── SkillLibraryModal.tsx    # 67 Hermes Skills + SKILL.md importer
│   ├── data/
│   │   ├── models.ts                # NVIDIA NIM catalog, agent modes, effort budgets & templates
│   │   └── hermesSkills.ts          # Curated Hermes Skills registry
│   ├── services/                    # Appwrite client, cPanel sync client & export helpers
│   └── utils/                       # Context compaction, web search, stream recovery, OCR & avatar crop
├── backend/
│   ├── appwrite-function/           # Zero-dependency Node.js AI proxy, web search & key failover
│   └── cpanel-php-api/              # Optional PHP 8 + MySQL auth, sync, avatar & upload backend
├── docs/                            # README SVG banner & workspace previews
└── public/                          # PWA manifest, service worker & static assets
```

---

## 🧪 Verification & Tests

Run type checks, unit tests, and the production bundle locally before opening a PR:

```bash
npm run lint
npm run build
node --check backend/appwrite-function/src/main.js
node --test backend/appwrite-function/src/main.test.mjs
npx tsx --test src/utils/*.test.ts src/services/*.test.ts
```

---

## 🤝 Contributing

Contributions of bug fixes, UI polish, new Hermes skills, and backend adapters are welcome!

1. **Fork** [`UDIN-K/nuvra`](https://github.com/UDIN-K/nuvra) and clone your fork.
2. **Create a feature branch** (`git checkout -b feat/your-improvement`).
3. **Follow project checks** — verify `npm run lint`, `npm run build`, and the test commands above pass with zero errors.
4. **Open a Pull Request** with a concise summary, reproduction steps (for bug fixes), and mobile/desktop screenshots for UI changes.

---

## 📄 License & Attribution

Licensed under the **[Apache License, Version 2.0](./LICENSE)**. See [`./NOTICE`](./NOTICE) for copyright and upstream attribution notices.
