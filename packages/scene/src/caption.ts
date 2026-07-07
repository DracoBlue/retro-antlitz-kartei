import type { Ctx2D, SpriteCanvas } from "@retro-antlitz-kartei/generator";
import type { WordTiming } from "./types.js";

export interface CaptionStyle {
  /** Active (highlighted) word colour. */
  activeColor?: string;
  /** Inactive word colour. */
  color?: string;
  /** Outline colour. */
  outline?: string;
}

/**
 * Draw the current line's words near the bottom, wrapped and centred, with the
 * active word highlighted (karaoke). Outlined for legibility over video.
 */
export function drawCaption(
  ctx: Ctx2D,
  w: number,
  h: number,
  words: WordTiming[],
  activeIndex: number,
  style: CaptionStyle = {},
): void {
  if (!words.length) return;
  const { activeColor = "#ffe600", color = "#ffffff", outline = "#10131c" } = style;
  const fontSize = Math.round(w * 0.058);
  ctx.font = `bold ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textBaseline = "top";
  ctx.lineJoin = "round";
  (ctx as CanvasRenderingContext2D).imageSmoothingEnabled = true;

  const maxWidth = w * 0.86;
  const space = ctx.measureText(" ").width;
  type Cell = { i: number; word: string; width: number };
  const rows: Cell[][] = [];
  let row: Cell[] = [];
  let rowW = 0;
  words.forEach((wt, i) => {
    const width = ctx.measureText(wt.word).width;
    if (rowW + width > maxWidth && row.length) {
      rows.push(row);
      row = [];
      rowW = 0;
    }
    row.push({ i, word: wt.word, width });
    rowW += width + space;
  });
  if (row.length) rows.push(row);

  const lineH = fontSize * 1.28;
  let y = h - rows.length * lineH - h * 0.06;
  for (const r of rows) {
    const rW = r.reduce((a, c) => a + c.width, 0) + space * (r.length - 1);
    let x = (w - rW) / 2;
    for (const c of r) {
      ctx.lineWidth = Math.max(3, fontSize * 0.18);
      ctx.strokeStyle = outline;
      ctx.strokeText(c.word, x, y);
      ctx.fillStyle = c.i === activeIndex ? activeColor : color;
      ctx.fillText(c.word, x, y);
      x += c.width + space;
    }
    y += lineH;
  }
}

/** A drawable sprite source (for the renderer's drawImage). */
export type Drawable = SpriteCanvas;
