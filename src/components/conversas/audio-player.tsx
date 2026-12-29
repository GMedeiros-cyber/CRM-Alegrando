"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { Play, Pause, Mic } from "lucide-react";
import { cn } from "@/lib/utils";

interface AudioPlayerProps {
  src: string;
  className?: string;
  /**
   * Duração em segundos vinda do servidor (ex: metadata.audioSeconds do
   * Evolution/Z-API). Usado como inicial até o `<audio>` decodificar o header.
   * Para Opus do WhatsApp, o header costuma chegar sem duration → sem isso,
   * o player ficava em 0:00 até o usuário apertar play.
   */
  initialDuration?: number;
}

const SPEED_CYCLE = [1, 1.5, 2] as const;
type Speed = (typeof SPEED_CYCLE)[number];

function formatTime(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function AudioPlayer({ src, className, initialDuration }: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(initialDuration ?? 0);
  const [speed, setSpeed] = useState<Speed>(1);
  const [isSeeking, setIsSeeking] = useState(false);
  const infinityFixApplied = useRef(false);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = speed;
  }, [speed]);

  const onLoadedMetadata = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isFinite(audio.duration) && audio.duration > 0) {
      setDuration(audio.duration);
      return;
    }
    // Áudios do WhatsApp (OGG/Opus) chegam frequentemente com `duration =
    // Infinity` porque o header não traz duração. Truque conhecido: seek pra um
    // valor enorme força o browser a percorrer o stream e descobrir o tamanho
    // real. Depois voltamos o currentTime pra 0 e capturamos o `durationchange`.
    if (infinityFixApplied.current) return;
    infinityFixApplied.current = true;
    const onDurationChange = () => {
      if (isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
        audio.currentTime = 0;
        audio.removeEventListener("durationchange", onDurationChange);
      }
    };
    audio.addEventListener("durationchange", onDurationChange);
    try {
      audio.currentTime = 1e101;
    } catch {
      audio.removeEventListener("durationchange", onDurationChange);
    }
  }, []);

  const onTimeUpdate = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || isSeeking) return;
    setCurrentTime(audio.currentTime);
  }, [isSeeking]);

  const onEnded = useCallback(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    if (audioRef.current) audioRef.current.currentTime = 0;
  }, []);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, []);

  const cycleSpeed = useCallback(() => {
    setSpeed((prev) => {
      const idx = SPEED_CYCLE.indexOf(prev);
      return SPEED_CYCLE[(idx + 1) % SPEED_CYCLE.length];
    });
  }, []);

  const seekFromEvent = useCallback((clientX: number) => {
    const bar = barRef.current;
    const audio = audioRef.current;
    if (!bar || !audio || !isFinite(audio.duration)) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1);
    const newTime = ratio * audio.duration;
    audio.currentTime = newTime;
    setCurrentTime(newTime);
  }, []);

  const onBarPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsSeeking(true);
    seekFromEvent(e.clientX);
  }, [seekFromEvent]);

  const onBarPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!isSeeking) return;
    seekFromEvent(e.clientX);
  }, [isSeeking, seekFromEvent]);

  const onBarPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.releasePointerCapture(e.pointerId);
    setIsSeeking(false);
  }, []);

  const progressPct = duration > 0 ? (currentTime / duration) * 100 : 0;
  const remaining = duration > 0 ? Math.max(duration - currentTime, 0) : 0;
  const displayTime = isPlaying || currentTime > 0 ? currentTime : remaining;

  return (
    <div
      className={cn(
        "flex w-[260px] max-w-full items-center gap-3",
        className
      )}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={onLoadedMetadata}
        onTimeUpdate={onTimeUpdate}
        onEnded={onEnded}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
      />

      <button
        type="button"
        onClick={togglePlay}
        className="flex items-center justify-center w-9 h-9 rounded-full bg-[#171614] hover:bg-[#2E2B27] active:scale-95 text-white shrink-0 outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9] dark:bg-white dark:text-[#171614]"
        aria-label={isPlaying ? "Pausar" : "Reproduzir"}
      >
        {isPlaying
          ? <Pause className="w-4 h-4" fill="currentColor" />
          : <Play className="w-4 h-4 translate-x-[1px]" fill="currentColor" />}
      </button>

      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <div
          ref={barRef}
          onPointerDown={onBarPointerDown}
          onPointerMove={onBarPointerMove}
          onPointerUp={onBarPointerUp}
          onPointerCancel={onBarPointerUp}
          className="relative h-1.5 cursor-pointer touch-none rounded-full bg-[#171614]/15 before:absolute before:-inset-y-3 before:inset-x-0 dark:bg-white/20"
        >
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-[#FF6B2C]"
            style={{ width: `${progressPct}%` }}
          />
          <div
            className="absolute top-1/2 w-3 h-3 -translate-y-1/2 -translate-x-1/2 rounded-full bg-[#FF6B2C] shadow-sm transition-opacity"
            style={{ left: `${progressPct}%`, opacity: duration > 0 ? 1 : 0 }}
          />
        </div>
        <div className="flex items-center justify-between text-[11.5px] text-[#676057] dark:text-[#C9C1B3] tabular-nums">
          <div className="flex items-center gap-1">
            <Mic className="w-3 h-3" />
            <span>{formatTime(displayTime)}</span>
          </div>
          <button
            type="button"
            onClick={cycleSpeed}
            className="relative rounded-full bg-[#171614]/10 px-2 py-0.5 font-bold text-[#171614] outline-none before:absolute before:-inset-2 hover:bg-[#171614]/15 focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9] dark:bg-white/15 dark:text-white"
            aria-label="Velocidade de reprodução"
          >
            {String(speed).replace(".", ",")}x
          </button>
        </div>
      </div>
    </div>
  );
}
