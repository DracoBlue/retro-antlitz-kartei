import type { Scene } from "./types.js";
import { prepareScene, type PreparedScene } from "./timing.js";
import { renderFrame } from "./render.js";
import { speakScene, type SpeakOptions } from "./speech.js";
import { beepBuffer, BEEP_FREQS } from "./audio.js";

/**
 * Pick the best supported webm codec. With `audio`, prefer codec strings that
 * include opus — otherwise MediaRecorder drops the audio track and the webm
 * ends up video-only.
 */
function pickMime(pref?: string, audio = false): string {
  const av = audio
    ? ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm;codecs=h264,opus", "video/webm"]
    : ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  for (const m of [pref, ...av]) {
    if (m && typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) return m;
  }
  return "video/webm";
}

/** Drive `renderFrame` from wall-clock time until the scene ends. */
function playLoop(
  ctx: CanvasRenderingContext2D,
  prepared: PreparedScene,
  onProgress?: (fraction: number) => void,
): Promise<void> {
  return new Promise((resolve) => {
    let start: number | undefined;
    const frame = (now: number) => {
      if (start === undefined) start = now;
      const t = now - start;
      renderFrame(ctx, prepared, t);
      onProgress?.(Math.min(1, t / prepared.durationMs));
      if (t >= prepared.durationMs) {
        resolve();
        return;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

export interface RecordOptions {
  fps?: number;
  mimeType?: string;
  onProgress?: (fraction: number) => void;
}

/**
 * Record a scene to a webm Blob in the browser: captures the canvas stream and
 * plays the scene in real time (MediaRecorder is realtime). Size the canvas to
 * the scene resolution before calling. Audio muxing comes with TTS later.
 */
export async function recordScene(canvas: HTMLCanvasElement, scene: Scene, opts: RecordOptions = {}): Promise<Blob> {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("scene: canvas has no 2D context");
  canvas.width = scene.size.w;
  canvas.height = scene.size.h;
  const prepared = prepareScene(scene);
  const stream = canvas.captureStream(opts.fps ?? 30);
  const mimeType = pickMime(opts.mimeType);
  const rec = new MediaRecorder(stream, { mimeType });
  const chunks: BlobPart[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  rec.start();
  await playLoop(ctx, prepared, opts.onProgress);
  await new Promise<void>((resolve) => {
    rec.onstop = () => resolve();
    rec.stop();
  });
  return new Blob(chunks, { type: mimeType });
}

/**
 * Grab the current tab's audio (which includes `speechSynthesis` output) via
 * `getDisplayMedia`. Chrome shows a share picker — `preferCurrentTab` pre-selects
 * this tab; the user must keep "Share tab audio" ticked. Returns the audio track
 * (the display video track is stopped — we use the canvas for video).
 */
async function captureTabAudio(): Promise<MediaStreamTrack> {
  const md = navigator.mediaDevices as MediaDevices & {
    getDisplayMedia(c: unknown): Promise<MediaStream>;
  };
  const display = await md.getDisplayMedia({ video: true, audio: true, preferCurrentTab: true });
  display.getVideoTracks().forEach((t) => t.stop());
  const audio = display.getAudioTracks()[0];
  if (!audio) throw new Error('No tab audio — tick "Share tab audio" in the picker.');
  return audio;
}

export interface RecordSpokenOptions extends RecordOptions {
  voices?: SpeakOptions["voices"];
  onLine?: SpeakOptions["onLine"];
}

/**
 * Record a scene **with spoken dialogue** to a webm Blob: captures the tab's
 * audio (the `speechSynthesis` voices) alongside the canvas video. Chrome only.
 * Triggers a tab-share prompt (browser TTS can't be captured any other way).
 */
export async function recordSceneSpoken(
  canvas: HTMLCanvasElement,
  scene: Scene,
  opts: RecordSpokenOptions = {},
): Promise<Blob> {
  canvas.width = scene.size.w;
  canvas.height = scene.size.h;
  const audioTrack = await captureTabAudio();
  const stream = new MediaStream([...canvas.captureStream(opts.fps ?? 30).getVideoTracks(), audioTrack]);
  const mimeType = pickMime(opts.mimeType, true);
  const rec = new MediaRecorder(stream, { mimeType });
  const chunks: BlobPart[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  rec.start();
  try {
    const sp = speakScene(canvas, scene, { voices: opts.voices, onLine: opts.onLine });
    await sp.done;
  } finally {
    await new Promise<void>((resolve) => {
      rec.onstop = () => resolve();
      rec.stop();
    });
    audioTrack.stop();
  }
  return new Blob(chunks, { type: mimeType });
}

export interface RecordAudioOptions extends RecordOptions {
  /** Beep frequency (Hz) per cast id; auto-assigned from a palette if missing. */
  freqs?: Record<string, number>;
}

/**
 * Record a scene to a webm **with audio muxed via an AudioContext** — reliable
 * (unlike tab-capturing `speechSynthesis`) and needs no share prompt. Uses a
 * chip-tune beep "voice" per character as a placeholder; swap `beepBuffer` for
 * decoded TTS audio to get real speech in the file.
 */
export async function recordSceneWithAudio(
  canvas: HTMLCanvasElement,
  scene: Scene,
  opts: RecordAudioOptions = {},
): Promise<Blob> {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("scene: canvas has no 2D context");
  canvas.width = scene.size.w;
  canvas.height = scene.size.h;
  const prepared = prepareScene(scene);

  const AC: typeof AudioContext =
    window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const actx = new AC();
  const dest = actx.createMediaStreamDestination();
  const ids = Object.keys(scene.cast);
  const freqs: Record<string, number> = {};
  ids.forEach((id, i) => (freqs[id] = opts.freqs?.[id] ?? BEEP_FREQS[i % BEEP_FREQS.length]));

  const stream = new MediaStream([
    ...canvas.captureStream(opts.fps ?? 30).getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);
  const rec = new MediaRecorder(stream, { mimeType: pickMime(opts.mimeType, true) });
  const chunks: BlobPart[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };

  await actx.resume();
  rec.start();
  const audioStart = actx.currentTime + 0.08;
  for (const tl of prepared.lines) {
    const buf = beepBuffer(actx, tl.endMs - tl.startMs, tl.words, freqs[tl.who] ?? BEEP_FREQS[0]);
    const src = actx.createBufferSource();
    src.buffer = buf;
    src.connect(dest);
    src.start(audioStart + tl.startMs / 1000);
  }
  await playLoop(ctx, prepared, opts.onProgress);
  await new Promise<void>((resolve) => {
    rec.onstop = () => resolve();
    rec.stop();
  });
  await actx.close();
  return new Blob(chunks, { type: pickMime(opts.mimeType, true) });
}

export interface PlayHandle {
  stop: () => void;
}

/**
 * Play a scene onto a canvas for preview (requestAnimationFrame loop). Returns
 * a handle to stop it; pass `loop` to repeat.
 */
export function playScene(
  canvas: HTMLCanvasElement,
  scene: Scene,
  opts: { loop?: boolean; onProgress?: (fraction: number) => void } = {},
): PlayHandle {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("scene: canvas has no 2D context");
  canvas.width = scene.size.w;
  canvas.height = scene.size.h;
  const prepared = prepareScene(scene);
  let raf = 0;
  let start: number | undefined;
  let stopped = false;
  const frame = (now: number) => {
    if (stopped) return;
    if (start === undefined) start = now;
    let t = now - start;
    if (t >= prepared.durationMs) {
      if (opts.loop) {
        start = now;
        t = 0;
      } else {
        renderFrame(ctx, prepared, prepared.durationMs);
        return;
      }
    }
    renderFrame(ctx, prepared, t);
    opts.onProgress?.(Math.min(1, t / prepared.durationMs));
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return {
    stop: () => {
      stopped = true;
      if (raf) cancelAnimationFrame(raf);
    },
  };
}
