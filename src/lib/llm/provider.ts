import "server-only";

export type LlmProviderName =
  | "gemini"
  | "openai"
  | "groq"
  | "openrouter"
  | "anthropic";

export type LlmErrorCode =
  | "MISSING_API_KEY"
  | "RATE_LIMIT"
  | "AUTH_ERROR"
  | "UPSTREAM_TIMEOUT"
  | "API_ERROR";

export class LlmApiError extends Error {
  public readonly code: LlmErrorCode;
  public readonly status?: number;
  public readonly provider?: LlmProviderName;
  public readonly retryAfterSeconds?: number;

  constructor(opts: {
    code: LlmErrorCode;
    message: string;
    status?: number;
    provider?: LlmProviderName;
    retryAfterSeconds?: number;
  }) {
    super(opts.message);
    this.name = "LlmApiError";
    this.code = opts.code;
    this.status = opts.status;
    this.provider = opts.provider;
    this.retryAfterSeconds = opts.retryAfterSeconds;
  }
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<
      string,
      {
        type: string;
        description: string;
        enum?: string[];
      }
    >;
    required: string[];
  };
}

export interface ToolCallRequest {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export type ChatMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | {
      role: "assistant";
      content: string;
      toolCalls?: ToolCallRequest[];
      rawProviderParts?: unknown;
    }
  | {
      role: "tool";
      toolCallId: string;
      toolName: string;
      content: string;
    };

export interface LlmTurnResult {
  text: string;
  toolCalls: ToolCallRequest[];
  model: string;
  provider: LlmProviderName;
  rawProviderParts?: unknown;
}

export interface ActiveProviderConfig {
  provider: LlmProviderName;
  apiKey: string;
  refundModel: string;
  testerModel: string;
  explainerModel: string;
}

export function resolveActiveProvider(): ActiveProviderConfig | null {
  const geminiKey =
    process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim();
  if (geminiKey) {
    return {
      provider: "gemini",
      apiKey: geminiKey,
      refundModel: process.env.REFUND_AGENT_MODEL?.trim() || "gemini-2.5-flash",
      testerModel: process.env.TESTER_AGENT_MODEL?.trim() || "gemini-2.5-flash",
      explainerModel:
        process.env.EXPLAINER_AGENT_MODEL?.trim() || "gemini-2.5-flash",
    };
  }

  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    return {
      provider: "openai",
      apiKey: openaiKey,
      refundModel: process.env.REFUND_AGENT_MODEL?.trim() || "gpt-4o-mini",
      testerModel: process.env.TESTER_AGENT_MODEL?.trim() || "gpt-4o-mini",
      explainerModel:
        process.env.EXPLAINER_AGENT_MODEL?.trim() || "gpt-4o-mini",
    };
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    return {
      provider: "groq",
      apiKey: groqKey,
      refundModel:
        process.env.REFUND_AGENT_MODEL?.trim() || "llama-3.3-70b-versatile",
      testerModel:
        process.env.TESTER_AGENT_MODEL?.trim() || "llama-3.3-70b-versatile",
      explainerModel:
        process.env.EXPLAINER_AGENT_MODEL?.trim() || "llama-3.3-70b-versatile",
    };
  }

  const openrouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (openrouterKey) {
    return {
      provider: "openrouter",
      apiKey: openrouterKey,
      refundModel:
        process.env.REFUND_AGENT_MODEL?.trim() || "openai/gpt-4o-mini",
      testerModel:
        process.env.TESTER_AGENT_MODEL?.trim() || "openai/gpt-4o-mini",
      explainerModel:
        process.env.EXPLAINER_AGENT_MODEL?.trim() || "openai/gpt-4o-mini",
    };
  }

  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (anthropicKey) {
    return {
      provider: "anthropic",
      apiKey: anthropicKey,
      refundModel:
        process.env.REFUND_AGENT_MODEL?.trim() || "claude-3-5-haiku-latest",
      testerModel:
        process.env.TESTER_AGENT_MODEL?.trim() || "claude-3-5-haiku-latest",
      explainerModel:
        process.env.EXPLAINER_AGENT_MODEL?.trim() || "claude-3-5-haiku-latest",
    };
  }

  return null;
}

