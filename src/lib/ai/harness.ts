import type { Schema } from "@google/genai";
import {
  GEMINI_AGENT_MODEL,
  GEMINI_MODEL,
  getGeminiClient,
  parseGeminiJson,
} from "@/lib/ai/gemini";
import { generateGroqTextJson, getGroqApiKey } from "@/lib/ai/groq";
import type { AiAgentProvider } from "@/types/qr-agent";

export const DEFAULT_LLM_TIMEOUT_MS = 20_000;
export const MAX_AGENT_STEPS = 5;
const IN_FLIGHT_LOCK_TTL_MS = 60_000;

/**
 * In-memory per-user concurrency guard so double-clicks or parallel tabs
 * cannot pile up simultaneous LLM calls for the same user.
 * Stores the lock acquisition timestamp so stale locks auto-expire.
 */
const activeUserLocks = new Map<string, number>();

export interface HarnessRunMeta {
  requestId: string;
  durationMs: number;
  attempts: number;
  providerUsed?: AiAgentProvider;
}

export type HarnessJsonResult =
  | {
      ok: true;
      parsed: unknown;
      providerUsed: AiAgentProvider;
      meta: HarnessRunMeta;
    }
  | {
      ok: false;
      error: string;
      code:
        | "AGENT_DISABLED"
        | "CONCURRENCY_LOCKED"
        | "TIMEOUT"
        | "NO_PROVIDER"
        | "PROVIDER_FAILED";
      meta: HarnessRunMeta;
    };

export interface ScopedAgentTool<TInput, TOutput> {
  name: string;
  timeoutMs?: number;
  execute: (input: TInput, signal: AbortSignal) => Promise<TOutput>;
}

/**
 * Global emergency kill switch for the AI QR Agent.
 * Set `AI_AGENT_ENABLED=false` in environment variables to disable without redeploying.
 */
export function isAiAgentEnabled(): boolean {
  const raw = process.env.AI_AGENT_ENABLED?.trim().toLowerCase();
  return raw !== "false" && raw !== "0" && raw !== "off";
}

/**
 * Acquires an exclusive in-flight lock for a user.
 * Returns a release function if acquired, or `null` if another request is active.
 */
