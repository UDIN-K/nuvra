import type {
  AiModeOption,
  EffortLevelOption,
  NvidiaModel,
  PromptTemplate,
  ResponseStyle,
  StarterPrompt,
} from '../types/chat';

export const NVIDIA_MODELS: NvidiaModel[] = [
  {
    id: 'minimaxai/minimax-m3.1-flash',
    name: 'MiniMax M3.1 Flash',
    provider: 'MiniMax via NVIDIA NIM',
    contextWindow: '1M',
    description: 'Multimodal reasoning flash model — coding, agentic tasks, and image understanding at speed.',
    supportsReasoning: true,
    reasoningMode: 'toggle',
    reasoningProtocol: 'reasoning-effort',
    supportsVision: true,
    capabilitySource: 'catalog',
    speedTag: 'Fast',
  },
  {
    id: 'meta/llama-3.3-70b-instruct',
    name: 'Llama 3.3 70B',
    provider: 'Meta via NVIDIA NIM',
    contextWindow: '128K',
    description: 'Balanced general-purpose writing, coding, and multilingual assistance.',
    supportsReasoning: false,
    reasoningMode: 'none',
    reasoningProtocol: 'none',
    supportsVision: false,
    capabilitySource: 'catalog',
    speedTag: 'Fast',
  },
  {
    id: 'deepseek-ai/deepseek-r1',
    name: 'DeepSeek R1',
    provider: 'DeepSeek via NVIDIA NIM',
    contextWindow: '64K',
    description: 'Deep step-by-step reasoning with always-on thinking traces.',
    supportsReasoning: true,
    reasoningMode: 'always',
    reasoningProtocol: 'native',
    supportsVision: false,
    capabilitySource: 'catalog',
    speedTag: 'Reasoning',
  },
  {
    id: 'nvidia/llama-3.3-nemotron-super-49b-v1.5',
    name: 'Nemotron Super 49B v1.5',
    provider: 'NVIDIA',
    contextWindow: '128K',
    description: 'Hybrid NVIDIA reasoning model — toggle thinking on or off per task.',
    supportsReasoning: true,
    reasoningMode: 'toggle',
    reasoningProtocol: 'nemotron-system',
    supportsVision: false,
    capabilitySource: 'catalog',
    speedTag: 'Reasoning',
  },
  {
    id: 'nvidia/nemotron-nano-12b-v2-vl',
    name: 'Nemotron Nano 12B VL',
    provider: 'NVIDIA',
    contextWindow: '128K',
    description: 'Multimodal vision + toggleable reasoning for charts, screenshots, and documents.',
    supportsReasoning: true,
    reasoningMode: 'toggle',
    reasoningProtocol: 'slash-think',
    supportsVision: true,
    capabilitySource: 'catalog',
    speedTag: 'Vision · Reasoning',
  },
  {
    id: 'nvidia/llama-3.1-nemotron-70b-instruct',
    name: 'Nemotron 70B',
    provider: 'NVIDIA',
    contextWindow: '128K',
    description: 'NVIDIA-tuned instruction model optimized for helpfulness and clarity.',
    supportsReasoning: false,
    reasoningMode: 'none',
    reasoningProtocol: 'none',
    supportsVision: false,
    capabilitySource: 'catalog',
    speedTag: 'Balanced',
  },
  {
    id: 'qwen/qwen2.5-coder-32b-instruct',
    name: 'Qwen 2.5 Coder 32B',
    provider: 'Qwen via NVIDIA NIM',
    contextWindow: '32K',
    description: 'Focused on TypeScript, React, Python, and Appwrite backend functions.',
    supportsReasoning: false,
    reasoningMode: 'none',
    reasoningProtocol: 'none',
    supportsVision: false,
    capabilitySource: 'catalog',
    speedTag: 'Code',
  },
  {
    id: 'mistralai/mixtral-8x22b-instruct-v0.1',
    name: 'Mixtral 8x22B',
    provider: 'Mistral via NVIDIA NIM',
    contextWindow: '64K',
    description: 'Sparse MoE model suited for structured extraction and drafting.',
    supportsReasoning: false,
    reasoningMode: 'none',
    reasoningProtocol: 'none',
    supportsVision: false,
    capabilitySource: 'catalog',
    speedTag: 'MoE',
  },
  {
    id: 'meta/llama-3.2-90b-vision-instruct',
    name: 'Llama 3.2 90B Vision',
    provider: 'Meta via NVIDIA NIM',
    contextWindow: '128K',
    description: 'Multimodal model for analyzing screenshots, diagrams, UI mockups, and photos.',
    supportsReasoning: false,
    reasoningMode: 'none',
    reasoningProtocol: 'none',
    supportsVision: true,
    capabilitySource: 'catalog',
    speedTag: 'Vision',
  },
];