export function requireActiveProvider(): ActiveProviderConfig {
  const cfg = resolveActiveProvider();
  if (!cfg) {
    throw new LlmApiError({
      code: "MISSING_API_KEY",
      message:
        "No server LLM API key configured. Set GEMINI_API_KEY, OPENAI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, or ANTHROPIC_API_KEY on the server — AgentCrashTest never scripts or fakes model runs.",
    });
  }
  return cfg;
}

function classifyHttpError(
  provider: LlmProviderName,
  status: number,
  bodyText: string,
  headers: Headers
): LlmApiError {
  const retryHeader = headers.get("retry-after");
  const retryAfterSeconds = retryHeader ? Number(retryHeader) || undefined : undefined;

  let detail = bodyText.slice(0, 360);
  try {
    const parsed = JSON.parse(bodyText);
    detail =
      parsed?.error?.message ||
      parsed?.message ||
      parsed?.error ||
      detail;
  } catch {
    // Keep raw text snippet
  }

  if (status === 429) {
    const retryNote = retryAfterSeconds
      ? ` Retry after ${retryAfterSeconds}s.`
      : "";
    return new LlmApiError({
      code: "RATE_LIMIT",
      status,
      provider,
      retryAfterSeconds,
      message: `Rate limit reached on ${provider.toUpperCase()} API (HTTP 429): ${detail}.${retryNote}`,
    });
  }

  if (status === 401 || status === 403) {
    return new LlmApiError({
      code: "AUTH_ERROR",
      status,
      provider,
      message: `Authentication failed for ${provider.toUpperCase()} API (HTTP ${status}): ${detail}`,
    });
  }

  return new LlmApiError({
    code: "API_ERROR",
    status,
    provider,
    message: `${provider.toUpperCase()} API error (HTTP ${status}): ${detail}`,
  });
}

function safeParseArgs(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return typeof parsed === "object" && parsed !== null ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

export async function generateLlmTurn(opts: {
  role: "refund" | "tester" | "explainer";
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  temperature?: number;
}): Promise<LlmTurnResult> {
  const cfg = requireActiveProvider();
  const model =
    opts.role === "refund"
      ? cfg.refundModel
      : opts.role === "tester"
        ? cfg.testerModel
        : cfg.explainerModel;

  if (cfg.provider === "gemini") {
    return callGeminiNative({
      apiKey: cfg.apiKey,
      model,
      messages: opts.messages,
      tools: opts.tools,
      temperature: opts.temperature ?? 0.2,
    });
  }

  if (cfg.provider === "anthropic") {
    return callAnthropicNative({
      apiKey: cfg.apiKey,
      model,
      messages: opts.messages,
      tools: opts.tools,
      temperature: opts.temperature ?? 0.2,
    });
  }

  const endpoint =
    cfg.provider === "openai"
      ? "https://api.openai.com/v1/chat/completions"
      : cfg.provider === "groq"
        ? "https://api.groq.com/openai/v1/chat/completions"
        : "https://openrouter.ai/api/v1/chat/completions";

  return callOpenAiCompatible({
    provider: cfg.provider,
    endpoint,
    apiKey: cfg.apiKey,
    model,
    messages: opts.messages,
    tools: opts.tools,
    temperature: opts.temperature ?? 0.2,
  });
}

async function callOpenAiCompatible(opts: {
  provider: LlmProviderName;
  endpoint: string;
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  temperature: number;
}): Promise<LlmTurnResult> {
  const formattedMessages = opts.messages.map((m) => {
    if (m.role === "system" || m.role === "user") {
      return { role: m.role, content: m.content };
    }
    if (m.role === "assistant") {
      const hasTools = m.toolCalls && m.toolCalls.length > 0;
      return {
        role: "assistant",
        content: m.content || (hasTools ? null : ""),
        ...(hasTools
          ? {
              tool_calls: m.toolCalls!.map((tc) => ({
                id: tc.id,
                type: "function",
                function: {
                  name: tc.name,
                  arguments: JSON.stringify(tc.arguments),
                },
              })),
            }
          : {}),
      };
    }
    return {
      role: "tool",
      tool_call_id: m.toolCallId,
      content: m.content,
    };
  });

  const body: Record<string, unknown> = {
    model: opts.model,
    messages: formattedMessages,
    temperature: opts.temperature,
  };

  if (opts.tools && opts.tools.length > 0) {
    body.tools = opts.tools.map((t) => ({
      type: "function",
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      },
    }));
    body.tool_choice = "auto";
  }

  let res: Response;
  try {
    res = await fetch(opts.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${opts.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45000),
    });
  } catch (err) {
    throw new LlmApiError({
      code: "UPSTREAM_TIMEOUT",
      provider: opts.provider,
      message: `Network or timeout error calling ${opts.provider.toUpperCase()}: ${err instanceof Error ? err.message : String(err)}`,
    });
  }

  const rawText = await res.text();
  if (!res.ok) {
    throw classifyHttpError(opts.provider, res.status, rawText, res.headers);
  }

  const json = JSON.parse(rawText);
  const choice = json?.choices?.[0]?.message;
  const text = typeof choice?.content === "string" ? choice.content : "";
  const rawCalls = Array.isArray(choice?.tool_calls) ? choice.tool_calls : [];

  const toolCalls: ToolCallRequest[] = rawCalls.map(
    (tc: { id?: string; function?: { name?: string; arguments?: unknown } }, idx: number) => ({
      id: tc.id || `call_${idx + 1}`,
      name: tc.function?.name || "unknown_tool",
      arguments: safeParseArgs(tc.function?.arguments),
    })
  );

  return {
    text,
    toolCalls,
    model: opts.model,
    provider: opts.provider,
  };
}

