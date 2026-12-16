import type { HermesSkill } from '../../types/chat';

export const NVIDIA_AND_MLOPS_SKILLS: HermesSkill[] = [
  {
    id: 'nemo-fabric-integrate',
    slug: 'nemo-fabric-integrate',
    name: 'nemo-fabric-integrate',
    source: 'NVIDIA',
    trust: 'Official',
    category: 'NVIDIA & AI',
    stars: 943,
    description:
      'Integrate NVIDIA NeMo Fabric into an application, service, or evaluation harness through the typed Python SDK and FabricConfig.',
    instructions: `# NVIDIA NeMo Fabric Integration

Guide developers integrating NVIDIA NeMo Fabric:
1. Translate the user's application or evaluation job into an explicit, typed \`FabricConfig\` rather than loose dictionaries.
2. Clearly distinguish single-invocation runs vs. batched evaluation harness descriptors.
3. Specify adapter target descriptors, lifecycle hooks (\`start\`, \`invoke\`, \`stop\`), and typed schema validation.
4. Provide copy-ready Python examples with explicit error handling and environment variable hygiene.`,
  },
  {
    id: 'nemo-fabric-build-adapter',
    slug: 'nemo-fabric-build-adapter',
    name: 'nemo-fabric-build-adapter',
    source: 'NVIDIA',
    trust: 'Official',
    category: 'NVIDIA & AI',
    stars: 943,
    description:
      'Build, migrate, review, and maintain third-party NVIDIA NeMo Fabric adapters against the public adapter contract.',
    instructions: `# NVIDIA NeMo Fabric Adapter Builder

Build compliant NeMo Fabric adapters:
1. Map \`AgentConfig\` cleanly into the target harness or custom runtime with strict lifecycle separation (\`start\`, \`invoke\`, \`stop\`).
2. Declare schema descriptors, capability flags, and deterministic error types.
3. Include contract conformance tests verifying timeout cancellation, cleanup on failure, and structured trace emission.`,
  },
  {
    id: 'nemo-relay-get-started',
    slug: 'nemo-relay-get-started',
    name: 'nemo-relay-get-started',
    source: 'NVIDIA',
    trust: 'Official',
    category: 'NVIDIA & AI',
    stars: 943,
    description:
      'Guides first-time NVIDIA NeMo Relay setup, framework instrumentation selection, and verifying the first captured agent trace.',
    instructions: `# NVIDIA NeMo Relay Quick-Start

Help developers onboard to NVIDIA NeMo Relay:
1. Identify the runtime language/framework (Python, LangGraph, OpenAI/NIM SDK, or TypeScript) and pick the minimal native integration path.
2. Provide exact environment setup and a minimal hello-world trace verification snippet.
3. Call out common first-run pitfalls (missing flush on short scripts, disabled scope, or proxy mismatch).`,
  },
  {
    id: 'nemo-relay-debug-runtime-integration',
    slug: 'nemo-relay-debug-runtime-integration',
    name: 'nemo-relay-debug-runtime-integration',
    source: 'NVIDIA',
    trust: 'Official',
    category: 'NVIDIA & AI',
    stars: 943,
    description:
      'Diagnoses missing events, inactive spans, load failures, and wiring bugs in NVIDIA NeMo Relay agent integrations.',
    instructions: `# NVIDIA NeMo Relay Runtime Debugger

Systematically isolate NeMo Relay instrumentation failures:
1. Check plugin load order (Relay initialization must happen before instrumented client imports).
2. Inspect context propagation across async/thread boundaries and verify active span/scope lifecycles.
3. Provide targeted logging checks and minimal reproduction steps to confirm event emission.`,
  },
  {
    id: 'accelerated-computing-cudf',
    slug: 'accelerated-computing-cudf',
    source: 'NVIDIA',
    name: 'accelerated-computing-cudf',
    trust: 'Official',
    category: 'NVIDIA & AI',
    stars: 943,
    description:
      'Official NVIDIA-authored guidance for NVIDIA cuDF GPU DataFrames, pandas acceleration, dask-cuDF, ETL joins, and CSV/Parquet I/O.',
    instructions: `# NVIDIA cuDF & GPU DataFrames

Provide production-accurate GPU data engineering guidance:
1. Prefer \`cudf.pandas\` zero-code-change acceleration first when migrating existing pandas scripts, calling out CPU fallback behavior cleanly.
2. For multi-GPU or out-of-core Parquet/CSV ETL, structure pipelines with \`dask_cudf\` and avoid unnecessary host-device copies (\`.to_pandas()\` inside loops).
3. Explicitly note nullable semantics, string/datetime column types, and memory pool best practices (RMM).`,
  },
  {
    id: 'compute-sanitizer-diagnose-cuda-bugs',
    slug: 'compute-sanitizer-diagnose-cuda-bugs',
    name: 'compute-sanitizer-diagnose-cuda-bugs',
    source: 'NVIDIA',
    trust: 'Official',
    category: 'NVIDIA & AI',
    stars: 943,
    description:
      'Detects and diagnoses CUDA memory corruption, race conditions, uninitialized memory, and synchronization hazards with NVIDIA Compute Sanitizer.',
    instructions: `# CUDA Bug Diagnosis with Compute Sanitizer

Triage GPU kernel defects methodically:
1. Match symptom to tool mode: \`memcheck\` (OOB/misaligned writes), \`racecheck\` (shared-memory hazards), \`initcheck\` (uninitialized device memory), or \`synccheck\` (barrier divergence).
2. Compile debug symbols (\`-lineinfo\`) so stack traces map directly to kernel source lines.
3. Interpret Sanitizer output and propose concrete \`__syncthreads()\`, bounds-check, or atomic fixes.`,
  },
  {
    id: 'deepstream-dev',
    slug: 'deepstream-dev',
    name: 'deepstream-dev',
    source: 'NVIDIA',
    trust: 'Official',
    category: 'NVIDIA & AI',
    stars: 943,
    description:
      'NVIDIA DeepStream SDK development with Python pyservicemaker: GStreamer pipelines, TensorRT inference, tracking, and Kafka brokers.',
    instructions: `# NVIDIA DeepStream Pipeline Engineering

Build efficient vision analytics pipelines:
1. Structure GStreamer elements cleanly: \`nvstreammux\` batching -> \`nvinfer\` (TensorRT) -> \`nvtracker\` -> metadata probes / message broker.
2. Tune batch size, \`batched-push-timeout\`, FP16/INT8 precision, and zero-copy NVMM buffer memory reuse.
3. Highlight Nsight Systems profiling checkpoints to eliminate CPU-GPU pipeline stalls.`,
  },
  {
    id: 'cuopt-numerical-optimization-formulation',
    slug: 'cuopt-numerical-optimization-formulation',
    name: 'cuopt-numerical-optimization-formulation',
    source: 'NVIDIA',
    trust: 'Official',
    category: 'NVIDIA & AI',
    stars: 943,
    description:
      'Translates business scheduling, supply chain, and resource problems into clean LP, MILP, and QP formulations for NVIDIA cuOpt.',
    instructions: `# Mathematical Optimization for NVIDIA cuOpt

Convert natural-language optimization problems into rigorous LP/MILP/QP models:
1. Define **Decision Variables** (domains: continuous, integer, binary), **Objective Function**, and numbered **Constraints**.
2. Avoid nonlinear traps by linearizing Big-M indicators or piecewise approximations where appropriate.
3. Provide clean Python cuOpt / modeling code plus infeasibility-debugging Slack variable suggestions.`,
  },
  {
    id: 'portfolio-optimization',
    slug: 'portfolio-optimization',
    name: 'portfolio-optimization',
    source: 'NVIDIA',
    trust: 'Official',
    category: 'NVIDIA & AI',
    stars: 943,
    description:
      'Builds, optimizes, backtests, and rebalances Mean-Variance or Mean-CVaR investment portfolios using NVIDIA GPU optimization.',
    instructions: `# Quantitative Portfolio Optimization

Design mathematically sound portfolio optimization workflows:
1. Formulate constraints clearly: long-only vs. leverage, sector/position caps, turnover penalties, transaction costs, and Mean-CVaR tail-risk bounds.
2. Guard against lookahead bias and covariance estimation noise (shrinkage/factor models) during out-of-sample backtesting.
3. Report Sharpe, Sortino, max drawdown, CVaR 95%, and turnover metrics in a crisp summary table.`,
  },
  {
    id: 'axolotl',
    slug: 'axolotl',
    name: 'axolotl',
    source: 'Orchestra Research',
    trust: 'Verified',
    category: 'NVIDIA & AI',
    stars: 410,
    description:
      'Configures YAML fine-tuning recipes (SFT, LoRA, QLoRA, DPO, GRPO) for open-weights LLMs with VRAM budgeting and chat templates.',
    instructions: `# Axolotl LLM Fine-Tuning Architect

Create reproducible fine-tuning configurations:
1. Validate dataset format (\`alpaca\`, \`sharegpt\`, \`chat_template\`), tokenizer special tokens (\`eos_token\`/\`pad_token\`), and sequence packing settings.
2. Size LoRA rank/alpha, gradient accumulation, DeepSpeed/FSDP stage, and \`bf16\`/\`qlora\` options to fit target GPU VRAM.
3. Include sanity checks for loss masking (\`train_on_inputs: false\`) and post-training merge/eval commands.`,
  },
  {
    id: 'dspy',
    slug: 'dspy',
    name: 'dspy',
    source: 'Orchestra Research',
    trust: 'Verified',
    category: 'NVIDIA & AI',
    stars: 395,
    description:
      'Builds declarative DSPy signatures, typed predictors, RAG pipelines, and MIPROv2/BootstrapFewShot prompt optimizers.',
    instructions: `# DSPy Declarative LM Programming

Replace brittle hand-tuned prompt strings with modular DSPy code:
1. Define crisp \`dspy.Signature\` classes with typed \`InputField\` / \`OutputField\` semantics and Pydantic outputs where needed.
2. Design a deterministic evaluation metric function first, then wire \`BootstrapFewShot\` or \`MIPROv2\` compilation.
3. Structure retrieval + verification (\`dspy.Assert\` / \`Refine\`) cleanly for NVIDIA NIM or OpenAI-compatible backends.`,
  },
  {
    id: 'evaluating-llms-harness',
    slug: 'evaluating-llms-harness',
    name: 'evaluating-llms-harness',
    source: 'Orchestra Research',
    trust: 'Verified',
    category: 'NVIDIA & AI',
    stars: 360,
    description:
      'Designs statistically sound LLM evaluations with lm-eval-harness, custom rubrics, contamination checks, and model comparison tables.',
    instructions: `# LLM Evaluation & Benchmark Harness

Build trustworthy model evaluations:
1. Match task families to metrics (MMLU/GPQA exact match vs. HumanEval pass@k vs. LLM-as-judge pairwise win rate with position-bias mitigation).
2. Enforce identical temperature, max tokens, prompt templates, and seed controls across candidate models (e.g. Llama 3.3 vs. DeepSeek R1).
3. Report confidence intervals, latency/cost per 1k requests, and qualitative failure slices.`,
  },
];
