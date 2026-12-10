import { NextResponse } from "next/server";
import {
  GEMINI_AGENT_MODEL,
  GEMINI_MODEL,
  getGeminiClient,
  requireAuthenticatedUser,
} from "@/lib/ai/gemini";
import { generateGroqVisionJson, getGroqApiKey } from "@/lib/ai/groq";
import { checkAgentChatRateLimit } from "@/lib/billing/rate-limit";

const MAX_SOP_FILE_BYTES = 10 * 1024 * 1024;
const MAX_EXTRACTED_CHARS = 12000;

const TEXT_EXTENSIONS = new Set([".txt", ".md", ".csv", ".json", ".tsv"]);

function isTextFile(file: File): boolean {
  if (file.type.startsWith("text/") || file.type === "application/json") {
    return true;
  }
  const lower = file.name.toLowerCase();
  return Array.from(TEXT_EXTENSIONS).some((ext) => lower.endsWith(ext));
}

function isSupportedBinarySop(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    file.type === "application/pdf" ||
    lower.endsWith(".pdf") ||
    file.type.startsWith("image/")
  );
}

export async function POST(request: Request) {
  const user = await requireAuthenticatedUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to import a previous SOP file." },
      { status: 401 },
    );
  }

  const rate = checkAgentChatRateLimit(user.id);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Too many requests. Wait ${rate.retryAfterSec}s before trying again.`,
      },
      { status: 429 },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data with an SOP file." },
      { status: 400 },
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json(
      { error: "Missing SOP file." },
      { status: 400 },
    );
  }

  if (file.size > MAX_SOP_FILE_BYTES) {
    return NextResponse.json(
      { error: "SOP file exceeds the 10MB limit." },
      { status: 413 },
    );
  }

  if (isTextFile(file)) {
    const rawText = (await file.text()).trim();
    if (!rawText) {
      return NextResponse.json(
        { error: "Uploaded SOP file is empty." },
        { status: 400 },
      );
    }
    return NextResponse.json(
      {
        fileName: file.name,
        extractedText: rawText.slice(0, MAX_EXTRACTED_CHARS),
      },
      { status: 200 },
    );
  }

  if (!isSupportedBinarySop(file)) {
    return NextResponse.json(
      {
        error:
          "Unsupported file type. Upload a PDF, image scan (PNG/JPG), or text/CSV/Markdown SOP.",
      },
      { status: 400 },
    );
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const base64Data = bytes.toString("base64");
  const mimeType =
    file.type ||
    (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg");

  const extractPrompt =
    "Extract the complete Standard Operating Procedure (SOP), equipment names, numbered steps, safety warnings, and checklist items from this document into clean, structured plain text so it can be used to create operational QR codes.";

  if (process.env.GEMINI_API_KEY?.trim()) {
    const ai = getGeminiClient();
    for (const model of Array.from(new Set([GEMINI_AGENT_MODEL, GEMINI_MODEL]))) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
            { text: extractPrompt },
          ],
          config: { temperature: 0.1 },
        });
        const text = res.text?.trim();
        if (text) {
          return NextResponse.json(
            {
              fileName: file.name,
              extractedText: text.slice(0, MAX_EXTRACTED_CHARS),
            },
            { status: 200 },
          );
        }
      } catch {
        // Try next model or Groq Vision fallback
      }
    }
  }

  if (mimeType.startsWith("image/") && getGroqApiKey()) {
    try {
      const parsed = await generateGroqVisionJson({
        prompt: `${extractPrompt} Return JSON: {"extractedText": "..."}`,
        images: [{ base64Data, mimeType }],
      });
      const text =
        typeof parsed === "object" &&
        parsed !== null &&
        "extractedText" in parsed &&
        typeof (parsed as { extractedText?: unknown }).extractedText === "string"
          ? (parsed as { extractedText: string }).extractedText.trim()
          : "";
      if (text) {
        return NextResponse.json(
          {
            fileName: file.name,
            extractedText: text.slice(0, MAX_EXTRACTED_CHARS),
          },
          { status: 200 },
        );
      }
    } catch {
      // Fall through to error
    }
  }

  return NextResponse.json(
    {
      error:
        "Could not extract text from this SOP file. Try a clearer image, PDF, or TXT/CSV file.",
    },
    { status: 502 },
  );
}