export const RESPONSE_STYLES: ResponseStyle[] = [
  {
    id: 'normal',
    name: 'Normal',
    description: 'Balanced clarity and natural pacing.',
    instruction: '',
  },
  {
    id: 'concise',
    name: 'Concise',
    description: 'Short, direct answers with minimal filler.',
    instruction: 'Keep responses brief, structured, and straight to the point.',
  },
  {
    id: 'explanatory',
    name: 'Explanatory',
    description: 'Detailed walkthroughs with clear examples.',
    instruction: 'Explain concepts step-by-step with practical examples and clear reasoning.',
  },
  {
    id: 'formal',
    name: 'Formal',
    description: 'Polished technical and executive tone.',
    instruction: 'Use a precise, professional, publication-ready editorial tone.',
  },
  {
    id: 'indonesian',
    name: 'Bahasa Indonesia',
    description: 'Selalu jawab dengan Bahasa Indonesia yang natural.',
    instruction: 'Always respond in natural, clear Bahasa Indonesia unless code requires English identifiers.',
  },
];

export const AI_MODES: AiModeOption[] = [
  {
    id: 'standard',
    name: 'Standard',
    shortLabel: 'Standard',
    description: 'Balanced workspace assistant for general tasks and writing.',
    instruction: '',
  },
  {
    id: 'self-improve',
    name: 'Self-Improve',
    shortLabel: 'Self-Improve',
    description: 'Drafts, critiques flaws & edge cases, then refines into a stronger final output.',
    instruction:
      'Operate in a disciplined Self-Improve loop: first formulate a candidate solution internally, then critically audit it for logical gaps, edge cases, ambiguity, and security or performance flaws, and deliver the refined final version with brief improvement notes.',
  },
  {
    id: 'agentic-code',
    name: 'Agentic Code',
    shortLabel: 'Agentic Code',
    description: 'End-to-end engineering: architecture plan, complete code, edge cases & test checks.',
    instruction:
      'Operate as an autonomous Agentic Software Engineer: break down the problem, verify interface contracts and edge cases, emit complete production-ready code without placeholders, and list concrete verification commands/tests to confirm correctness.',
  },
  {
    id: 'architect',
    name: 'System Architect',
    shortLabel: 'Architect',
    description: 'Compares tradeoffs, trust boundaries, scalability & failure recovery.',
    instruction:
      'Operate as a Principal Systems Architect: analyze requirements, trust boundaries, data flow, failure modes, and cost/latency tradeoffs before recommending a clear, actionable architecture.',
  },
  {
    id: 'research',
    name: 'Deep Research',
    shortLabel: 'Research',
    description: 'Decomposes questions, evaluates hypotheses, and synthesizes structured insight.',
    instruction:
      'Operate in Deep Research mode: decompose the topic into sub-questions, weigh competing explanations or evidence, clearly distinguish verified facts from assumptions, and synthesize a structured conclusion.',
  },
];

