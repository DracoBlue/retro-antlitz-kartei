import type { SpriteCanvas } from "@retro-antlitz-kartei/generator";
import type { Line, Scene, WordTiming } from "./types.js";

/** A line resolved onto the absolute timeline (ms). */
export interface TimedLine {
  line: Line;
  who: string;
  startMs: number;
  endMs: number;
  words: WordTiming[];
}

/** A scene with its timeline computed and a sprite cache, ready to render. */
export interface PreparedScene {
  scene: Scene;
  lines: TimedLine[];
  durationMs: number;
  /** Cache of composed sprites, keyed by `member|view|mouth`. */
  cache: Map<string, SpriteCanvas>;
}

/** Rough spoken duration of a line from its text (~150 wpm feel). */
export function estimateDurationMs(text: string): number {
  const chars = text.trim().length;
  return Math.max(900, Math.round(chars * 55 + 300));
}

/** Split text into evenly-ish weighted word timings across `durationMs`. */
export function synthWords(text: string, durationMs: number): WordTiming[] {
  const raw = text.trim().split(/\s+/).filter(Boolean);
  if (!raw.length) return [];
  const weights = raw.map((w) => w.length + 1);
  const total = weights.reduce((a, b) => a + b, 0);
  let acc = 0;
  return raw.map((word, i) => {
    const start = acc;
    acc += (weights[i] / total) * durationMs;
    return { word, start: Math.round(start), end: Math.round(acc) };
  });
}

/** Resolve a scene's lines onto an absolute timeline and prep a sprite cache. */
export function prepareScene(scene: Scene): PreparedScene {
  let cursor = 0;
  const lines: TimedLine[] = scene.lines.map((line) => {
    const durationMs = line.durationMs ?? estimateDurationMs(line.text);
    const words = line.words ?? synthWords(line.text, durationMs);
    const startMs = cursor;
    cursor += durationMs;
    return { line, who: line.who, startMs, endMs: cursor, words };
  });
  return { scene, lines, durationMs: cursor, cache: new Map() };
}

/** Total scene duration in ms. */
export function sceneDuration(scene: Scene): number {
  return prepareScene(scene).durationMs;
}

/** The line active at time `t` (ms). Clamps to the last line past the end. */
export function lineAt(prepared: PreparedScene, t: number): TimedLine | null {
  const { lines } = prepared;
  if (!lines.length) return null;
  if (t >= prepared.durationMs) return lines[lines.length - 1];
  for (const l of lines) if (t >= l.startMs && t < l.endMs) return l;
  return t < 0 ? null : lines[0];
}

/** Index of the word active at line-local time `localT` (ms), or -1. */
export function wordAt(line: TimedLine, localT: number): number {
  for (let i = 0; i < line.words.length; i++) {
    if (localT >= line.words[i].start && localT < line.words[i].end) return i;
  }
  return localT >= (line.words[line.words.length - 1]?.end ?? 0) ? line.words.length - 1 : -1;
}
