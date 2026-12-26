"use client";

import { Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Segments } from "@/components/ui/segments";
import { cn } from "@/lib/utils";

export const SPEEDS = ["1", "2", "4"] as const;
export type Speed = (typeof SPEEDS)[number];
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

export function Playback({ time, playing, done, speed, onPlay, onReset, onSpeed, className }: { time: number; playing: boolean; done: boolean; speed: Speed; onPlay: () => void; onReset: () => void; onSpeed: (speed: Speed) => void; className?: string }) {
  const name = done ? "Run it again" : playing ? "Pause" : "Play";
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <Button size="icon" className="size-12 rounded-full" aria-label={name} title={`${name} (Space)`} onClick={onPlay}>{done ? <RotateCcw className="size-5!" /> : playing ? <Pause className="size-5!" fill="currentColor" /> : <Play className="size-5! translate-x-px" fill="currentColor" />}</Button>
      <div>
        <p className="num text-xl leading-tight" role="timer" aria-label="Time since the alarm">{clock(time)}</p>
        <div className="mt-1 flex items-center gap-1">
          <Segments label="Speed" value={speed} options={SPEEDS.map((value) => ({ value, name: `${value}×` }))} onChange={onSpeed} className="p-0.5 [&_button]:h-6 [&_button]:px-2 [&_button]:text-xs" />
          <Button variant="ghost" size="icon" className="size-7" aria-label="Start over" title="Start over" onClick={onReset}><RotateCcw /></Button>
        </div>
      </div>
    </div>
  );
}
