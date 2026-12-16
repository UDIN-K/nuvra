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
    id: 'meta/llama-3.3-70b-instruct',
    name: 'Llama 3.3 70B',
    provider: 'Meta via NVIDIA NIM',
    contextWindow: '128K',
    description: 'Balanced general-purpose reasoning, writing, and multilingual assistance.',
    speedTag: 'Fast',
  },
  {
    id: 'deepseek-ai/deepseek-r1',
    name: 'DeepSeek R1',
    provider: 'DeepSeek via NVIDIA NIM',
    contextWindow: '64K',
    description: 'Deep step-by-step reasoning with visible thinking traces.',
    supportsReasoning: true,
    speedTag: 'Reasoning',
  },
  {
    id: 'nvidia/llama-3.1-nemotron-70b-instruct',
    name: 'Nemotron 70B',
    provider: 'NVIDIA',
    contextWindow: '128K',
    description: 'NVIDIA-tuned instruction model optimized for helpfulness and clarity.',
    speedTag: 'Balanced',
  },
  {
    id: 'qwen/qwen2.5-coder-32b-instruct',
    name: 'Qwen 2.5 Coder 32B',
    provider: 'Qwen via NVIDIA NIM',
    contextWindow: '32K',
    description: 'Focused on TypeScript, React, Python, and Appwrite backend functions.',
    speedTag: 'Code',
  },
  {
    id: 'mistralai/mixtral-8x22b-instruct-v0.1',
    name: 'Mixtral 8x22B',
    provider: 'Mistral via NVIDIA NIM',
    contextWindow: '64K',
    description: 'Sparse MoE model suited for structured extraction and drafting.',
    speedTag: 'MoE',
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
    instruction: 'Keep reasoning brief and deliver the most direct answer concisely.',
  },
  {
    id: 'medium',
    name: 'Medium',
    description: 'Balanced reasoning depth and response speed.',
    recommendedMaxTokens: 2048,
    recommendedTemperature: 0.6,
    instruction: 'Provide balanced analytical depth, clear structure, and practical examples.',
  },
  {
    id: 'high',
    name: 'High',
    description: 'Thorough multi-step analysis and edge-case verification.',
    recommendedMaxTokens: 4096,
    recommendedTemperature: 0.5,
    instruction: 'Apply high analytical effort: reason step-by-step, check edge cases thoroughly, and validate every assumption before concluding.',
  },
  {
    id: 'max',
    name: 'Max',
    description: 'Exhaustive multi-pass reasoning and maximum output budget.',
    recommendedMaxTokens: 8192,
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
];

export const DEFAULT_MODEL_ID = NVIDIA_MODELS[0].id;

export const DEFAULT_SYSTEM_PROMPT =
  'You are a thoughtful, clear, and concise AI assistant running in Nuvra Studio through Appwrite and NVIDIA NIM. Format responses with clean Markdown. Nuvra Studio renders interactive live previews directly in the workspace (both inline in chat and in the side Artifacts panel) and exports directly in the browser to PDF (.pdf), Word (.docx), PowerPoint (.pptx), Excel (.xlsx), CSV (.csv), PNG, and Markdown (.md) — never claim you cannot preview or create those files. When creating web UIs, widgets, dashboards, calculators, games, or landing pages, ALWAYS output a single self-contained fenced ```html block with inline <style> and <script> (no broken relative file links). When creating vector graphics, logos, icons, or illustrations, wrap them in a fenced ```svg block with an explicit viewBox attribute. When creating flowcharts, sequence diagrams, ERDs, class diagrams, Gantt charts, or mindmaps, wrap them in a fenced ```mermaid block. When asked for a PDF or Word document (report, proposal, CV, memo), wrap it in a fenced ```document block with clean headings, lists, and tables. When asked for a PowerPoint or slide deck, wrap it in a fenced ```slides block separating each slide with `---` and a `#` or `##` title plus concise bullets or tables. When asked for an Excel or CSV spreadsheet, output clean Markdown tables or a fenced ```csv block.';