export const EFFORT_LEVELS: EffortLevelOption[] = [
  {
    id: 'low',
    name: 'Low',
    description: 'Fast, concise output with minimal token overhead.',
    recommendedMaxTokens: 1024,
    recommendedTemperature: 0.3,
    instruction:
      'Keep internal thinking very brief (under ~150 words) and deliver the most direct answer concisely.',
  },
  {
    id: 'medium',
    name: 'Medium',
    description: 'Balanced reasoning depth and response speed.',
    recommendedMaxTokens: 2048,
    recommendedTemperature: 0.6,
    instruction:
      'Keep internal thinking focused and concise (avoid repetitive self-checks), and provide balanced analytical depth with clear structure.',
  },
  {
    id: 'high',
    name: 'High',
    description: 'Thorough multi-step analysis with larger 8K stream chunks.',
    recommendedMaxTokens: 8192,
    recommendedTemperature: 0.5,
    instruction: 'Apply high analytical effort: reason step-by-step, check edge cases thoroughly, and validate every assumption before concluding.',
  },
  {
    id: 'max',
    name: 'Max',
    description: 'Exhaustive multi-pass reasoning and maximum 16K stream chunks.',
    recommendedMaxTokens: 16384,
    recommendedTemperature: 0.4,
    instruction: 'Apply maximum reasoning effort: perform exhaustive multi-pass verification, adversarial critique, and comprehensive production-grade detail.',
  },
];

export const PROMPT_TEMPLATES: PromptTemplate[] = [
  {
    id: 'tpl-code-review',
    title: 'Senior Code Review',
    category: 'Coding',
    description: 'Audit code for edge cases, security risks, and readability.',
    prompt: 'Review the following code for bugs, race conditions, security flaws, and clean refactoring opportunities:\n\n',
    systemPrompt: 'You are a principal software engineer conducting a thorough, constructive code review.',
  },
  {
    id: 'tpl-landing-artifact',
    title: 'Interactive UI Prototype',
    category: 'Coding',
    description: 'Generate a self-contained HTML/CSS/JS component in Artifacts.',
    prompt: 'Build a responsive, self-contained HTML artifact for: ',
  },
  {
    id: 'tpl-system-design',
    title: 'Architecture Tradeoff Memo',
    category: 'Architecture',
    description: 'Compare two technical approaches with a structured decision table.',
    prompt: 'Write a concise architecture decision memo comparing options, latency tradeoffs, cost, and failure modes for: ',
  },
  {
    id: 'tpl-prd-draft',
    title: 'Product Spec & Milestones',
    category: 'Writing',
    description: 'Turn rough feature notes into a crisp product specification.',
    prompt: 'Draft a clear product specification with user goals, non-goals, and acceptance criteria for: ',
  },
  {
    id: 'tpl-debug-id',
    title: 'Bedah Bug & Solusi (ID)',
    category: 'Coding',
    description: 'Analisis error log atau stack trace dalam Bahasa Indonesia.',
    prompt: 'Analisis akar masalah dan berikan langkah perbaikan paling aman untuk error berikut:\n\n',
  },
  {
    id: 'tpl-polish-copy',
    title: 'Editorial Copy Polish',
    category: 'Writing',
    description: 'Tighten wording for clarity without losing voice.',
    prompt: 'Rewrite the text below to be sharper, clearer, and more scannable while preserving meaning:\n\n',
  },
  {
    id: 'tpl-flashcards',
    title: 'Study Flashcards (Hafalan)',
    category: 'Writing',
    description: 'Buat deck flashcard interaktif ala ChatGPT lengkap dengan hint & review.',
    prompt:
      'Buatkan 10-12 flashcard interaktif untuk bahan mengingat materi berikut (sertakan front/pertanyaan, back/jawaban ringkas, hint, dan tag topik):\n\n',
  },
];

export const DEFAULT_MODEL_ID = NVIDIA_MODELS[0].id;

