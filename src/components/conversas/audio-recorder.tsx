"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Trash2, Square } from "lucide-react";
import { cn } from "@/lib/utils";
import type OpusRecorder from "opus-recorder";

interface AudioRecorderProps {
  disabled?: boolean;
  onRecorded: (file: File, previewUrl: string) => void;
  onRecordingChange?: (isRecording: boolean) => void;
  onError?: (message: string) => void;
  /** Classe do botão do microfone. */
  className?: string;
}

type Mode = "idle" | "recording";

// Worker WASM do opus-recorder, servido de /public (copiado de
// node_modules/opus-recorder/dist/). Gera OGG/Opus NATIVO no browser — o
// MediaRecorder do Chrome só faz WebM/Opus, e a Z-API não transcodifica WebM,
// resultando em voice note 00:00. Com OGG real o WhatsApp renderiza a duração e
// o waveform corretamente.
const ENCODER_PATH = "/opus/encoderWorker.min.js";

function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function AudioRecorder({ disabled, onRecorded, onRecordingChange, onError, className }: AudioRecorderProps) {
  const [mode, setMode] = useState<Mode>("idle");
  const [elapsed, setElapsed] = useState(0);

  const recorderRef = useRef<OpusRecorder | null>(null);
  const chunksRef = useRef<Uint8Array[]>([]);
  const startedAtRef = useRef<number>(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    onRecordingChange?.(mode === "recording");
  }, [mode, onRecordingChange]);

  const cleanup = useCallback(() => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    const rec = recorderRef.current;
    if (rec) {
      try { rec.close(); } catch { /* ignore */ }
    }
    recorderRef.current = null;
    chunksRef.current = [];
  }, []);

  useEffect(() => () => cleanup(), [cleanup]);

  const startRecording = useCallback(async () => {
    if (disabled || mode !== "idle") return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      onError?.("Gravação de áudio não suportada neste navegador.");
      return;
    }

    try {
      // Import dinâmico: opus-recorder é client-only e carrega o worker WASM.
      const { default: Recorder } = await import("opus-recorder");

      const rec = new Recorder({
        encoderPath: ENCODER_PATH,
        numberOfChannels: 1,
        encoderApplication: 2048, // VOIP — otimizado pra voz
        encoderSampleRate: 48000,
        streamPages: false, // recebe o arquivo OGG completo no fim
      });
      recorderRef.current = rec;
      chunksRef.current = [];
      cancelledRef.current = false;

      rec.ondataavailable = (typedArray: Uint8Array) => {
        if (typedArray && typedArray.length > 0) {
          // Cópia: o buffer do worker pode ser reaproveitado após o callback.
          chunksRef.current.push(new Uint8Array(typedArray));
        }
      };

      rec.onstop = () => {
        const wasCancelled = cancelledRef.current;
        const collected = chunksRef.current.slice();
        const durationMs = Date.now() - startedAtRef.current;
        if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
        recorderRef.current = null;
        chunksRef.current = [];
        setMode("idle");
        setElapsed(0);
        // Descarta cancelamentos e gravações vazias/curtíssimas.
        if (wasCancelled || collected.length === 0 || durationMs < 300) return;

        const blob = new Blob(collected as BlobPart[], { type: "audio/ogg" });
        const file = new File([blob], `gravacao-${Date.now()}.ogg`, { type: "audio/ogg" });
        const previewUrl = URL.createObjectURL(blob);
        onRecorded(file, previewUrl);
      };

      await rec.start();
      startedAtRef.current = Date.now();
      setElapsed(0);
      setMode("recording");
      timerRef.current = setInterval(() => {
        setElapsed(Date.now() - startedAtRef.current);
      }, 200);
    } catch (err) {
      const msg = err instanceof Error && (err.name === "NotAllowedError" || err.name === "SecurityError")
        ? "Permissão de microfone negada."
        : "Não foi possível iniciar a gravação.";
      onError?.(msg);
      cleanup();
      setMode("idle");
    }
  }, [disabled, mode, onRecorded, onError, cleanup]);

  const stopRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (!rec) return;
    cancelledRef.current = false;
    // stop() finaliza o OGG → dispara ondataavailable (arquivo completo) → onstop.
    rec.stop().catch(() => {
      cleanup();
      setMode("idle");
      setElapsed(0);
    });
  }, [cleanup]);

  const cancelRecording = useCallback(() => {
    const rec = recorderRef.current;
    cancelledRef.current = true;
    if (rec) {
      rec.stop().catch(() => {
        cleanup();
        setMode("idle");
        setElapsed(0);
      });
    } else {
      cleanup();
      setMode("idle");
      setElapsed(0);
    }
  }, [cleanup]);

  if (mode === "recording") {
    return (
      <div role="status" className="flex h-[52px] flex-1 items-center gap-2 px-1">
        <button
          type="button"
          onClick={cancelRecording}
          className="flex h-11 w-11 items-center justify-center rounded-full text-[#171614] outline-none transition-colors hover:bg-[#E6DDCD] focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9] dark:text-[#cbd5e1] dark:hover:bg-[#2d3347]"
          title="Cancelar gravação"
          aria-label="Cancelar gravação"
        >
          <Trash2 className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75 animate-ping" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500" />
          </span>
          <span className="text-[14px] font-semibold text-[#171614] dark:text-white tabular-nums">
            Gravando {formatElapsed(elapsed)}
          </span>
        </div>
        <button
          type="button"
          onClick={stopRecording}
          className="flex h-11 shrink-0 items-center gap-2 rounded-[14px] bg-[#171614] px-4 text-[13px] font-bold text-white outline-none transition-colors hover:bg-[#2E2B27] focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9] dark:bg-white dark:text-[#171614]"
          title="Finalizar gravação"
          aria-label="Finalizar gravação"
        >
          {/* Aqui só termina: a pessoa ouve antes de enviar. O avião dizia o contrário. */}
          <Square className="h-3.5 w-3.5 fill-current" />
          Parar e ouvir
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={startRecording}
      disabled={disabled}
      className={cn("flex h-10 w-10 shrink-0 items-center justify-center", className)}
      title="Gravar áudio"
      aria-label="Gravar áudio"
    >
      <Mic className="h-[18px] w-[18px]" />
    </button>
  );
}
