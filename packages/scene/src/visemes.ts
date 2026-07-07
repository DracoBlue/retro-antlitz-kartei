import type { PartId } from "@retro-antlitz-kartei/generator";
import { wordAt, type TimedLine } from "./timing.js";

/** A coarse mouth shape while speaking. */
export type Viseme = "rest" | "open" | "wide" | "round";

/** Map each viseme to one of the generator's existing mouths. */
export const VISEME_MOUTH: Record<Viseme, PartId<"mouth">> = {
  rest: "line",
  open: "scream",
  wide: "grin",
  round: "pout",
};

/**
 * Pick a viseme for line-local time `localT` (ms): closed between words, and a
 * simple open/wide/round flap while a word is active. Good enough to read as
 * talking; swap for real phoneme timing once TTS provides it.
 */
export function visemeAt(line: TimedLine, localT: number): Viseme {
  const i = wordAt(line, localT);
  if (i < 0) return "rest";
  const w = line.words[i];
  if (localT >= w.end - 40) return "rest"; // brief close at each word end
  const seq: Viseme[] = ["open", "wide", "round", "open"];
  return seq[Math.floor((localT - w.start) / 110) % seq.length];
}
