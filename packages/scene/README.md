# @retro-antlitz-kartei/scene

Talking-head **video scenes** for
[retro-antlitz-kartei](https://github.com/DracoBlue/retro-antlitz-kartei)
avatars. Two (or more) pixel-art characters converse on a vertical **9:16
canvas**: a dialogue timeline drives viseme mouths, karaoke word captions, and
per-line camera framing — previewed with browser TTS or recorded to a webm, all
in the browser. Framework-free; depends only on
[`@retro-antlitz-kartei/generator`](https://www.npmjs.com/package/@retro-antlitz-kartei/generator).

## Install

```bash
pnpm add @retro-antlitz-kartei/scene @retro-antlitz-kartei/generator
```

## Quick start

```ts
import { duo, playScene, recordScene } from "@retro-antlitz-kartei/scene";
import { configFromSeed } from "@retro-antlitz-kartei/generator";

const canvas = document.querySelector("canvas")!;

const scene = duo(configFromSeed("Ada"), configFromSeed("Bo"), [
  { who: "left", text: "Have you seen the new avatar thing?" },
  { who: "right", text: "Totally! So retro.", shot: { closeup: "right" } },
  { who: "left", text: "And now both to camera!", shot: "front" },
]);

const handle = playScene(canvas, scene, { loop: true }); // preview (silent) loop
// handle.stop();

// const blob = await recordScene(canvas, scene);         // → webm Blob (video)
```

`duo(left, right, lines, opts?)` builds a 540×960 scene with the two characters
facing each other; pass your own `Scene` for full control.

## Scene model

```ts
type Shot = "wide" | "front" | { closeup: string };

interface Line {
  who: string;        // cast id
  text: string;       // spoken + captioned
  shot?: Shot;        // camera framing (default "wide")
  faceCamera?: boolean;
  words?: WordTiming[]; durationMs?: number; // from TTS metadata (optional)
}

interface Scene {
  size: { w: number; h: number };
  background: string | ((ctx, w, h, t) => void); // hex or painter
  cast: Record<string, CastMember>; // config, x/y, view, scale, enter/exit
  lines: Line[];
  props?: Prop[];     // vignette / badge / particles overlays
}
```

- **Camera** — `wide` (both, facing each other), `front` (both to camera), or
  `{ closeup: id }` (one character, centred and enlarged; the background pushes
  in on the spot where that character stood).
- **Visemes** — mouth shapes are picked from the avatar's own mouth parts and
  animated while a character speaks.
- **Captions** — karaoke word highlighting, advanced by `speechSynthesis`
  boundary events (or estimated when timings are absent).
- **Entrances/exits** — per cast member `enterMs`/`exitMs` + `enterFrom`/`exitTo`
  slide or fade characters in and out.
- **Props** — ready-made `vignette()`, `neonBadge()`, `sparkles()` overlays, or
  your own `{ draw, behind? }`.

## Playback & output

| Function | What it does |
| --- | --- |
| `playScene(canvas, scene, { loop })` | rAF preview loop (silent). |
| `speakScene(canvas, scene, { voices })` | Live preview **with** browser TTS; different voice per character; word-boundary karaoke. |
| `recordScene(canvas, scene, { fps })` | Record the canvas timeline to a **webm** `Blob` (video only). |
| `renderFrame(ctx, prepared, t)` / `prepareScene(scene)` | Render a single frame at time `t` — for custom loops, tests, or server-side contact sheets. |

> Browser `speechSynthesis` audio can't be reliably captured into a recording,
> so `recordScene` produces silent video. Feed real TTS audio buffers (`words` +
> `durationMs`) to mux audio later.

The [Scene Studio demo](https://github.com/DracoBlue/retro-antlitz-kartei/blob/main/demo/scene.html)
wires all of this into an editor with cast design, an AI "script from one
sentence" generator, voice selection, backgrounds and shareable links.

## License

[MIT](../../LICENSE) © DracoBlue
