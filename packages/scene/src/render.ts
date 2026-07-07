import { COLS, ROWS, type Ctx2D, type SpriteCanvas } from "@retro-antlitz-kartei/generator";
import type { CastMember, Scene, Shot, Side } from "./types.js";
import { prepareScene, lineAt, wordAt, type PreparedScene } from "./timing.js";
import { VISEME_MOUTH } from "./visemes.js";
import { memberSprite } from "./sprites.js";
import { drawCaption } from "./caption.js";

const FLAP = ["open", "wide", "round", "open"] as const;
const flapMouth = (nowMs: number) => VISEME_MOUTH[FLAP[Math.floor(nowMs / 110) % FLAP.length]];

/** The camera/state at a single instant, shared by preview and recording. */
export interface Playhead {
  /** Speaker cast id, or null between/after lines. */
  who: string | null;
  faceCamera: boolean;
  shot: Shot;
  words: { word: string }[];
  activeWord: number;
  /** Whether the speaker's mouth should animate. */
  speaking: boolean;
  nowMs: number;
}

/** How long an entrance/exit slide takes (ms). */
const SLIDE_MS = 450;

/** Off-screen offset for a slide direction; `k` = 0 at rest, 1 fully off. */
function slideOffset(dir: Side, k: number, w: number, h: number): { ox: number; oy: number; alpha: number } {
  switch (dir) {
    case "left":
      return { ox: -w * 0.6 * k, oy: 0, alpha: 1 };
    case "right":
      return { ox: w * 0.6 * k, oy: 0, alpha: 1 };
    case "top":
      return { ox: 0, oy: -h * 0.75 * k, alpha: 1 };
    case "bottom":
      return { ox: 0, oy: h * 0.75 * k, alpha: 1 };
    default:
      return { ox: 0, oy: 0, alpha: 1 - k }; // "fade"
  }
}

/** Entrance/exit transform for a cast member at absolute time `now` (ms). */
function memberAnim(m: CastMember, now: number, w: number, h: number): { visible: boolean; ox: number; oy: number; alpha: number } {
  if (m.enterMs != null && now < m.enterMs) return { visible: false, ox: 0, oy: 0, alpha: 0 };
  if (m.enterMs != null && now < m.enterMs + SLIDE_MS) {
    const p = (now - m.enterMs) / SLIDE_MS;
    const eased = 1 - Math.pow(1 - p, 3); // easeOutCubic
    return { visible: true, ...slideOffset(m.enterFrom ?? "fade", 1 - eased, w, h) };
  }
  if (m.exitMs != null && now >= m.exitMs) {
    if (now >= m.exitMs + SLIDE_MS) return { visible: false, ox: 0, oy: 0, alpha: 0 };
    const p = (now - m.exitMs) / SLIDE_MS;
    return { visible: true, ...slideOffset(m.exitTo ?? m.enterFrom ?? "fade", p * p * p, w, h) };
  }
  return { visible: true, ox: 0, oy: 0, alpha: 1 };
}

/** Blit a sprite, optionally mirrored around `mirrorAxis` (for "left" facing). */
function blit(ctx: Ctx2D, sprite: SpriteCanvas, dx: number, dy: number, sw: number, sh: number, mirrorAxis?: number): void {
  ctx.imageSmoothingEnabled = false;
  ctx.save();
  if (mirrorAxis !== undefined) {
    ctx.translate(mirrorAxis, 0);
    ctx.scale(-1, 1);
    ctx.translate(-mirrorAxis, 0);
  }
  ctx.drawImage(sprite as CanvasImageSource, 0, 0, COLS, ROWS, dx, dy, sw, sh);
  ctx.restore();
}

