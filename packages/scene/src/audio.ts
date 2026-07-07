import type { WordTiming } from "./types.js";

/**
 * Render a chip-tune "beep voice" for a line into an AudioBuffer: a gated tone
 * at `freq` Hz that plays during each word and is silent between them, with a
 * tiny attack/release to avoid clicks and a little per-word pitch wobble. A
 * placeholder until real TTS audio is plugged into {@link recordSceneWithAudio}.
 */
export function beepBuffer(actx: BaseAudioContext, durationMs: number, words: WordTiming[], freq: number): AudioBuffer {
  const sr = actx.sampleRate;
  const len = Math.max(1, Math.ceil((sr * durationMs) / 1000));
  const buf = actx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  const ramp = Math.max(1, Math.floor(sr * 0.006)); // 6ms attack/release
  for (const w of words) {
    const s0 = Math.max(0, Math.floor((sr * w.start) / 1000));
    const s1 = Math.min(len, Math.floor((sr * (w.end - 20)) / 1000));
    if (s1 <= s0) continue;
    const f = freq * (0.95 + 0.1 * ((w.start / 97) % 1)); // subtle wobble per word
    for (let i = s0; i < s1; i++) {
      const tt = (i - s0) / sr;
      const env = Math.min(1, (i - s0) / ramp) * Math.min(1, (s1 - i) / ramp);
      const ph = 2 * Math.PI * f * tt;
      // sine + a touch of square for a chunky retro timbre
      d[i] = env * 0.22 * (Math.sin(ph) * 0.7 + Math.sign(Math.sin(ph)) * 0.3);
    }
  }
  return buf;
}

/** Default beep frequencies (Hz) cycled across cast members. */
export const BEEP_FREQS = [261.63, 196.0, 329.63, 164.81];
