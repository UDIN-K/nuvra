<div align="center">

<img src="./docs/banner.svg" alt="Nuvra Studio — Open-Source AI Workspace for Appwrite & NVIDIA NIM" width="100%" />

<br />
<br />

[![React 19](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite 8](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Appwrite](https://img.shields.io/badge/Backend-Appwrite_Functions-FD366E?style=flat-square&logo=appwrite&logoColor=white)](https://appwrite.io/)
[![License: MIT](https://img.shields.io/badge/License-MIT-10B981?style=flat-square)](./LICENSE)

**An editorial-grade, self-hostable AI workspace powered by NVIDIA NIM, Appwrite Functions, free autonomous web search, live split-pane artifacts, interactive study flashcards, and per-user multi-key failover.**

[Workspace Preview](#-workspace-preview) · [Features](#-key-features) · [Quick Start (2 Min)](#-option-1-try-locally-in-2-minutes-preview-mode) · [Deploy Guide](#-step-by-step-deployment-guide) · [Troubleshooting](#-beginner-troubleshooting--faq)

</div>

---

## 👀 Workspace Preview

### Light Mode — Split-Pane Chat, Study Flashcards, Interactive Questions & Live Artifacts
<img src="./docs/preview-workspace.svg" alt="Nuvra Studio Light Mode Workspace — Chat thread with DuckDuckGo web search, interactive flashcards, clickable question prompts, and live HTML artifact preview" width="100%" />

### Dark Mode — Reasoning Traces, Quick Prompt Picker, Mermaid Diagrams & Multi-Key Vault
<img src="./docs/preview-features.svg" alt="Nuvra Studio Dark Mode & Account Vault — DeepSeek reasoning trace, Quick Prompt Picker popover, Mermaid flowchart preview, and per-user rotating NVIDIA NIM API keys" width="100%" />

---

## ✨ Why Nuvra Studio?

Most open-source AI chat apps either expose your API keys in the browser bundle, force you into complex Docker/Postgres stacks, or treat every response as a plain wall of text.

**Nuvra Studio** separates what should stay simple from what must stay secure:

1. **Zero Secret Leaks**: The frontend builds into plain static files (`dist/`). No NVIDIA API keys are baked into client JS/HTML.
2. **Flexible Key Ownership**: Use one server key in your Appwrite Function **or** let each logged-in user store their own pool of `nvapi-...` keys with automatic failover (`401 / 403 / 429`).
3. **Interactive Outputs, Not Plain Walls of Text**: Renders live `HTML/CSS/JS`, `React TSX/JSX`, `SVG`, `Mermaid`, `Slides`, `CSV`, interactive **Study Flashcards**, and **Clickable Clarifying Question Forms** directly inside the workspace.
4. **Works Immediately Out of the Box**: Clone and run in 2 minutes using built-in Preview Mode, then plug in Appwrite Functions + NVIDIA NIM when you are ready for live AI.

---

## 🚀 Key Features

| Capability | What It Does For You |
| :--- | :--- |
| **5 AI Agent Modes** | Switch anytime between **Standard**, **Self-Improve** (self-critique before answering), **Agentic Code**, **System Architect**, and **Deep Research**. |
| **4 Effort Levels + Auto Compaction** | Scale from **Low** (`1K`) and **Medium** (`2K`) up to **High** (`8K`) and **Max** (`16K` chunks). Automatically compacts older conversation turns when nearing model context limits (`cold-cache safe`) and resumes interrupted streams. |
| **Free Autonomous Web Search (`Auto / On / Off`)** | Runs client-free up to 3 autonomous search rounds via **DuckDuckGo + Wikipedia** (`Auto` mode searches automatically only when current internet facts are needed — no paid search API required). |
| **Interactive Flashcards & AI Question Forms** | Automatically creates ChatGPT-style flip **Flashcards** (hint toggle, mastery progress bar, keyboard shortcuts `Space / ← → / 1-2`) and clickable **Multi-Question Forms** (`single`, `multi`, or custom text) when clarifying your goals. |
| **Quick Prompt Picker & 67 Hermes Skills** | Access built-in + custom **Prompt Templates** (plus *"Minta AI Klarifikasi Dulu"*) directly from the composer **Prompt** button, alongside **67 portable `SKILL.md` skills** for coding, docs, ops, and research. |
| **Live Split-Pane Artifacts & Browser Exports** | Live preview `HTML`, `React TSX/JSX` (with Tailwind & Lucide), `SVG`, `Mermaid`, `Slides`, `Document`, and `CSV`. Export straight from your browser to **PDF, Word (`.docx`), PowerPoint (`.pptx`), Excel (`.xlsx`), CSV, PNG, or Markdown**. |
| **Documents, OCR & Voice Input** | Drag-and-drop `PDF`, `DOCX`, `XLSX`, `PPTX`, `ZIP`, code files, and images up to **50 MB**. Extract text from screenshots offline with **Tesseract OCR (`eng+ind`)** or dictate via Voice Input. |
| **Per-User Accounts, Profile Photo & Multi-Key Pool** | Built-in sign-in, crop/upload **Profile Avatar**, cross-device chat sync via optional **cPanel PHP + MySQL** backend (zero SSH needed), and per-user **NVIDIA NIM Multi-Key Pool** with automatic key rotation. |
| **PWA Installable + Light/Dark Theme** | Install directly on Android, iOS, macOS, or Windows as a standalone app with custom Light and Dark themes. |

---

## 🛠 Choose Your Setup Path

Pick the option that fits what you want to do right now:

| Goal | Time Needed | What You Need | Go To |
| :--- | :--- | :--- | :--- |
| **Just explore the UI on your laptop** | ~2 minutes | Node.js 20+ | [Option 1: Local Preview](#-option-1-try-locally-in-2-minutes-preview-mode) |
| **Use real free NVIDIA AI models** | ~5 minutes | Free accounts at [NVIDIA Build](https://build.nvidia.com/) + [Appwrite](https://cloud.appwrite.io/) | [Option 2: Connect Free AI](#-option-2-connect-free-real-ai-nvidia-nim--appwrite) |
| **Publish your website online for free** | ~3 minutes | Vercel / Netlify / Cloudflare / Appwrite Sites | [Option 3: Publish Online](#-option-3-publish-the-website-online) |
| **Sync user accounts, avatars & multi-keys in MySQL** | ~10 minutes | Standard cPanel shared hosting (PHP + MySQL) | [Option 4: Optional cPanel Cloud Sync](#-option-4-optional-cpanel-php--mysql-sync) |

---

## 💻 Option 1: Try Locally in 2 Minutes (Preview Mode)

You do **not** need an API key or backend server just to test the interface, artifacts, flashcards, or exports.

### 1. Make sure Node.js 20+ is installed
Check your version in Terminal / Command Prompt:
```bash
node -v
```
If you don't have Node.js yet, download the LTS version from [nodejs.org](https://nodejs.org/).

### 2. Download & start the app
```bash
git clone https://github.com/your-org/nuvra-studio.git
cd nuvra-studio
npm install
npm run dev
```

### 3. Open in your browser
Visit **[http://localhost:3000](http://localhost:3000)**.
The workspace opens immediately in **Preview Mode** — try generating starter prompts, flipping flashcards, exporting documents, or uploading files.

---

## 🤖 Option 2: Connect Free Real AI (NVIDIA NIM + Appwrite)

To chat with real models (`Llama 3.3 70B`, `DeepSeek R1`, `Nemotron Super 49B`, `Qwen 2.5 Coder 32B`, `Llama 3.2 90B Vision`, plus dynamic NIM catalog sync), connect the lightweight proxy inside `backend/appwrite-function/`.

### Step A — Get a Free NVIDIA NIM API Key
1. Sign up or log in at **[build.nvidia.com](https://build.nvidia.com/)**.
2. Open any model card and click **Get API Key**.
3. Copy your key (it starts with `nvapi-...`). You can create multiple keys later if you want automatic failover inside your user account!

### Step B — Deploy the Appwrite Function Proxy (Zero External Dependencies)
1. Create a free project at **[cloud.appwrite.io](https://cloud.appwrite.io/)** (or your self-hosted Appwrite).
2. Go to **Functions → Create Function** and choose **Node.js (18, 20, or 22)**.
3. Upload the **`backend/appwrite-function/`** folder (or connect GitHub with root directory `backend/appwrite-function` and entrypoint `src/main.js`).
   > 💡 **Shortcut inside Nuvra Studio:** You can also open **Connections & Server** in the web app and click **Download Function Bundle** to get a ready-to-upload zip!
4. Under **Settings → Permissions / Execute Access**, add **`Any`** so browser requests from your website are allowed to reach the proxy.
5. Under **Settings → Environment Variables**, add:

| Variable | Required? | What To Put | Example |
| :--- | :--- | :--- | :--- |
| `ALLOWED_ORIGIN` | **Yes** | Your website URL (comma-separated if multiple) | `https://your-site.vercel.app,http://localhost:3000` |
| `NVIDIA_API_KEY` | Recommended | Your fallback server `nvapi-...` key (optional if every logged-in user enters their own keys in Account settings) | `nvapi-xxxxxxxx...` |
| `CPANEL_API_URL` | Optional | Your cPanel `index.php` URL if using per-user NVIDIA key vault & account sync | `https://api.yourdomain.com/index.php` |
| `APPWRITE_FUNCTION_API_KEY` | Optional | Static Appwrite key **only** if deploying to Appwrite Sites where your frontend sets `VITE_APPWRITE_FUNCTION_KEY` | `your-random-token` |

6. Copy your Appwrite Function **Domain / Execution URL** (for example `https://67abc123.appwrite.global`).

### Step C — Link the URL to Nuvra Studio
You have two ways (pick whichever is easier):
- **Easiest (In Browser):** Open Nuvra Studio → click **Connections & Server** in the bottom-left sidebar → paste your Appwrite Function URL → click **Test & Save**.
- **For Production Builds (`.env`):** Copy `.env.example` to `.env` in the project root and set:
  ```env
  VITE_APPWRITE_FUNCTION_URL=https://your-function-domain.appwrite.global
  ```

---

## 🌍 Option 3: Publish the Website Online

Since Nuvra Studio builds into pure static files (`dist/`), you can host it anywhere for free:

### Vercel / Netlify / Cloudflare Pages
1. Import this repository into Vercel, Netlify, or Cloudflare Pages.
2. Use these exact build settings:
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **Node Version:** `20` or higher
3. Add **`VITE_APPWRITE_FUNCTION_URL`** in the hosting dashboard's **Environment Variables** section.
4. Make sure your published URL (e.g. `https://my-nuvra.vercel.app`) is listed in your Appwrite Function's **`ALLOWED_ORIGIN`** variable!

### Appwrite Sites / Static Hosting
Run locally:
```bash
npm run build
```
Upload the generated `dist/` folder to Appwrite Sites, GitHub Pages, or any static host.

---

## 🗄 Option 4: Optional cPanel PHP + MySQL Sync

Want users to **register/log in**, **upload & crop profile photos**, **sync chats across laptop & phone**, store up to **50 MB file attachments**, and save their **own pool of NVIDIA API keys** in a MySQL database without touching a VPS or SSH?

1. Upload everything inside **`backend/cpanel-php-api/`** to a folder on your cPanel hosting (e.g. `public_html/nuvra-api/`).
2. In cPanel → **MySQL Databases**, create one database + user with **All Privileges**.
3. Copy `config.example.php` to `config.php` inside that folder and fill in your `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS`, and `ALLOWED_ORIGIN`.
4. Open `https://yourdomain.com/nuvra-api/index.php?action=health` in your browser — it automatically initializes the database tables safely on first run!
5. Add that URL inside Nuvra Studio (**Connections & Server → cPanel Sync URL**) or via `VITE_CPANEL_API_URL` in `.env`, and set `CPANEL_API_URL` in your Appwrite Function so the backend proxy can fetch each logged-in user's rotating NVIDIA keys securely.

👉 Full zero-SSH PHP walkthrough: [`backend/cpanel-php-api/README.md`](./backend/cpanel-php-api/README.md)
👉 Full Appwrite Function documentation: [`backend/appwrite-function/README.md`](./backend/appwrite-function/README.md)

---

## 🧯 Beginner Troubleshooting & FAQ

<details>
<summary><strong>1. The app says "Preview Mode" — why isn't it calling real NVIDIA models yet?</strong></summary>

Preview Mode appears when `VITE_APPWRITE_FUNCTION_URL` (or the URL in **Connections & Server**) is empty. Deploy `backend/appwrite-function/` once, paste its URL into **Connections & Server**, and make sure you either set `NVIDIA_API_KEY` on the Appwrite Function or added your personal `nvapi-...` key in **Account Settings**.
</details>

<details>
<summary><strong>2. I see a CORS error or 403 Forbidden from Appwrite</strong></summary>

Check two things in your Appwrite Console:
1. Under **Function Settings → Environment Variables**, confirm `ALLOWED_ORIGIN` matches your exact browser origin (no trailing slash, e.g. `https://myapp.vercel.app`).
2. Under **Function Settings → Execute Access**, confirm **`Any`** is enabled.
</details>

<details>
<summary><strong>3. What happens when an NVIDIA key hits rate limit (429) or expires (401)?</strong></summary>

If you added multiple keys inside **Account → NVIDIA API Key Pool**, Nuvra Studio automatically rotates to the next standby key during the request—even mid-failover—without forcing you to retype your prompt.
</details>

<details>
<summary><strong>4. Does Web Search cost money or need a Google/Bing API key?</strong></summary>

No. Web Search uses **DuckDuckGo + Wikipedia** through the Appwrite proxy completely free of charge. Leave **Web · Auto** enabled so the AI only searches the internet when fresh facts are actually needed.
</details>

<details>
<summary><strong>5. Can I install Nuvra Studio on my phone or desktop like a real app?</strong></summary>

Yes! Open your deployed site in Chrome, Edge, or Safari and tap **Install App** (or **Add to Home Screen** on iOS). Nuvra Studio includes a full PWA manifest and service worker.
</details>

---

## 📁 Project Architecture

```text
├── src/
│   ├── components/
│   │   ├── ChatComposer.tsx        # Modes, Effort, Quick Prompt Picker, Web Auto, OCR, Voice, Attachments
│   │   ├── MessageItem.tsx         # Collapsible Web Sources, Reasoning Traces, Stream Recovery UI
│   │   ├── FlashcardDeckPreview.tsx# Interactive ChatGPT-style study flashcards with mastery tracking
│   │   ├── QuestionPromptCard.tsx  # Interactive single/multi/text clarifying forms sent by AI
│   │   ├── ArtifactPanel.tsx       # Split-pane live preview (HTML/TSX/SVG/Mermaid/Slides/Docs/CSV)
│   │   ├── AccountModal.tsx        # User profile, avatar crop/upload, & Multi-Key NVIDIA Vault
│   │   ├── SkillLibraryModal.tsx   # 67 Hermes Skills + SKILL.md importer
│   │   └── PromptLibraryModal.tsx  # Built-in & custom prompt templates manager
│   ├── data/
│   │   ├── models.ts               # NVIDIA NIM models, Effort/Mode definitions, Prompt Templates
│   │   └── hermesSkills.ts         # 67 curated Hermes Skills
│   ├── services/                   # Appwrite proxy client, cPanel PHP sync client, client exports
│   └── utils/                      # Context compaction, web search, stream recovery, OCR, avatar crop
├── backend/
│   ├── appwrite-function/          # Zero-dependency Node.js proxy + DDG/Wikipedia search + key failover
│   └── cpanel-php-api/             # Optional PHP 8 + MySQL auth, sync, avatar & 50MB attachment backend
├── docs/                           # README banner and workspace showcase SVGs
└── public/                         # PWA manifest, service worker & static assets
```

---

## 🧪 Verification & Tests

Run type checks, unit tests, and the production build anytime:

```bash
npm run lint
npm run build
node --check backend/appwrite-function/src/main.js
node --test backend/appwrite-function/src/main.test.mjs
npx tsx --test src/utils/*.test.ts src/services/*.test.ts
```

---

## 📄 License

Released under the [MIT License](./LICENSE).
