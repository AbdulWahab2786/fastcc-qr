"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Mic, X } from "lucide-react";

interface VoiceMicButtonProps {
  onTranscript: (text: string) => void;
  onError?: (message: string) => void;
  onRecordingStateChange?: (recording: boolean) => void;
  disabled?: boolean;
}

const WAVE_BAR_COUNT = 16;
const IDLE_BARS = Array.from({ length: WAVE_BAR_COUNT }, () => 0.18);

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function VoiceMicButton({
  onTranscript,
  onError,
  onRecordingStateChange,
  disabled = false,
}: VoiceMicButtonProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [bars, setBars] = useState<number[]>(IDLE_BARS);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const cancelledRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  function stopAudioAnalyser() {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setBars(IDLE_BARS);
  }

  useEffect(() => {
    if (!isRecording) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      stopAudioAnalyser();
    };
  }, []);

  async function transcribeBlob(blob: Blob, mimeType: string) {
    setIsTranscribing(true);
    try {
      const ext = mimeType.includes("mp4")
        ? "m4a"
        : mimeType.includes("ogg")
          ? "ogg"
          : "webm";
      const form = new FormData();
      form.append("audio", blob, `voice-note.${ext}`);

      const res = await fetch("/api/ai/transcribe", {
        method: "POST",
        body: form,
      });

      const data = (await res.json().catch(() => null)) as {
        text?: string;
        error?: string;
      } | null;

      if (!res.ok) {
        onError?.(
          data?.error ||
            (res.status === 401
              ? "Sign in to use voice dictation."
              : "Voice transcription failed."),
        );
        return;
      }

      const transcript = data?.text?.trim() ?? "";
      if (!transcript) {
        onError?.("No speech detected. Please try speaking clearly.");
        return;
      }
      onTranscript(transcript);
    } catch {
      onError?.("Network error while transcribing audio.");
    } finally {
      setIsTranscribing(false);
    }
  }

  function startAudioAnalyser(stream: MediaStream) {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      audioCtxRef.current = ctx;

      const updateFrame = () => {
        analyser.getByteFrequencyData(dataArray);
        const nextBars: number[] = [];
        const step = Math.max(1, Math.floor(dataArray.length / WAVE_BAR_COUNT));
        for (let i = 0; i < WAVE_BAR_COUNT; i += 1) {
          const idx = Math.min(dataArray.length - 1, i * step);
          const norm = Math.max(0.15, Math.min(1, dataArray[idx] / 190));
          nextBars.push(norm);
        }
        setBars(nextBars);
        rafRef.current = requestAnimationFrame(updateFrame);
      };

      rafRef.current = requestAnimationFrame(updateFrame);
    } catch {
      // Fall back to static bars if Web Audio API is unavailable
    }
  }

  async function startRecording() {
    if (disabled || isRecording || isTranscribing) return;
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      onError?.("Voice recording is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      cancelledRef.current = false;

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const usedMime = recorder.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: usedMime });
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        stopAudioAnalyser();

        if (!cancelledRef.current && blob.size > 0) {
          void transcribeBlob(blob, usedMime);
        }
      };

      recorderRef.current = recorder;
      setElapsedSec(0);
      setIsRecording(true);
      onRecordingStateChange?.(true);
      startAudioAnalyser(stream);
      recorder.start();
    } catch {
      onError?.(
        "Microphone access denied. Allow mic permission in your browser to dictate.",
      );
    }
  }

  function finishRecording(cancel: boolean) {
    if (!isRecording || !recorderRef.current) return;
    cancelledRef.current = cancel;
    setIsRecording(false);
    onRecordingStateChange?.(false);
    recorderRef.current.stop();
  }

  if (isRecording) {
    return (
      <div
        role="status"
        aria-label="Recording voice input"
        className="flex items-center gap-2.5 rounded-full bg-ink px-3 py-1.5 text-surface shadow-md"
      >
        <button
          type="button"
          onClick={() => finishRecording(true)}
          aria-label="Cancel voice recording"
          title="Cancel recording"
          className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-surface/80 transition-colors hover:bg-white/20 hover:text-surface"
        >
          <X className="h-3.5 w-3.5" />
        </button>

        <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-alert-red" />

        {/* Wispr Flow-style reactive waveform */}
        <div
          aria-hidden="true"
          className="flex h-5 items-center gap-[2.5px]"
        >
          {bars.map((level, idx) => (
            <span
              key={idx}
              className="w-[2.5px] rounded-full bg-action-green transition-[height] duration-75"
              style={{ height: `${Math.round(level * 18)}px` }}
            />
          ))}
        </div>

        <span className="font-mono text-[11px] tabular-nums text-surface/85">
          {formatTimer(elapsedSec)}
        </span>

        <button
          type="button"
          onClick={() => finishRecording(false)}
          aria-label="Finish and transcribe"
          title="Done — transcribe"
          className="flex h-6 w-6 items-center justify-center rounded-full bg-action-green text-white transition-opacity hover:opacity-90"
        >
          <Check className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  if (isTranscribing) {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-full border border-utility-blue/30 bg-utility-blue/10 px-2.5 py-1.5 text-[11px] font-medium text-utility-blue">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        <span>Transcribing...</span>
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => void startRecording()}
      title="Dictate in English, Hindi, or Hinglish"
      aria-label="Start voice dictation"
      className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-canvas-muted hover:text-ink disabled:opacity-40"
    >
      <Mic className="h-4 w-4" />
    </button>
  );
}