export function acquireUserAgentLock(userId: string): (() => void) | null {
  const now = Date.now();
  const existingTs = activeUserLocks.get(userId);

  if (existingTs !== undefined && now - existingTs < IN_FLIGHT_LOCK_TTL_MS) {
    return null;
  }

  activeUserLocks.set(userId, now);

  // Opportunistic cleanup of expired locks
  if (activeUserLocks.size > 500) {
    for (const [key, ts] of activeUserLocks.entries()) {
      if (now - ts >= IN_FLIGHT_LOCK_TTL_MS) {
        activeUserLocks.delete(key);
      }
    }
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (activeUserLocks.get(userId) === now) {
      activeUserLocks.delete(userId);
    }
  };
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function logHarnessEvent(
  level: "info" | "warn",
  event: string,
  meta: HarnessRunMeta & { action?: string; code?: string },
) {
  const payload = JSON.stringify({
    scope: "qr-agent-harness",
    event,
    ...meta,
  });
  if (level === "warn") {
    console.warn(payload);
  } else {
    console.info(payload);
  }
}

/**
 * Executes a structured-JSON agent completion through the harness:
 * - Enforces per-attempt hard timeouts
 * - Falls back cleanly across Gemini models and Groq
 * - Logs structured observability metadata
 * - Never throws unhandled exceptions
 */
export async function runHarnessJsonCompletion(params: {
  action: "chat" | "generate_now" | "revise";
  systemPrompt: string;
  userPrompt: string;
  schema: Schema;
  groqSchemaHint: string;
  timeoutMs?: number;
}): Promise<HarnessJsonResult> {
  const startedAt = Date.now();
  const requestId = crypto.randomUUID();
  const timeoutMs = params.timeoutMs ?? DEFAULT_LLM_TIMEOUT_MS;
  const errors: string[] = [];
  let attempts = 0;
  let sawTimeout = false;

  if (!isAiAgentEnabled()) {
    const meta: HarnessRunMeta = {
      requestId,
      durationMs: Date.now() - startedAt,
      attempts: 0,
    };
    logHarnessEvent("warn", "agent_disabled", {
      ...meta,
      action: params.action,
      code: "AGENT_DISABLED",
    });
    return {
      ok: false,
      error: "AI QR Agent is temporarily paused for maintenance. You can still create QRs manually from the Studio.",
      code: "AGENT_DISABLED",
      meta,
    };
  }

  if (process.env.GEMINI_API_KEY?.trim()) {
    const ai = getGeminiClient();
    const candidateModels = Array.from(
      new Set([GEMINI_AGENT_MODEL, GEMINI_MODEL]),
    );

    for (const model of candidateModels) {
      attempts += 1;
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model,
            contents: [params.userPrompt],
            config: {
              systemInstruction: params.systemPrompt,
              responseMimeType: "application/json",
              responseSchema: params.schema,
              temperature: 0.25,
            },
          }),
          timeoutMs,
          `Gemini(${model})`,
        );

        const parsed = parseGeminiJson(response.text);
        const meta: HarnessRunMeta = {
          requestId,
          durationMs: Date.now() - startedAt,
          attempts,
          providerUsed: "gemini",
        };
        logHarnessEvent("info", "completion_ok", {
          ...meta,
          action: params.action,
        });
        return { ok: true, parsed, providerUsed: "gemini", meta };
      } catch (err) {
        const msg = err instanceof Error ? err.message : "failed";
        if (msg.includes("timed out")) sawTimeout = true;
        errors.push(`Gemini(${model}): ${msg}`);
      }
    }
  }

  if (getGroqApiKey()) {
    attempts += 1;
    try {
      const parsed = await withTimeout(
        generateGroqTextJson({
          systemPrompt: `${params.systemPrompt}\n\nJSON SHAPE REMINDER:\n${params.groqSchemaHint}`,
          prompt: params.userPrompt,
          temperature: 0.25,
          maxTokens: 4096,
        }),
        timeoutMs,
        "Groq",
      );

      const meta: HarnessRunMeta = {
        requestId,
        durationMs: Date.now() - startedAt,
        attempts,
        providerUsed: "groq",
      };
      logHarnessEvent("info", "completion_ok", {
        ...meta,
        action: params.action,
      });
      return { ok: true, parsed, providerUsed: "groq", meta };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "failed";
      if (msg.includes("timed out")) sawTimeout = true;
      errors.push(`Groq: ${msg}`);
    }
  }

  const code =
    attempts === 0
      ? "NO_PROVIDER"
      : sawTimeout
        ? "TIMEOUT"
        : "PROVIDER_FAILED";

  const meta: HarnessRunMeta = {
    requestId,
    durationMs: Date.now() - startedAt,
    attempts,
  };

  logHarnessEvent("warn", "completion_failed", {
    ...meta,
    action: params.action,
    code,
  });

  return {
    ok: false,
    error:
      errors.length > 0
        ? `AI Agent could not complete request (${errors.join(" | ")})`
        : "No AI provider configured. Set GEMINI_API_KEY or GROQ_API_KEY.",
    code,
    meta,
  };
}

/**
 * Starter helper for running scoped, timeout-bounded agent tools
 * (e.g. template lookup or SOP validation) with step-budget safety.
 */
export async function runScopedAgentTool<TInput, TOutput>(
  tool: ScopedAgentTool<TInput, TOutput>,
  input: TInput,
  stepIndex: number,
): Promise<{ ok: true; data: TOutput } | { ok: false; error: string }> {
  if (stepIndex >= MAX_AGENT_STEPS) {
    return {
      ok: false,
      error: `Agent step budget exceeded (${MAX_AGENT_STEPS} steps max).`,
    };
  }

  const controller = new AbortController();
  const timeoutMs = tool.timeoutMs ?? 8_000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const data = await tool.execute(input, controller.signal);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Tool "${tool.name}" failed: ${err.message}`
          : `Tool "${tool.name}" failed.`,
    };
  } finally {
    clearTimeout(timer);
  }
}
