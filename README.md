# retro-antlitz-kartei

Retro **pixel-art, full-body avatars** — generate, animate and edit them. Pick
parts and colours like [avataaars](https://getavataaars.com/) or
[DiceBear](https://www.dicebear.com/), or derive a deterministic avatar from a
seed string. Every avatar is a tiny 32×40 sprite **with legs**, drawn to canvas
and scaled with crisp nearest-neighbour pixels.

> Satire Edition: top hats, crowns, halos, hi-vis vests, lederhosen, monocles
> and a neon combat arena.

**▶ [Live editor demo](https://dracoblue.github.io/retro-antlitz-kartei/)** — deployed from `main` on every push.

![Seeded avatars](assets/seeds.png)

<sub>Deterministic from a seed — `configFromSeed("Ada")`, `configFromSeed("Bjarne")`, …</sub>

| Three views | Combat poses |
| --- | --- |
| ![left, front, right](assets/views.png) | ![idle, walk, attack, block, hit, win](assets/poses.png) |

## Packages

| Package | What it does |
| --- | --- |
| [`@retro-antlitz-kartei/generator`](packages/generator) | Framework-free core. Compose a sprite, render to canvas, encode/decode shareable codes, seed-based generation. |
| [`@retro-antlitz-kartei/animate`](packages/animate) | Combat-arena pose animation (idle, walk, attack, block, hit, win) over a generated sprite. |
| [`@retro-antlitz-kartei/react-editor`](packages/react-editor) | React `<AvatarEditor>` and `<AvatarPreview>` components — three retro themes, part cyclers, swatches, code box, seed input, combat modal. |
| [`@retro-antlitz-kartei/scene`](packages/scene) | Talking-head video scenes: two avatars converse on a 9:16 canvas — dialogue timeline, visemes, karaoke captions, close-ups, entrances, prop layers — played with browser TTS or recorded to webm. |

All packages are **MIT licensed** and ship ESM + CJS builds with type
definitions.

## Quick start

```bash
pnpm add @retro-antlitz-kartei/generator
```

```ts
import { configFromSeed, renderAvatar } from "@retro-antlitz-kartei/generator";

const canvas = document.querySelector("canvas")!;
renderAvatar(canvas, configFromSeed("Ada Lovelace"));
```

The same seed always produces the same avatar. Prefer hand-built configs? Use
`normalizeConfig`, `randomConfig`, or load a shared code with `decodeConfig`.

### React editor

```bash
pnpm add @retro-antlitz-kartei/react-editor react react-dom
```

```tsx
import { AvatarEditor } from "@retro-antlitz-kartei/react-editor";

export default () => <AvatarEditor seed="Ada" onChange={(cfg) => console.log(cfg)} />;
```

## Config & share codes

A config is a plain object of **string** part ids and **hex** colours — no
magic numbers. Adding or reordering a part option never breaks saved avatars,
share codes, or the drawing code (parts are dispatched by id, not index):

```json
{ "hat": "top-hat", "hair": "side-part", "ears": "normal", "nose": "button",
  "mouth": "smile", "top": "suit", "trousers": "suit-trousers",
  "build": "medium", "accessory": "none", "skin": "#e0ac69",
  "topColor": "#3a86ff", "background": "#3a86ff", "view": "front" }
```

Codes are base64 of exactly this object. `encodeConfig` / `decodeConfig`
round-trip it; invalid codes fall back to the default avatar instead of
throwing.

## Development

This is a [pnpm](https://pnpm.io) workspace.

```bash
pnpm install
pnpm build       # build every package
pnpm test        # run unit tests
pnpm typecheck   # type-check every package
node scripts/preview.mjs   # render sample PNGs to /tmp/rak-out (needs @napi-rs/canvas)
```

### Demo app

The editor demo under [`demo/`](demo) is a Vite app deployed to GitHub Pages by
the **Deploy demo to Pages** workflow on every push to `main` (enable
*Settings → Pages → Source: GitHub Actions* once).

```bash
pnpm build                                   # packages must be built first
pnpm --filter @retro-antlitz-kartei/demo dev # local dev server
```

**Experimental — magic avatar (Chrome built-in AI):** when Chrome's on-device
[Prompt API](https://developer.chrome.com/docs/ai/prompt-api) (Gemini Nano) is
available, a **✨ MAGIC** button appears next to RANDOM and opens a modal where
you can describe an avatar — or **drop / paste a photo** to recreate someone. A
typed description is one structured-output call (JSON schema built from `PARTS`);
an image is answered one focused question per attribute (a single choice from
that field's allowed values, a few in parallel), which the small model handles
far better than one big prompt. Colours are offered as names (blonde, navy, …)
and mapped back to palette hex. The editor exposes only an `onMagic` prop — all
AI code lives in the demo, so the published packages stay dependency-free.
Chrome-only; enable `chrome://flags/#prompt-api-for-gemini-nano` and let the
model download.

### Scene Studio

The same demo app ships a second page, **[`scene.html`](demo/scene.html)** — a
studio for short 9:16 talking-head videos built on
[`@retro-antlitz-kartei/scene`](packages/scene). Two avatars face each other on
a canvas and speak a dialogue: per-line camera framing (`wide` / `front` /
close-up, with the backdrop pushing in on the character who's on screen),
karaoke word highlighting driven by browser speech boundaries, viseme mouths,
entrances/exits and prop overlays (vignette, sparkles, a `● LIVE` badge).

- **Design the cast** with the embedded `<AvatarEditor>` (or the ✨ magic modal),
  live-previewed on stage with autosave and full undo/redo.
- **Script from one sentence** — a ✨ modal turns a premise into the dialogue
  *and* both characters via the on-device Prompt API, in a language you pick.
- **Voices** come from the browser; each character gets a distinct one (quality
  voices preferred over novelty ones), selectable and audition-able per character.
- **Backgrounds**: colour, preset, an uploaded image, or AI-generated backdrops.
- **Share** the whole studio state as a `#config=<base64>` link; **Play** with
  spoken audio or **Record** the canvas to a webm.

```ts
import { duo, playScene, recordScene } from "@retro-antlitz-kartei/scene";
import { configFromSeed } from "@retro-antlitz-kartei/generator";

const scene = duo(configFromSeed("Ada"), configFromSeed("Bo"), [
  { who: "left", text: "Have you seen the new avatar thing?" },
  { who: "right", text: "Totally! So retro.", shot: { closeup: "right" } },
]);
playScene(canvas, scene, { loop: true });     // preview loop
// const blob = await recordScene(canvas, scene); // → webm Blob
```

## Releasing

Versioning and publishing are automated with
[changesets](https://github.com/changesets/changesets).

1. With each change, add a changeset describing it:
   ```bash
   pnpm changeset   # pick packages + bump type, write a summary
   ```
2. On `main`, the **Release** workflow opens (or updates) a **Version Packages**
   PR that applies the version bumps and changelogs.
3. Merging that PR publishes the bumped packages to npm.

The first push to `main` with no pending changesets publishes the current
version of each package directly. Continuous **alpha** prereleases are available
via `pnpm changeset pre enter alpha`.

Publishing uses npm **Trusted Publishing** (OIDC, via the workflow's
`id-token: write` permission) with provenance — no long-lived token. Every
published package is linked as a trusted publisher on npmjs, so `release.yml`
needs no `NPM_TOKEN`.

The one exception is a **brand-new package's first publish**: OIDC can't be used
until the package exists on npm, so a new package must be published once with an
`NPM_TOKEN` secret (an npm automation token with publish rights to the
`@retro-antlitz-kartei` scope) — temporarily add `NODE_AUTH_TOKEN:
${{ secrets.NPM_TOKEN }}` to the `changesets/action` step. After that first
publish, add the trusted publisher for the package on npmjs and drop the token
line again.

CI (build · typecheck · test) runs on every push and PR.

## License

[MIT](LICENSE) © DracoBlue
