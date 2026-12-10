import { NextResponse } from "next/server";
import type { Schema } from "@google/genai";
import {
  GEMINI_AGENT_MODEL,
  GEMINI_MODEL,
  getGeminiClient,
  parseGeminiJson,
  requireAuthenticatedUser,
} from "@/lib/ai/gemini";
import { generateGroqTextJson, getGroqApiKey } from "@/lib/ai/groq";
import { expandBlueprintToDrafts } from "@/lib/ai/qr-agent-expander";
import {
  AGENT_CHAT_OR_DRAFT_SCHEMA,
  AGENT_REVISION_SCHEMA,
  buildAgentSystemPrompt,
  buildRevisionSystemPrompt,
  normalizeArchetypes,
  normalizeClarifyingQuestions,
  normalizeExpansionSpecs,
  normalizeRequirementsSummary,
  normalizeRevisionPayload,
} from "@/lib/ai/qr-agent-prompt";
import {
  getAiAgentMaxBatchQrs,
  getAiSopLimit,
  getQrLimit,
} from "@/lib/billing/constants";
import {
  getUserPlanStatus,
  incrementUserAiSopsUsed,
} from "@/lib/billing/plans";
import { checkAgentChatRateLimit } from "@/lib/billing/rate-limit";
import { extractUniqueFolders } from "@/lib/qr-utils";
import { createClient } from "@/lib/supabase/server";
import type {
  AgentDraftQr,
  AgentQuotaInfo,
  AiAgentProvider,
  QrAgentApiResponse,
} from "@/types/qr-agent";

const MAX_HISTORY_MESSAGES = 16;
const MAX_USER_TEXT_CHARS = 3000;

interface IncomingHistoryItem {
  role: "user" | "assistant";
  content: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sanitizeHistory(raw: unknown): IncomingHistoryItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .slice(-MAX_HISTORY_MESSAGES)
    .map((item) => ({
      role: item.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content:
        typeof item.content === "string"
          ? item.content.trim().slice(0, MAX_USER_TEXT_CHARS)
          : "",
    }))
    .filter((item) => item.content.length > 0);
}

async function runAgentJsonCompletion(params: {
  systemPrompt: string;
  userPrompt: string;
  schema: Schema;
  groqSchemaHint: string;
}): Promise<{ parsed: unknown; providerUsed: AiAgentProvider }> {
  const errors: string[] = [];

  if (process.env.GEMINI_API_KEY?.trim()) {
    const ai = getGeminiClient();
    const candidateModels = Array.from(
      new Set([GEMINI_AGENT_MODEL, GEMINI_MODEL]),
    );

    for (const model of candidateModels) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: [params.userPrompt],
          config: {
            systemInstruction: params.systemPrompt,
            responseMimeType: "application/json",
            responseSchema: params.schema,
            temperature: 0.25,
          },
        });
        return {
          parsed: parseGeminiJson(response.text),
          providerUsed: "gemini",
        };
      } catch (err) {
        errors.push(
          `Gemini(${model}): ${err instanceof Error ? err.message : "failed"}`,
        );
      }
    }
  }

  if (getGroqApiKey()) {
    try {
      const parsed = await generateGroqTextJson({
        systemPrompt: `${params.systemPrompt}\n\nJSON SHAPE REMINDER:\n${params.groqSchemaHint}`,
        prompt: params.userPrompt,
        temperature: 0.25,
        maxTokens: 4096,
      });
      return { parsed, providerUsed: "groq" };
    } catch (err) {
      errors.push(
        `Groq: ${err instanceof Error ? err.message : "failed"}`,
      );
    }
  }

  throw new Error(
    errors.length > 0
      ? `AI Agent could not complete request (${errors.join(" | ")})`
      : "No AI provider configured. Set GEMINI_API_KEY or GROQ_API_KEY.",
  );
}

