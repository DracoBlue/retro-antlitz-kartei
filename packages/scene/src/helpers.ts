import type { AvatarConfig, Ctx2D } from "@retro-antlitz-kartei/generator";
import type { Background, Line, Prop, Scene } from "./types.js";

/** A simple neon vertical backdrop with a floor line at 60% height. */
export function defaultBackground(ctx: Ctx2D, w: number, h: number): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#2a1248");
  g.addColorStop(1, "#0d0618");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const floorY = Math.round(h * 0.72);
  ctx.fillStyle = "#160a26";
  ctx.fillRect(0, floorY, w, h - floorY);
  ctx.strokeStyle = "#7b2ff7";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, floorY);
  ctx.lineTo(w, floorY);
  ctx.stroke();
}

/** Draw an image as a scene background (default cover-fit, centred). */
export function imageBackground(img: CanvasImageSource, mode: "cover" | "contain" = "cover", fill = "#0d0618"): Background {
  return (ctx, w, h) => {
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, w, h);
    const src = img as { width?: number; height?: number; videoWidth?: number; videoHeight?: number };
    const iw = src.width || src.videoWidth || 0;
    const ih = src.height || src.videoHeight || 0;
    if (!iw || !ih) return;
    const s = mode === "cover" ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih);
    const dw = iw * s;
    const dh = ih * s;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  };
}

/** A soft dark vignette drawn over everything to frame the shot. */
export function vignette(strength = 0.55): Prop {
  return {
    draw(ctx, w, h) {
      const g = ctx.createRadialGradient(w / 2, h * 0.46, Math.min(w, h) * 0.28, w / 2, h * 0.5, Math.max(w, h) * 0.72);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, `rgba(0,0,0,${strength})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
  };
}

/** A pulsing neon corner badge, e.g. `● LIVE`. */
export function neonBadge(text = "● LIVE", color = "#ff3b6b"): Prop {
  return {
    draw(ctx, w, _h, t) {
      const pulse = 0.6 + 0.4 * Math.abs(Math.sin(t / 500));
      const fs = Math.round(w * 0.045);
      ctx.save();
      ctx.font = `700 ${fs}px ui-monospace, monospace`;
      ctx.textBaseline = "middle";
      const pad = Math.round(w * 0.03);
      const tw = ctx.measureText(text).width;
      const bx = w - tw - pad * 3;
      const by = pad;
      const bh = fs + pad;
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = "rgba(10,6,20,0.7)";
      ctx.fillRect(bx, by, tw + pad * 2, bh);
      ctx.globalAlpha = pulse;
      ctx.shadowColor = color;
      ctx.shadowBlur = fs * 0.6;
      ctx.fillStyle = color;
      ctx.fillText(text, bx + pad, by + bh / 2 + 1);
      ctx.restore();
    },
  };
}

/** Slow drifting neon sparkle particles (deterministic, no RNG). */
export function sparkles(count = 22, color = "#7df9ff"): Prop {
  const seeds = Array.from({ length: count }, (_, i) => ({
    x: ((i * 61) % 100) / 100,
    y: ((i * 37) % 100) / 100,
    r: 0.6 + ((i * 13) % 7) / 7,
    sp: 0.4 + ((i * 7) % 5) / 5,
    ph: (i * 29) % 100,
  }));
  return {
    draw(ctx, w, h, t) {
      ctx.save();
      ctx.fillStyle = color;
      for (const s of seeds) {
        const y = (s.y - (t / 9000) * s.sp) % 1;
        const yy = (y < 0 ? y + 1 : y) * h;
        ctx.globalAlpha = 0.25 + 0.25 * Math.abs(Math.sin(t / 700 + s.ph));
        ctx.beginPath();
        ctx.arc(s.x * w, yy, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    },
  };
}

export interface DuoOptions {
  size?: { w: number; h: number };
  background?: Background;
  scale?: number;
}

/**
 * Build a 9:16 scene with two characters facing each other (left faces right,
 * right faces left), framed head-and-torso (feet just below frame).
 */
export function duo(left: AvatarConfig, right: AvatarConfig, lines: Line[], opts: DuoOptions = {}): Scene {
  const size = opts.size ?? { w: 540, h: 960 };
  const scale = opts.scale ?? Math.max(5, Math.round(size.w / 68));
  const feetY = Math.round(size.h * 0.72);
  return {
    size,
    background: opts.background ?? defaultBackground,
    cast: {
      left: { config: left, x: Math.round(size.w * 0.26), y: feetY, view: "right", scale },
      right: { config: right, x: Math.round(size.w * 0.74), y: feetY, view: "left", scale },
    },
    lines,
  };
}