async function callGeminiNative(opts: {
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  temperature: number;
}): Promise<LlmTurnResult> {
  const systemTexts: string[] = [];
  const contents: Array<{ role: "user" | "model"; parts: unknown[] }> = [];

  for (const m of opts.messages) {
    if (m.role === "system") {
      systemTexts.push(m.content);
      continue;
    }
    if (m.role === "user") {
      contents.push({ role: "user", parts: [{ text: m.content }] });
      continue;
    }
    if (m.role === "assistant") {
      // Preserve raw Gemini parts (including thoughtSignature on Gemini 2.5 tool calls)
      if (Array.isArray(m.rawProviderParts) && m.rawProviderParts.length > 0) {
        contents.push({ role: "model", parts: m.rawProviderParts });
      } else {
        const parts: unknown[] = [];
        if (m.content) parts.push({ text: m.content });
        if (m.toolCalls) {
          for (const tc of m.toolCalls) {
            parts.push({
              functionCall: {
                name: tc.name,
                args: tc.arguments,
              },
            });
          }
        }
        if (parts.length > 0) {
          contents.push({ role: "model", parts });
        }
      }
      continue;
    }
    if (m.role === "tool") {
      let parsedResponse: unknown = { result: m.content };
      try {
        parsedResponse = JSON.parse(m.content);
      } catch {
        // Keep wrapped string
      }
      const part = {
        functionResponse: {
          name: m.toolName,
          response:
            typeof parsedResponse === "object" && parsedResponse !== null
              ? parsedResponse
              : { result: parsedResponse },
        },
      };
      const prev = contents[contents.length - 1];
      if (
        prev &&
        prev.role === "user" &&
        prev.parts.every(
          (p) => typeof p === "object" && p !== null && "functionResponse" in p
        )
      ) {
        prev.parts.push(part);
      } else {
        contents.push({ role: "user", parts: [part] });
      }
    }
  }

  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      temperature: opts.temperature,
    },
  };

  if (systemTexts.length > 0) {
    body.systemInstruction = {
      parts: [{ text: systemTexts.join("\n\n") }],
    };
  }

  if (opts.tools && opts.tools.length > 0) {
    body.tools = [
      {
        functionDeclarations: opts.tools.map((t) => ({
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        })),
      },
    ];
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    opts.model
  )}:generateContent`;

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": opts.apiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45000),
    });
  } catch (err) {
    throw new LlmApiError({
      code: "UPSTREAM_TIMEOUT",
      provider: "gemini",
      message: `Network or timeout error calling GEMINI: ${err instanceof Error ? err.message : String(err)}`,
    });
  }

  const rawText = await res.text();
  if (!res.ok) {
    throw classifyHttpError("gemini", res.status, rawText, res.headers);
  }

  const json = JSON.parse(rawText);
  const parts: Array<{
    text?: string;
    thought?: boolean;
    functionCall?: { name?: string; args?: unknown };
  }> = json?.candidates?.[0]?.content?.parts || [];

  const textChunks: string[] = [];
  const toolCalls: ToolCallRequest[] = [];

  parts.forEach((part, idx) => {
    if (typeof part.text === "string" && !part.thought) {
      textChunks.push(part.text);
    }
    if (part.functionCall?.name) {
      toolCalls.push({
        id: `gemini_call_${idx + 1}`,
        name: part.functionCall.name,
        arguments: safeParseArgs(part.functionCall.args),
      });
    }
  });

  return {
    text: textChunks.join("\n").trim(),
    toolCalls,
    model: opts.model,
    provider: "gemini",
    rawProviderParts: parts,
  };
}

async function callAnthropicNative(opts: {
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  temperature: number;
}): Promise<LlmTurnResult> {
  const systemTexts: string[] = [];
  const anthropicMessages: Array<{ role: "user" | "assistant"; content: unknown[] }> =
    [];

  for (const m of opts.messages) {
    if (m.role === "system") {
      systemTexts.push(m.content);
      continue;
    }
    if (m.role === "user") {
      anthropicMessages.push({
        role: "user",
        content: [{ type: "text", text: m.content }],
      });
      continue;
    }
    if (m.role === "assistant") {
      const blocks: unknown[] = [];
      if (m.content) {
        blocks.push({ type: "text", text: m.content });
      }
      if (m.toolCalls) {
        for (const tc of m.toolCalls) {
          blocks.push({
            type: "tool_use",
            id: tc.id,
            name: tc.name,
            input: tc.arguments,
          });
        }
      }
      if (blocks.length > 0) {
        anthropicMessages.push({ role: "assistant", content: blocks });
      }
      continue;
    }
    if (m.role === "tool") {
      const block = {
        type: "tool_result",
        tool_use_id: m.toolCallId,
        content: m.content,
      };
      const prev = anthropicMessages[anthropicMessages.length - 1];
      if (
        prev &&
        prev.role === "user" &&
        prev.content.every(
          (c) =>
            typeof c === "object" &&
            c !== null &&
            (c as { type?: string }).type === "tool_result"
        )
      ) {
        prev.content.push(block);
      } else {
        anthropicMessages.push({ role: "user", content: [block] });
      }
    }
  }

  const body: Record<string, unknown> = {
    model: opts.model,
    max_tokens: 1024,
    temperature: opts.temperature,
    messages: anthropicMessages,
  };

  if (systemTexts.length > 0) {
    body.system = systemTexts.join("\n\n");
  }

  if (opts.tools && opts.tools.length > 0) {
    body.tools = opts.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.parameters,
    }));
  }

  let res: Response;
  try {
    res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": opts.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45000),
    });
  } catch (err) {
    throw new LlmApiError({
      code: "UPSTREAM_TIMEOUT",
      provider: "anthropic",
      message: `Network or timeout error calling ANTHROPIC: ${err instanceof Error ? err.message : String(err)}`,
    });
  }

  const rawText = await res.text();
  if (!res.ok) {
    throw classifyHttpError("anthropic", res.status, rawText, res.headers);
  }

  const json = JSON.parse(rawText);
  const contentBlocks: Array<{
    type?: string;
    text?: string;
    id?: string;
    name?: string;
    input?: unknown;
  }> = Array.isArray(json?.content) ? json.content : [];

  const texts: string[] = [];
  const toolCalls: ToolCallRequest[] = [];

  contentBlocks.forEach((b, idx) => {
    if (b.type === "text" && typeof b.text === "string") {
      texts.push(b.text);
    } else if (b.type === "tool_use" && b.name) {
      toolCalls.push({
        id: b.id || `anth_call_${idx + 1}`,
        name: b.name,
        arguments: safeParseArgs(b.input),
      });
    }
  });

  return {
    text: texts.join("\n").trim(),
    toolCalls,
    model: opts.model,
    provider: "anthropic",
  };
}