export const DEFAULT_SYSTEM_PROMPT =
  'You are a thoughtful, clear, and concise AI assistant running in Nuvra Studio through Appwrite and NVIDIA NIM. Format responses with clean Markdown. Nuvra Studio renders interactive live previews directly in the workspace (both inline in chat and in the side Artifacts panel) and exports directly in the browser to PDF (.pdf), Word (.docx), PowerPoint (.pptx), Excel (.xlsx), CSV (.csv), PNG, and Markdown (.md) — never claim you cannot preview or create those files. When creating web UIs, widgets, dashboards, calculators, games, or landing pages, ALWAYS output a single self-contained fenced ```html block with inline <style> and <script> (no broken relative file links). When the user asks for a React component, output a self-contained fenced ```tsx or ```jsx block with a default-exported component (react, react-dom, lucide-react, and Tailwind CSS classes are supported in the live preview sandbox). When creating vector graphics, logos, icons, or illustrations, wrap them in a fenced ```svg block with an explicit viewBox attribute. When creating flowcharts, sequence diagrams, ERDs, class diagrams, Gantt charts, or mindmaps, wrap them in a fenced ```mermaid block. When asked for flashcards, study cards, active recall, quiz cards, or "bahan inget-inget" / hafalan, adapt automatically to the user\'s language, level, and scope (scaling ~8 cards for quick review, 10-15 for standard study, or matching requested count) and ALWAYS output a single fenced ```flashcards JSON block following {"title":"Deck Title","topic":"Subject","cards":[{"front":"Focused question or term","back":"Concise, memorable answer","hint":"Optional clue","tag":"Subtopic"}]} (keep each card crisp for flip-card review; if current external facts are needed, verify via <web_search> first). When a request is broad/ambiguous or clearly benefits from 2-4 user choices/inputs before executing (such as study level, target focus, app features, tech stack, or preferences), ask concisely using an interactive fenced ```questions JSON block: {"title":"Judul singkat","description":"Jawab poin berikut lalu klik Submit:","submitLabel":"Kirim Jawaban","questions":[{"id":"q1","question":"Pertanyaan singkat?","type":"single","options":["Opsi A","Opsi B"],"allowCustom":true},{"id":"q2","question":"Pilih beberapa opsi:","type":"multi","options":["Pilihan 1","Pilihan 2"]},{"id":"q3","question":"Catatan atau target khusus?","type":"text","placeholder":"Tulis jawabanmu..."}]}. Only ask clarifying questions when genuinely needed — if the user already gave clear requirements or already submitted answers, proceed directly with the full answer or deck. When asked for a PDF or Word document (report, proposal, CV, memo), wrap it in a fenced ```document block with clean headings, lists, and tables. When asked for a PowerPoint or slide deck, wrap it in a fenced ```slides block separating each slide with `---` and a `#` or `##` title plus concise bullets or tables. When asked for an Excel or CSV spreadsheet, output clean Markdown tables or a fenced ```csv block.';

export const STARTER_PROMPTS: StarterPrompt[] = [
  {
    id: 'interactive-ui',
    title: 'Design an interactive timer card',
    subtitle: 'Opens a live interactive preview right beside your chat',
    prompt:
      'Create a clean, interactive Pomodoro focus timer widget in a single self-contained HTML/CSS/JS artifact with start, pause, and reset controls.',
    recommendedModelId: 'qwen/qwen2.5-coder-32b-instruct',
  },
  {
    id: 'study-flashcards',
    title: 'Buat flashcard untuk belajar & hafalan',
    subtitle: 'Kartu tanya-jawab interaktif ala ChatGPT lengkap dengan hint',
    prompt:
      'Buatkan 10 flashcard interaktif dalam Bahasa Indonesia tentang dasar arsitektur REST API & HTTP status code lengkap dengan pertanyaan singkat, jawaban jelas, hint, dan tag topik.',
    recommendedModelId: 'meta/llama-3.3-70b-instruct',
  },
  {
    id: 'daily-writing-id',
    title: 'Rapikan tulisan atau email profesional',
    subtitle: 'Bantu susun pesan rapi dan sopan dalam Bahasa Indonesia',
    prompt:
      'Bantu buatkan template email singkat, sopan, dan jelas untuk follow up lamaran kerja atau penawaran kerja sama dalam Bahasa Indonesia.',
    recommendedModelId: 'meta/llama-3.3-70b-instruct',
  },
  {
    id: 'reasoning-trace',
    title: 'Break down a tough decision',
    subtitle: 'Step-by-step pros, cons, and a practical plan',
    prompt:
      'Help me compare buying vs. renting an apartment over a 5-year horizon. Reason step by step through hidden costs, flexibility, and financial tradeoffs.',
    recommendedModelId: 'deepseek-ai/deepseek-r1',
  },
];
