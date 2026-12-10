import { NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/ai/gemini";
import { getGroqApiKey } from "@/lib/ai/groq";
import { checkAgentChatRateLimit } from "@/lib/billing/rate-limit";

const GROQ_AUDIO_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const GROQ_WHISPER_MODEL =
  process.env.GROQ_WHISPER_MODEL || "whisper-large-v3-turbo";
const MAX_AUDIO_BYTES = 15 * 1024 * 1024;

export async function POST(request: Request) {
  const user = await requireAuthenticatedUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to use voice-to-text dictation." },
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

  const apiKey = getGroqApiKey();
  if (!apiKey) {
    return NextResponse.json(
      { error: "Voice transcription is not configured on this server." },
      { status: 503 },
    );
  }

  let incomingForm: FormData;
  try {
    incomingForm = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data with an audio file." },
      { status: 400 },
    );
  }

  const file = incomingForm.get("audio") ?? incomingForm.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json(
      { error: "Missing audio recording." },
      { status: 400 },
    );
  }

  if (file.size > MAX_AUDIO_BYTES) {
    return NextResponse.json(
      { error: "Audio recording exceeds 15MB limit." },
      { status: 413 },
    );
  }

  const groqForm = new FormData();
  groqForm.append("file", file, file.name || "recording.webm");
  groqForm.append("model", GROQ_WHISPER_MODEL);
  groqForm.append("response_format", "json");
  groqForm.append(
    "prompt",
    "Industrial equipment, refinery, factory, warehouse, kitchen SOPs, English, Hindi, Hinglish.",
  );

  try {
    const res = await fetch(GROQ_AUDIO_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: groqForm,
    });

    const data = (await res.json().catch(() => null)) as {
      text?: string;
      error?: { message?: string };
    } | null;

    if (!res.ok) {
      return NextResponse.json(
        {
          error:
            data?.error?.message ||
            `Transcription failed with status ${res.status}.`,
        },
        { status: 502 },
      );
    }

    return NextResponse.json(
      {
        text: typeof data?.text === "string" ? data.text.trim() : "",
        model: GROQ_WHISPER_MODEL,
      },
      { status: 200 },
    );
  } catch {
    return NextResponse.json(
      { error: "Failed to reach transcription service." },
      { status: 502 },
    );
  }
}
