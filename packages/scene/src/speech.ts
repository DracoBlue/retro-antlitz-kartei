import type { Ctx2D } from "@retro-antlitz-kartei/generator";
import type { Scene } from "./types.js";
import { prepareScene, estimateDurationMs } from "./timing.js";
import { drawScene } from "./render.js";

/** Per-character voice selection for `speakScene`. */
export interface VoiceSpec {
  /** Voice name (or a substring), matched against `speechSynthesis.getVoices()`. */
  name?: string;
  lang?: string;
  pitch?: number;
  rate?: number;
}

export interface SpeakOptions {
  /** Voice per cast id. Missing ids get auto-assigned, distinct voices/pitches. */
  voices?: Record<string, VoiceSpec>;
  loop?: boolean;
  onLine?: (index: number, total: number) => void;
}

export interface SpeakHandle {
  stop: () => void;
  done: Promise<void>;
}

interface ResolvedVoice {
  voice?: SpeechSynthesisVoice;
  pitch: number;
  rate: number;
  lang?: string;
}

/** Word spans (string + starting char index) for boundary→word mapping. */
function wordSpans(text: string): { word: string; start: number }[] {
  const spans: { word: string; start: number }[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) spans.push({ word: m[0], start: m.index });
  return spans;
}

function wordIndexAtChar(spans: { start: number }[], charIndex: number): number {
  let idx = 0;
  for (let i = 0; i < spans.length; i++) {
    if (charIndex >= spans[i].start) idx = i;
    else break;
  }
  return idx;
}

/** Resolve voices once they're loaded (getVoices() is async on first call). */
function getVoicesReady(): Promise<SpeechSynthesisVoice[]> {
  const s = window.speechSynthesis;
  const now = s.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((res) => {
    const done = () => res(s.getVoices());
    s.addEventListener("voiceschanged", done, { once: true });
    setTimeout(() => res(s.getVoices()), 800);
  });
}

function resolveVoice(list: SpeechSynthesisVoice[], spec: VoiceSpec | undefined, fallbackIndex: number): ResolvedVoice {
  let voice: SpeechSynthesisVoice | undefined;
  if (spec?.name) {
    const n = spec.name.toLowerCase();
    voice = list.find((v) => v.name === spec.name) || list.find((v) => v.name.toLowerCase().includes(n));
  }
  if (!voice && spec?.lang) voice = list.find((v) => v.lang.toLowerCase().startsWith(spec.lang!.toLowerCase()));
  if (!voice && list.length) voice = list[fallbackIndex % list.length];
  // default: nudge pitch apart per character so two voices sound distinct even
  // if the OS only offers one voice.
  const pitch = spec?.pitch ?? (fallbackIndex % 2 === 0 ? 1.15 : 0.8);
  const rate = spec?.rate ?? 1;
  return { voice, pitch, rate, lang: spec?.lang ?? voice?.lang };
}

/**
 * Play a scene with **spoken** dialogue via the Web Speech API — each character
 * gets a different voice. Word-boundary events drive the karaoke highlight and
 * the talking mouth; a per-line safety timeout keeps things moving if an
 * environment has no voices / never fires `end`.
 *
 * Note: browser TTS audio can't be captured into the recording — this is for
 * live preview. Use an API TTS (audio buffer) to mux audio into the webm.
 */
export function speakScene(canvas: HTMLCanvasElement, scene: Scene, opts: SpeakOptions = {}): SpeakHandle {
  const ctx = canvas.getContext("2d") as Ctx2D | null;
  if (!ctx) throw new Error("scene: canvas has no 2D context");
  canvas.width = scene.size.w;
  canvas.height = scene.size.h;
  const prepared = prepareScene(scene);
  const synth = window.speechSynthesis;

  let stopped = false;
  let raf = 0;
  let lineIndex = -1;
  let lineStart = 0;
  let activeWord = -1;
  let spans: { word: string; start: number }[] = [];
  let speakingNow = false;
  let advanceTimer: ReturnType<typeof setTimeout> | undefined;
  let resolveDone: () => void = () => {};
  const done = new Promise<void>((r) => (resolveDone = r));

  const render = () => {
    if (stopped) return;
    const line = lineIndex >= 0 ? scene.lines[lineIndex] : null;
    const now = performance.now();
    // fallback highlight from elapsed time when no boundary events arrive
    let aw = activeWord;
    if (aw < 0 && line && spans.length) {
      const dur = estimateDurationMs(line.text);
      aw = Math.min(spans.length - 1, Math.floor(((now - lineStart) / dur) * spans.length));
    }
    drawScene(ctx, prepared, {
      who: line?.who ?? null,
      faceCamera: !!line?.faceCamera,
      shot: line?.shot ?? "wide",
      words: spans.map((s) => ({ word: s.word })),
      activeWord: aw,
      speaking: speakingNow,
      nowMs: now,
    });
    raf = requestAnimationFrame(render);
  };

  const finishOrLoop = () => {
    if (stopped) return;
    if (opts.loop) {
      speakLine(0);
    } else {
      stopped = true;
      if (raf) cancelAnimationFrame(raf);
      resolveDone();
    }
  };

  const speakLine = (i: number) => {
    if (stopped) return;
    if (i >= scene.lines.length) {
      finishOrLoop();
      return;
    }
    const line = scene.lines[i];
    lineIndex = i;
    lineStart = performance.now();
    activeWord = -1;
    spans = wordSpans(line.text);
    speakingNow = true;
    opts.onLine?.(i, scene.lines.length);

    let advanced = false;
    const next = () => {
      if (advanced) return;
      advanced = true;
      if (advanceTimer) clearTimeout(advanceTimer);
      speakingNow = false;
      speakLine(i + 1);
    };

    const rv = voices[line.who];
    const utter = new SpeechSynthesisUtterance(line.text);
    if (rv?.voice) utter.voice = rv.voice;
    if (rv?.lang) utter.lang = rv.lang;
    utter.pitch = rv?.pitch ?? 1;
    utter.rate = rv?.rate ?? 1;
    utter.onboundary = (e) => {
      if (e.name === "word" || e.name === undefined) activeWord = wordIndexAtChar(spans, e.charIndex);
    };
    utter.onend = next;
    utter.onerror = next;
    try {
      synth.speak(utter);
    } catch {
      /* fall through to timer */
    }
    // safety: advance even if voices are missing / end never fires
    advanceTimer = setTimeout(next, Math.round(estimateDurationMs(line.text) / (rv?.rate ?? 1)) + 700);
  };

  let voices: Record<string, ResolvedVoice> = {};
  getVoicesReady().then((list) => {
    if (stopped) return;
    const ids = Object.keys(scene.cast);
    ids.forEach((id, i) => (voices[id] = resolveVoice(list, opts.voices?.[id], i)));
    raf = requestAnimationFrame(render);
    speakLine(0);
  });

  return {
    stop: () => {
      stopped = true;
      if (raf) cancelAnimationFrame(raf);
      if (advanceTimer) clearTimeout(advanceTimer);
      try {
        synth.cancel();
      } catch {
        /* ignore */
      }
    },
    done,
  };
}