function drawCharacters(ctx: Ctx2D, prepared: PreparedScene, ph: Playhead): void {
  const { scene } = prepared;
  const { w, h } = scene.size;
  const now = ph.nowMs;
  const shot = ph.shot;

  // Close-up: a single character, large and centred, facing the camera.
  if (typeof shot === "object") {
    const m = scene.cast[shot.closeup];
    if (!m) return;
    const anim = memberAnim(m, now, w, h);
    if (!anim.visible) return;
    const talking = ph.speaking && ph.who === shot.closeup;
    const mouth = talking ? flapMouth(now) : m.config.mouth;
    const sprite = memberSprite(prepared, shot.closeup, m, "front", mouth);
    const cuScale = Math.max(m.scale * 2, Math.round(w / 22));
    const sw = COLS * cuScale;
    const sh = ROWS * cuScale;
    const bob = talking ? Math.sin(now / 140) * 3 : Math.sin(now / 900) * 1.5;
    const dx = Math.round(w / 2 - sw / 2 + anim.ox);
    const dy = Math.round(h * 0.44 - 14 * cuScale + bob + anim.oy); // head centre (~row 14) near 44%
    ctx.save();
    ctx.globalAlpha = anim.alpha;
    blit(ctx, sprite, dx, dy, sw, sh);
    ctx.restore();
    return;
  }

  const forceFront = shot === "front";
  for (const [id, m] of Object.entries(scene.cast)) {
    const anim = memberAnim(m, now, w, h);
    if (!anim.visible) continue;
    const talking = ph.speaking && ph.who === id;
    const view = forceFront || (talking && ph.faceCamera) ? "front" : m.view;
    const mouth = talking ? flapMouth(now) : m.config.mouth;
    const bob = talking ? Math.sin(now / 140) * 2 : Math.sin(now / 900 + id.length) * 1;
    const sprite = memberSprite(prepared, id, m, view, mouth);
    const sw = COLS * m.scale;
    const sh = ROWS * m.scale;
    const dx = Math.round(m.x - sw / 2 + anim.ox);
    const dy = Math.round(m.y - sh + bob + anim.oy);
    ctx.save();
    ctx.globalAlpha = anim.alpha;
    blit(ctx, sprite, dx, dy, sw, sh, view === "left" ? m.x + anim.ox : undefined);
    ctx.restore();
  }
}

/** Background push-in on a close-up so the backdrop tracks the tighter framing. */
const CLOSEUP_BG_ZOOM = 2.1;

/** Draw one full frame from an explicit {@link Playhead}. */
export function drawScene(ctx: Ctx2D, prepared: PreparedScene, ph: Playhead): void {
  const { scene } = prepared;
  const { w, h } = scene.size;
  // On a close-up the character is drawn centred and enlarged. Map the backdrop
  // point that sat *behind that character in the wide framing* onto the close-up
  // head position (centre, ~44% height) and scale there — so the camera dollies
  // to exactly where the figure stood. The high zoom keeps the frame covered
  // even after recentring an off-centre character.
  const closeup = typeof ph.shot === "object";
  ctx.save();
  if (closeup) {
    const m = scene.cast[(ph.shot as { closeup: string }).closeup];
    const srcX = m ? m.x : w / 2;
    const srcY = m ? m.y - 26 * m.scale : h * 0.44; // head centre (~row 14 of 40) in wide framing
    ctx.translate(w / 2, h * 0.44); // close-up head position
    ctx.scale(CLOSEUP_BG_ZOOM, CLOSEUP_BG_ZOOM);
    ctx.translate(-srcX, -srcY);
  }
  if (typeof scene.background === "string") {
    ctx.fillStyle = scene.background;
    ctx.fillRect(0, 0, w, h);
  } else {
    scene.background(ctx, w, h, ph.nowMs);
  }
  ctx.restore();
  if (scene.props) for (const p of scene.props) if (p.behind) p.draw(ctx, w, h, ph.nowMs);
  drawCharacters(ctx, prepared, ph);
  if (scene.props) for (const p of scene.props) if (!p.behind) p.draw(ctx, w, h, ph.nowMs);
  if (ph.who !== null && ph.words.length) {
    drawCaption(
      ctx,
      w,
      h,
      ph.words.map((x) => ({ word: x.word, start: 0, end: 0 })),
      ph.activeWord,
    );
  }
}

/** Render a single frame of a prepared scene at time `t` (ms). */
export function renderFrame(ctx: Ctx2D, prepared: PreparedScene, t: number): void {
  const active = lineAt(prepared, t);
  const localMs = active ? t - active.startMs : 0;
  drawScene(ctx, prepared, {
    who: active?.who ?? null,
    faceCamera: !!active?.line.faceCamera,
    shot: active?.line.shot ?? "wide",
    words: active?.words ?? [],
    activeWord: active ? wordAt(active, localMs) : -1,
    speaking: !!active,
    nowMs: t,
  });
}

/**
 * Convenience: render a scene at time `t` (ms). Prepares the timeline on every
 * call — fine for one-off frames/tests; use {@link prepareScene} +
 * {@link renderFrame} for playback/recording loops.
 */
export function renderSceneFrame(ctx: Ctx2D, scene: Scene, t: number): void {
  renderFrame(ctx, prepareScene(scene), t);
}