export async function POST(request: Request) {
  const user = await requireAuthenticatedUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to use the AI QR Agent." },
      { status: 401 },
    );
  }

  const rate = checkAgentChatRateLimit(user.id);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Too many agent messages. Wait ${rate.retryAfterSec}s before trying again.`,
        code: "RATE_LIMITED",
      },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSec) },
      },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  if (!isRecord(body)) {
    return NextResponse.json(
      { error: "Request body must be a JSON object." },
      { status: 400 },
    );
  }

  const action =
    body.action === "generate_now" || body.action === "revise"
      ? body.action
      : "chat";

  const supabase = await createClient();
  const [planStatus, { data: qrRows, count: qrCount }] = await Promise.all([
    getUserPlanStatus(supabase, user.id),
    supabase
      .from("qr_codes")
      .select("config_json", { count: "exact" })
      .eq("user_id", user.id),
  ]);

  const plan = planStatus.effectivePlan;
  const qrLimit = getQrLimit(plan);
  const existingQrCount = qrCount ?? (qrRows?.length ?? 0);
  const remainingQrSlots =
    qrLimit === null ? null : Math.max(0, qrLimit - existingQrCount);
  const maxBatchQrs = getAiAgentMaxBatchQrs(plan);
  const aiSopLimit = getAiSopLimit(plan);
  const existingFolders = extractUniqueFolders(qrRows ?? []);

  const quotaInfo: AgentQuotaInfo = {
    plan,
    qrLimit,
    existingQrCount,
    remainingQrSlots,
    maxBatchQrs,
    aiSopsUsed: planStatus.aiSopsUsed,
    aiSopLimit,
  };

  if (action === "revise") {
    const rawDraft = body.draft;
    const feedback =
      typeof body.feedback === "string"
        ? body.feedback.trim().slice(0, MAX_USER_TEXT_CHARS)
        : "";
    const applyToGroup = Boolean(body.applyToGroup);
    const groupSize =
      typeof body.groupSize === "number" && Number.isFinite(body.groupSize)
        ? Math.max(1, Math.round(body.groupSize))
        : 1;

    if (!isRecord(rawDraft) || !feedback) {
      return NextResponse.json(
        { error: "Revision requires a draft object and manager feedback." },
        { status: 400 },
      );
    }

    const currentDraft = rawDraft as unknown as AgentDraftQr;
    const revisionPrompt = [
      `CURRENT QR DRAFT (QR #${currentDraft.index}):`,
      JSON.stringify({
        title: currentDraft.title,
        description: currentDraft.description,
        category: currentDraft.category,
        folder: currentDraft.folder,
        inspectionSchedule: currentDraft.inspectionSchedule,
        managerWhatsapp: currentDraft.managerWhatsapp,
        labelTheme: currentDraft.labelTheme,
        themeColor: currentDraft.themeColor,
        dotStyle: currentDraft.dotStyle,
        steps: currentDraft.steps,
        checklist: currentDraft.checklist,
      }),
      applyToGroup
        ? `NOTE: This revision will be applied to all ${groupSize} QRs sharing the "${currentDraft.archetypeName}" SOP template (keep asset-specific titles intact unless changing this single QR).`
        : "NOTE: Apply this change to this single QR only.",
      "",
      `MANAGER FEEDBACK: ${feedback}`,
    ].join("\n");

    try {
      const { parsed, providerUsed } = await runAgentJsonCompletion({
        systemPrompt: buildRevisionSystemPrompt(),
        userPrompt: revisionPrompt,
        schema: AGENT_REVISION_SCHEMA,
        groqSchemaHint:
          '{"message":"string","revisionSummary":"string","updatedFields":{"title?":"string","description?":"string","folder?":"string","inspectionSchedule?":"none|daily|weekly|monthly","managerWhatsapp?":"string","steps?":[{"stepNumber":1,"title":"string","instruction":"string","isCritical":true,"translations":[{"language":"Hindi","title":"string","description":"string"}]}],"checklist?":[{"label":"string","required":true}]}}',
      });

      const normalized = normalizeRevisionPayload(parsed, currentDraft);
      const result: QrAgentApiResponse = {
        status: "revised",
        providerUsed,
        message: normalized.message,
        targetDraftId: currentDraft.draftId,
        applyToGroup,
        revisionSummary: normalized.revisionSummary,
        updatedFields: normalized.updatedFields as QrAgentApiResponse extends {
          status: "revised";
        }
          ? QrAgentApiResponse["updatedFields"]
          : never,
      };

      return NextResponse.json(result, { status: 200 });
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Could not process revision request.",
        },
        { status: 502 },
      );
    }
  }

  // action === "chat" | "generate_now"
  const messages = sanitizeHistory(body.messages);
  if (messages.length === 0) {
    return NextResponse.json(
      { error: "Provide at least one user message to start the AI QR Agent." },
      { status: 400 },
    );
  }

  const forceGenerate = action === "generate_now";

  if (
    forceGenerate &&
    aiSopLimit !== null &&
    planStatus.aiSopsUsed >= aiSopLimit
  ) {
    return NextResponse.json(
      {
        error:
          plan === "free"
            ? "Free plan AI batch trial used (1/1). Upgrade to Pro for 30 AI generations/month and up to 50 QRs per batch."
            : `Pro plan monthly AI limit reached (${aiSopLimit}/${aiSopLimit}). Upgrade to Business for unlimited AI batches.`,
        code: "AI_LIMIT_REACHED",
        upgradeRequired: true,
      },
      { status: 402 },
    );
  }

  const conversationTranscript = messages
    .map((m) => `${m.role === "user" ? "MANAGER" : "AGENT"}: ${m.content}`)
    .join("\n\n");

  const systemPrompt = buildAgentSystemPrompt({
    existingFolders,
    maxBatchQrs,
    remainingQrSlots,
    forceGenerate,
  });

  try {
    const { parsed, providerUsed } = await runAgentJsonCompletion({
      systemPrompt,
      userPrompt: `CONVERSATION HISTORY:\n${conversationTranscript}`,
      schema: AGENT_CHAT_OR_DRAFT_SCHEMA,
      groqSchemaHint:
        'Either {"status":"clarifying","message":"string","requirementsSummary":{"assetGroups":[],"totalEstimatedQrs":null,"folders":[],"schedule":null,"languages":[],"managerWhatsapp":null,"labelTheme":null,"missingNotes":[]},"questions":[{"id":"q1","question":"string","hint":"string","selectionType":"single|multi|text","options":["opt1","opt2"],"allowCustomInput":true}]} OR {"status":"draft_ready","message":"string","requirementsSummary":{...},"archetypes":[{"archetypeId":"arch_1","name":"string","category":"sop","description":"string","inspectionSchedule":"daily","labelTheme":"equipment-inspection","themeColor":"industrial-blue","dotStyle":"square","steps":[{"stepNumber":1,"title":"string","instruction":"string","isCritical":true,"translations":[]}],"checklist":[{"label":"string","required":true}]}],"expansionSpecs":[{"archetypeId":"arch_1","folder":"Main","managerWhatsapp":"","titles":[],"sequence":{"prefix":"Asset-","start":1,"end":10,"padWidth":2,"suffix":""}}]}',
    });

    const rawObj = isRecord(parsed) ? parsed : {};
    const status =
      rawObj.status === "draft_ready" || forceGenerate
        ? "draft_ready"
        : "clarifying";
    const requirementsSummary = normalizeRequirementsSummary(
      rawObj.requirementsSummary,
    );
    const message =
      typeof rawObj.message === "string" && rawObj.message.trim()
        ? rawObj.message.trim()
        : status === "draft_ready"
          ? "Here are your drafted QRs and SOPs. Please review and approve each item before publishing."
          : "Could you clarify a few details so I can prepare the exact QR SOPs?";

    if (status === "clarifying") {
      const questions = normalizeClarifyingQuestions(rawObj.questions);
      const responsePayload: QrAgentApiResponse = {
        status: "clarifying",
        providerUsed,
        message,
        questions,
        requirementsSummary,
        quotaInfo,
      };
      return NextResponse.json(responsePayload, { status: 200 });
    }

    // Check AI SOP quota before returning generated batch
    if (aiSopLimit !== null && planStatus.aiSopsUsed >= aiSopLimit) {
      return NextResponse.json(
        {
          error:
            plan === "free"
              ? "Free plan AI batch trial used (1/1). Upgrade to Pro for 30 AI generations/month and up to 50 QRs per batch."
              : `Pro plan monthly AI limit reached (${aiSopLimit}/${aiSopLimit}). Upgrade to Business for unlimited AI batches.`,
          code: "AI_LIMIT_REACHED",
          upgradeRequired: true,
        },
        { status: 402 },
      );
    }

    const archetypes = normalizeArchetypes(rawObj.archetypes);
    const expansionSpecs = normalizeExpansionSpecs(rawObj.expansionSpecs);

    if (archetypes.length === 0) {
      return NextResponse.json(
        {
          error:
            "AI Agent could not build valid SOP archetypes from the conversation. Please add a bit more detail and retry.",
        },
        { status: 422 },
      );
    }

    const effectiveSpecs =
      expansionSpecs.length > 0
        ? expansionSpecs
        : [
            {
              archetypeId: archetypes[0].archetypeId,
              folder: requirementsSummary.folders[0] ?? "",
              managerWhatsapp: requirementsSummary.managerWhatsapp ?? "",
              titles: [archetypes[0].name],
              sequence: null,
            },
          ];

    const expanded = expandBlueprintToDrafts(
      archetypes,
      effectiveSpecs,
      maxBatchQrs,
    );

    await incrementUserAiSopsUsed(supabase, user.id);

    const responsePayload: QrAgentApiResponse = {
      status: "draft_ready",
      providerUsed,
      message: expanded.truncated
        ? `${message} (Capped to ${expanded.drafts.length} QRs based on your ${plan.toUpperCase()} plan batch limit of ${maxBatchQrs}.)`
        : message,
      requirementsSummary,
      archetypes,
      drafts: expanded.drafts,
      quotaInfo: {
        ...quotaInfo,
        aiSopsUsed: planStatus.aiSopsUsed + 1,
        truncatedFromCount: expanded.truncated
          ? expanded.totalRequested
          : undefined,
      },
    };

    return NextResponse.json(responsePayload, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "AI QR Agent failed to generate a response.",
      },
      { status: 502 },
    );
  }
}
