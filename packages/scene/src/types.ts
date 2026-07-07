import type { AvatarConfig, Ctx2D } from "@retro-antlitz-kartei/generator";

/** One word's timing within a line, in milliseconds relative to the line start. */
export interface WordTiming {
  word: string;
  start: number;
  end: number;
}

/**
 * Camera framing for a line:
 * - `"wide"` — both characters, facing each other (default);
 * - `"front"` — both characters, facing the camera;
 * - `{ closeup: id }` — a single character, large and centred.
 */
export type Shot = "wide" | "front" | { closeup: string };

/** A single spoken line of the dialogue. */
export interface Line {
  /** Cast id of the speaker. */
  who: string;
  /** What they say (also used for karaoke captions). */
  text: string;
  /** Camera framing for this line. Default `"wide"`. */
  shot?: Shot;
  /**
   * Per-word timings (from TTS metadata later). When omitted they are
   * synthesized from `text` and the line duration.
   */
  words?: WordTiming[];
  /** Line duration in ms. When omitted it is estimated from `text`. */
  durationMs?: number;
  /** The speaker turns to face the camera (front) for this line. */
  faceCamera?: boolean;
}

/** Direction a character slides from/to on entrance/exit (`"fade"` = no slide). */
export type Side = "left" | "right" | "top" | "bottom" | "fade";

/** A character placed in the scene. */
export interface CastMember {
  config: AvatarConfig;
  /** Centre x of the sprite in scene pixels. */
  x: number;
  /** Feet/baseline y in scene pixels. */
  y: number;
  /** Resting facing — toward the partner. Speakers may turn to the camera per line. */
  view: "left" | "right";
  /** Pixels per sprite cell (a 32×40 sprite becomes `32*scale × 40*scale`). */
  scale: number;
  /** Absolute scene time (ms) at which the character slides/fades in. Hidden before it. */
  enterMs?: number;
  /** Where the entrance slides from. Default `"fade"`. */
  enterFrom?: Side;
  /** Absolute scene time (ms) at which the character slides/fades out. Hidden after it. */
  exitMs?: number;
  /** Where the exit slides to. Default = `enterFrom`. */
  exitTo?: Side;
}

/** Draw the background for time `t` (ms), or a solid hex colour. */
export type Background = string | ((ctx: Ctx2D, w: number, h: number, t: number) => void);

/** An overlay/underlay drawn every frame (furniture, badges, particles, vignette…). */
export interface Prop {
  /** Paint the prop for time `t` (ms). */
  draw: (ctx: Ctx2D, w: number, h: number, t: number) => void;
  /** Draw behind the characters instead of in front. Default `false` (front). */
  behind?: boolean;
}

/** A full talking-head scene: canvas size, background, cast and dialogue. */
export interface Scene {
  size: { w: number; h: number };
  background: Background;
  cast: Record<string, CastMember>;
  lines: Line[];
  /** Optional prop layers drawn under/over the cast. */
  props?: Prop[];
}