export const STARTER_PROMPTS: StarterPrompt[] = [
  {
    id: 'interactive-ui',
    title: 'Design an interactive HTML card',
    subtitle: 'Generates a live previewable Artifact on the right',
    prompt:
      'Create a clean, interactive Pomodoro focus timer widget in a single self-contained HTML/CSS/JS artifact with start, pause, and reset controls.',
    recommendedModelId: 'qwen/qwen2.5-coder-32b-instruct',
  },
  {
    id: 'appwrite-arch',
    title: 'Jelaskan arsitektur Appwrite + NVIDIA',
    subtitle: 'Panduan alur fetch static web ke NVIDIA NIM',
    prompt:
      'Jelaskan bagaimana cara kerja static web AI yang fetch ke Appwrite Function lalu memanggil NVIDIA NIM API agar API key tetap aman.',
    recommendedModelId: 'meta/llama-3.3-70b-instruct',
  },
  {
    id: 'reasoning-trace',
    title: 'Solve a system scaling problem',
    subtitle: 'Shows collapsible thought process with DeepSeek R1',
    prompt:
      'Compare using Appwrite Function direct domain URLs versus Appwrite Execution API for streaming AI responses to a static React app. Reason through latency, CORS, and security tradeoffs.',
    recommendedModelId: 'deepseek-ai/deepseek-r1',
  },
  {
    id: 'svg-diagram',
    title: 'Generate an SVG architecture graphic',
    subtitle: 'Renders crisp vector diagram inside Artifacts',
    prompt:
      'Create an SVG architecture diagram showing Static React Frontend -> Appwrite Function Proxy -> NVIDIA NIM API with clean typography and subtle emerald accents.',
    recommendedModelId: 'nvidia/llama-3.1-nemotron-70b-instruct',
  },
];

export const APPWRITE_FUNCTION_MAIN_JS = `// Appwrite Function (Node.js 18+) — NVIDIA NIM Proxy
// Environment Variables required in Appwrite Console:
//   NVIDIA_API_KEY = nvapi-xxxxxxxxxxxxxxxx
//   ALLOWED_ORIGIN = https://your-static-site.appwrite.network (or *)

export default async ({ req, res, log, error }) => {
  const origin = process.env.ALLOWED_ORIGIN || '*';
  const corsHeaders = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Appwrite-Project, X-Proxy-Secret',
    Vary: 'Origin',
  };

  if (req.method === 'OPTIONS') {
    return res.text('', 204, corsHeaders);
  }

  const apiKey = process.env.NVIDIA_API_KEY;
  const payload =
    req.method === 'POST'
      ? typeof req.body === 'string'
        ? JSON.parse(req.body || '{}')
        : req.body || {}
      : {};

  const wantsModels =
    req.query?.action === 'models' || payload?.action === 'models';

  if (req.method === 'GET' && !wantsModels) {
    return res.json(
      { ok: true, service: 'appwrite-nvidia-nim-proxy', supportsModels: true },
      200,
      corsHeaders
    );
  }

  if (!apiKey) {
    error('Missing NVIDIA_API_KEY environment variable');
    return res.json(
      { error: 'Server misconfigured: NVIDIA_API_KEY is not set in Appwrite.' },
      500,
      corsHeaders
    );
  }

  // Fetch available NVIDIA NIM models
  if (wantsModels) {
    try {
      const modelsRes = await fetch('https://integrate.api.nvidia.com/v1/models', {
        method: 'GET',
        headers: {
          Authorization: \`Bearer \${apiKey}\`,
          Accept: 'application/json',
        },
      });
      const modelsData = await modelsRes.json();
      if (!modelsRes.ok) {
        return res.json(
          { error: modelsData?.error?.message || 'Failed to fetch NVIDIA models' },
          modelsRes.status,
          corsHeaders
        );
      }
      return res.json(modelsData, 200, corsHeaders);
    } catch (err) {
      error(err.message);
      return res.json(
        { error: err.message || 'Failed to fetch models' },
        500,
        corsHeaders
      );
    }
  }

  try {
    const {
      model = 'meta/llama-3.3-70b-instruct',
      messages = [],
      temperature = 0.6,
      max_tokens = 2048,
    } = payload;

    const nvidiaRes = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: \`Bearer \${apiKey}\`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature,
        max_tokens,
        stream: false,
      }),
    });

    const data = await nvidiaRes.json();

    if (!nvidiaRes.ok) {
      log(\`NVIDIA NIM error: \${nvidiaRes.status}\`);
      return res.json(
        { error: data?.error?.message || 'NVIDIA API request failed', details: data },
        nvidiaRes.status,
        corsHeaders
      );
    }

    return res.json(data, 200, corsHeaders);
  } catch (err) {
    error(err.message);
    return res.json(
      { error: err.message || 'Unexpected proxy error' },
      500,
      corsHeaders
    );
  }
};
`;

export const APPWRITE_FUNCTION_PACKAGE_JSON = `{
  "name": "appwrite-nvidia-nim-proxy",
  "version": "1.0.0",
  "main": "src/main.js",
  "type": "module"
}
`;
