import React, { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { AvatarEditor } from "@retro-antlitz-kartei/react-editor";
import { configFromSeed, decodeConfig, randomConfig, renderAvatar, type AvatarConfig } from "@retro-antlitz-kartei/generator";
import {
  duo,
  defaultBackground,
  imageBackground,
  neonBadge,
  sparkles,
  vignette,
  prepareScene,
  renderFrame,
  recordScene,
  speakScene,
  type Background,
  type Line,
  type Scene,
  type PreparedScene,
  type SpeakOptions,
} from "@retro-antlitz-kartei/scene";
import { MagicModal } from "./MagicModal.js";
import { generateScript } from "./script-ai.js";

const REPO = "https://github.com/DracoBlue/retro-antlitz-kartei";
type Side = "left" | "right";
type ShotKind = "wide" | "front" | "closeup";
interface EditLine {
  who: Side;
  text: string;
  shot: ShotKind;
}

/** Per-side explicit voice choice (by voice name); empty = auto-pick. */
type VoiceSel = { left?: string; right?: string };

/** Voices matching a language's base code (e.g. "en" for "en-GB"), else all. */
function voicesForLang(list: SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice[] {
  const base = lang.split("-")[0].toLowerCase();
  const matching = list.filter((v) => v.lang.toLowerCase().startsWith(base));
  return matching.length ? matching : list;
}

// Classic macOS "novelty" voices (Albert, Zarvox, …) sound broken/robotic and
// sort to the front alphabetically — push them to the back and never auto-pick
// them. Real voices (Samantha, Daniel, Karen, Eddy, …) win.
const NOVELTY_VOICE = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Deranged|Good News|Hysterical|Jester|Organ|Pipe Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Junior|Kathy|Princess|Ralph|Bruce|Agnes|Vicki|Victoria)\b/i;

/** Higher = better default pick. Real/default/local voices beat novelty ones. */
function voiceScore(v: SpeechSynthesisVoice): number {
  let s = 0;
  if (NOVELTY_VOICE.test(v.name)) s -= 1000;
  if (v.default) s += 100;
  if (v.localService) s += 5;
  return s;
}

/** Voices for a language, best-first (novelty last). */
function rankedVoices(list: SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice[] {
  return [...voicesForLang(list, lang)].sort(
    (a, b) => voiceScore(b) - voiceScore(a) || a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name),
  );
}

/**
 * Resolve the two spoken voices. Uses an explicit per-side choice when set,
 * otherwise auto-picks two distinct voices for the language (left = first,
 * right = second). Pitch/rate stay fixed so the two always sound apart.
 */
function buildVoices(list: SpeechSynthesisVoice[], lang: string, sel: VoiceSel = {}): SpeakOptions["voices"] {
  const pool = rankedVoices(list, lang); // best voices first, novelty last
  const byName = (n?: string) => (n ? list.find((v) => v.name === n) : undefined);
  const leftV = byName(sel.left) ?? pool[0];
  // auto right: the next-best voice with a different name, else reuse left
  const rightV = byName(sel.right) ?? pool.find((v) => v.name !== leftV?.name) ?? pool[0];
  // No pitch/rate manipulation — voices are left completely natural. pitch/rate
  // are pinned to 1 to override speakScene's per-character pitch-spread default
  // (which is what made the second voice sound tinny). Distinct characters get
  // distinct voices, or the user picks them per character.
  return {
    left: { name: leftV?.name, lang, pitch: 1, rate: 1 },
    right: { name: rightV?.name, lang, pitch: 1, rate: 1 },
  };
}

/** Voices grouped by language (optgroups), preferred base language first. */
function groupVoicesByLanguage(list: SpeechSynthesisVoice[], preferBase: string): { base: string; label: string; voices: SpeechSynthesisVoice[] }[] {
  let dn: Intl.DisplayNames | undefined;
  try {
    dn = new Intl.DisplayNames(["en"], { type: "language" });
  } catch {
    /* ignore */
  }
  const groups = new Map<string, { base: string; label: string; voices: SpeechSynthesisVoice[] }>();
  for (const v of list) {
    const base = v.lang.split("-")[0].toLowerCase();
    if (!groups.has(base)) groups.set(base, { base, label: dn?.of(base) ?? base, voices: [] });
    groups.get(base)!.voices.push(v);
  }
  const arr = [...groups.values()];
  for (const g of arr) g.voices.sort((a, b) => voiceScore(b) - voiceScore(a) || a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
  arr.sort((a, b) => (a.base === preferBase ? -1 : 0) - (b.base === preferBase ? -1 : 0) || a.label.localeCompare(b.label));
  return arr;
}

/** Available languages (deduped by base code) from the browser's TTS voices. */
function listLanguages(list: SpeechSynthesisVoice[]): { code: string; label: string }[] {
  let dn: Intl.DisplayNames | undefined;
  try {
    dn = new Intl.DisplayNames(["en"], { type: "language" });
  } catch {
    /* ignore */
  }
  const seen = new Map<string, string>();
  for (const v of list) {
    const b = v.lang.split("-")[0].toLowerCase();
    if (!seen.has(b)) seen.set(b, v.lang);
  }
  return [...seen.entries()]
    .map(([b, full]) => ({ code: full, label: dn?.of(b) ?? b }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/* ---------- backgrounds ---------- */
const studio: Background = (ctx, w, h) => {
  const g = ctx.createRadialGradient(w / 2, h * 0.4, 40, w / 2, h * 0.4, h * 0.75);
  g.addColorStop(0, "#3a2b5a");
  g.addColorStop(1, "#0b0614");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
};
const colorPresets: Record<string, Background> = {
  neon: defaultBackground,
  studio,
  "flat dark": "#12082a",
  "flat teal": "#0e5a4f",
};
const imagePresets: Record<string, string> = {
  "🎮 arcade": "./bg/arcade.png",
  "🎙️ studio": "./bg/studio.png",
  "🌅 synthwave": "./bg/synthwave.png",
  "🌃 rooftop": "./bg/rooftop.png",
};

const DEFAULT_LINES: EditLine[] = [
  { who: "left", text: "Have you seen the new avatar thing?", shot: "wide" },
  { who: "right", text: "Totally! So retro.", shot: "closeup" },
  { who: "left", text: "Look closely.", shot: "closeup" },
  { who: "right", text: "And now both to camera!", shot: "front" },
  { who: "left", text: "Amazing.", shot: "wide" },
];

function initConfig(key: string, seed: string): AvatarConfig {
  const code = new URLSearchParams(location.search).get(key);
  if (code) {
    try {
      return decodeConfig(code);
    } catch {
      /* fall back to seed */
    }
  }
  return configFromSeed(seed);
}

function toLine(l: EditLine): Line {
  return {
    who: l.who,
    text: l.text,
    shot: l.shot === "closeup" ? { closeup: l.who } : l.shot,
    faceCamera: l.shot === "front" || l.shot === "closeup",
  };
}

function buildScene(left: AvatarConfig, right: AvatarConfig, lines: EditLine[], bg: Background, showLive: boolean): Scene {
  const s = duo(left, right, lines.map(toLine), { background: bg });
  s.props = [vignette(0.5), sparkles(20), ...(showLive ? [neonBadge("● LIVE")] : [])];
  s.cast.left.enterMs = 0;
  s.cast.left.enterFrom = "left";
  s.cast.right.enterMs = 220;
  s.cast.right.enterFrom = "right";
  return s;
}

/* ---------- small styled bits ---------- */
const panelBtn: React.CSSProperties = {
  padding: "7px 12px",
  borderRadius: "8px",
  border: "none",
  background: "#ff5d8f",
  color: "#10131c",
  fontWeight: 700,
  cursor: "pointer",
  font: "inherit",
};
const altBtn: React.CSSProperties = { ...panelBtn, background: "#9b5de5", color: "#fff" };
const fieldStyle: React.CSSProperties = {
  padding: "7px 9px",
  borderRadius: "8px",
  border: "1px solid #3a3358",
  background: "#0f0d18",
  color: "#fff",
  outline: "none",
  font: "inherit",
};
/** A small static preview of an avatar config. */
function AvatarThumb({ config, size = 120 }: { config: AvatarConfig; size?: number }): React.ReactElement {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) renderAvatar(ref.current, config);
  }, [config]);
  return (
    <canvas
      ref={ref}
      width={size}
      height={Math.round((size * 40) / 32)}
      style={{ width: size, height: "auto", imageRendering: "pixelated", borderRadius: "10px", background: "#0f0d18", border: "1px solid #3a3358" }}
    />
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }): React.ReactElement {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px", borderTop: "1px solid #241f36", paddingTop: "12px" }}>
      <span style={{ color: "#9b8cff", fontWeight: 700, fontSize: "12px", letterSpacing: ".05em", textTransform: "uppercase" }}>{title}</span>
      {children}
    </div>
  );
}

function ScriptEditor({
  lines,
  setLines,
  onOpenMagic,
  aiOk,
}: {
  lines: EditLine[];
  setLines: (l: EditLine[]) => void;
  onOpenMagic: () => void;
  aiOk: boolean;
}): React.ReactElement {
  const update = (i: number, patch: Partial<EditLine>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const remove = (i: number) => setLines(lines.filter((_, j) => j !== i));
  const addAt = (i: number) => setLines([...lines.slice(0, i), { who: i % 2 ? "right" : "left", text: "", shot: "wide" }, ...lines.slice(i)]);
  const addBtn: React.CSSProperties = { ...fieldStyle, cursor: "pointer", color: "#7df9ff" };
  return (
    <Section title="Script">
      {aiOk && (
        <button onClick={onOpenMagic} style={altBtn} title="write the dialogue & design both characters with AI">
          ✨ Generate with AI…
        </button>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
        <button onClick={() => addAt(0)} style={addBtn} title="add a line at the top">
          + line
        </button>
        {lines.map((l, i) => (
          <div key={i} style={{ display: "flex", gap: "4px", alignItems: "center" }}>
            <select value={l.who} onChange={(e) => update(i, { who: e.target.value as Side })} style={{ ...fieldStyle, padding: "6px 4px" }}>
              <option value="left">L</option>
              <option value="right">R</option>
            </select>
            <input value={l.text} onChange={(e) => update(i, { text: e.target.value })} placeholder="line…" style={{ ...fieldStyle, flex: 1 }} />
            <select value={l.shot} onChange={(e) => update(i, { shot: e.target.value as ShotKind })} style={{ ...fieldStyle, padding: "6px 4px" }} title="camera">
              <option value="wide">wide</option>
              <option value="front">front</option>
              <option value="closeup">close</option>
            </select>
            <button onClick={() => remove(i)} style={{ ...fieldStyle, cursor: "pointer", color: "#ff8a8a", padding: "6px 8px" }} title="remove">
              ✕
            </button>
          </div>
        ))}
        <button onClick={() => addAt(lines.length)} style={addBtn} title="add a line at the bottom">
          + line
        </button>
      </div>
    </Section>
  );
}

/** The full editable studio document, tracked as one unit for undo/redo. */
interface Doc {
  left: AvatarConfig;
  right: AvatarConfig;
  lines: EditLine[];
  bg: Background;
  bgName: string;
  showLive: boolean;
}

/**
 * Undo/redo with time-based coalescing: a burst of rapid edits (dragging a
 * slider, recolouring) collapses into a single history step. `edit` updates the
 * live document immediately (autosave); the checkpoint for undo is the state
 * before the burst began.
 */
function useHistory(initial: Doc) {
  const ref = useRef({ past: [] as Doc[], present: initial, future: [] as Doc[], burst: false });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [, force] = useReducer((x: number) => x + 1, 0);

  function edit(next: Doc | ((prev: Doc) => Doc)) {
    const h = ref.current;
    const value = typeof next === "function" ? (next as (p: Doc) => Doc)(h.present) : next;
    if (Object.is(value, h.present)) return;
    if (!h.burst) {
      h.past.push(h.present);
      h.burst = true;
    }
    h.present = value;
    h.future = [];
    force();
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      ref.current.burst = false;
    }, 500);
  }
  function undo() {
    const h = ref.current;
    if (!h.past.length) return;
    clearTimeout(timer.current);
    h.burst = false;
    h.future.unshift(h.present);
    h.present = h.past.pop()!;
    force();
  }
  function redo() {
    const h = ref.current;
    if (!h.future.length) return;
    clearTimeout(timer.current);
    h.burst = false;
    h.past.push(h.present);
    h.present = h.future.shift()!;
    force();
  }
  /** Update the present without touching history (for async init like image bgs). */
  function replace(next: Doc | ((prev: Doc) => Doc)) {
    const h = ref.current;
    h.present = typeof next === "function" ? (next as (p: Doc) => Doc)(h.present) : next;
    force();
  }
  return { doc: ref.current.present, edit, replace, undo, redo, canUndo: ref.current.past.length > 0, canRedo: ref.current.future.length > 0 };
}

/** Shareable studio state (encoded into `#config=<base64 json>`). */
interface ShareConfig {
  left: AvatarConfig;
  right: AvatarConfig;
  lines: EditLine[];
  bgName: string;
  color?: string;
  lang?: string;
  voiceSel?: VoiceSel;
  showLive?: boolean;
}
const toB64 = (s: string): string => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const fromB64 = (b: string): string => new TextDecoder().decode(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)));

/** Parse `#config=<base64 json>` from the URL, if present. */
function readSharedConfig(): ShareConfig | null {
  const m = /(?:^|[#&])config=([^&]+)/.exec(location.hash);
  if (!m) return null;
  try {
    return JSON.parse(fromB64(decodeURIComponent(m[1])));
  } catch {
    return null;
  }
}

/** Initial document from a shared config, else query params / defaults. */
function initialDoc(shared: ShareConfig | null): Doc {
  const left = shared?.left ?? initConfig("left", "Ada Lovelace");
  const right = shared?.right ?? initConfig("right", "Bjarne");
  const lines = shared?.lines ?? DEFAULT_LINES;
  let bg: Background = defaultBackground;
  let bgName = "neon";
  if (shared?.bgName) {
    bgName = shared.bgName;
    if (shared.bgName === "color" && shared.color) bg = shared.color;
    else if (shared.bgName in colorPresets) bg = colorPresets[shared.bgName];
    else if (shared.bgName in imagePresets) bg = defaultBackground; // real image loaded on mount
    else bgName = "neon";
  }
  return { left, right, lines, bg, bgName, showLive: shared?.showLive ?? true };
}

/** Modal for "script from one sentence": premise + language → AI dialogue + cast. */
function ScriptMagicModal({
  premise,
  setPremise,
  lang,
  setLang,
  languages,
  onGenerate,
  busy,
  status,
  onClose,
}: {
  premise: string;
  setPremise: (s: string) => void;
  lang: string;
  setLang: (l: string) => void;
  languages: { code: string; label: string }[];
  onGenerate: () => void;
  busy: boolean;
  status: string;
  onClose: () => void;
}): React.ReactElement {
  return (
    <div
      onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(8,4,16,0.82)", display: "flex", alignItems: "center", justifyContent: "center", padding: "16px", backdropFilter: "blur(3px)" }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ width: "100%", maxWidth: "480px", background: "#15121f", border: "2px solid #3a3358", borderRadius: "14px", padding: "18px", display: "flex", flexDirection: "column", gap: "12px", font: "13px ui-monospace, monospace", color: "#cdd6f4", boxShadow: "0 24px 70px rgba(0,0,0,.6)" }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ color: "#9b5de5", fontWeight: 700, fontSize: "15px" }}>✨ Magic script</span>
          <button onClick={onClose} style={{ width: "28px", height: "28px", borderRadius: "7px", border: "1px solid #3a3358", background: "#1d1a2a", color: "#fff", cursor: "pointer" }}>
            ✕
          </button>
        </div>

        <span style={{ color: "#8a93b2", fontSize: "12px" }}>Describe the scene in one sentence — AI writes the dialogue and designs both characters.</span>

        <label style={{ display: "flex", gap: "6px", alignItems: "center" }}>
          <span style={{ fontSize: "11px", color: "#8a93b2", minWidth: "62px" }}>language</span>
          <select value={lang} onChange={(e) => setLang(e.target.value)} style={{ ...fieldStyle, flex: 1 }} title="script & voice language">
            {languages.length ? (
              languages.map((l) => (
                <option key={l.code} value={l.code}>{l.label} ({l.code})</option>
              ))
            ) : (
              <option value={lang}>{lang}</option>
            )}
          </select>
        </label>

        <input
          autoFocus
          value={premise}
          onChange={(e) => setPremise(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onGenerate()}
          placeholder={`One-sentence scene (${lang.split("-")[0]})…`}
          style={{ ...fieldStyle, padding: "10px 12px" }}
        />

        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <button onClick={onGenerate} disabled={busy} style={{ ...altBtn, background: busy ? "#5a3a55" : "#9b5de5", padding: "10px 16px" }}>
            {busy ? "…" : "Generate"}
          </button>
          {status && <span style={{ color: "#8a93b2", fontSize: "12px" }}>{status}</span>}
        </div>
      </div>
    </div>
  );
}

function App(): React.ReactElement {
  const shared = readSharedConfig(); // cheap; only used by initializers on first render
  const { doc, edit, replace, undo, redo, canUndo, canRedo } = useHistory(initialDoc(shared));
  const { left, right, lines, bg, bgName } = doc;
  const [aiOk, setAiOk] = useState(false);

  // A shared config may reference an image background — load it once on mount
  // (async) without adding an undo step.
  useEffect(() => {
    if (shared?.bgName && shared.bgName in imagePresets) {
      const img = new Image();
      img.onload = () => replace((d) => ({ ...d, bg: imageBackground(img), bgName: shared.bgName }));
      img.src = imagePresets[shared.bgName];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Browser TTS voices → available languages; the script language drives which
  // voices are used so the spoken preview matches the dialogue language.
  const [voiceList, setVoiceList] = useState<SpeechSynthesisVoice[]>([]);
  const [lang, setLang] = useState<string>(shared?.lang ?? "en-US");
  useEffect(() => {
    const s = window.speechSynthesis;
    if (!s) return;
    const load = () => {
      const list = s.getVoices();
      if (!list.length) return;
      setVoiceList(list);
      const langs = listLanguages(list);
      // prefer English, else keep whatever we had if still available, else first
      const en = langs.find((l) => l.code.toLowerCase().startsWith("en"));
      setLang((prev) => (langs.some((l) => l.code === prev) ? prev : en?.code ?? langs[0]?.code ?? "en-US"));
    };
    load();
    s.addEventListener("voiceschanged", load);
    return () => s.removeEventListener("voiceschanged", load);
  }, []);
  const languages = useMemo(() => listLanguages(voiceList), [voiceList]);
  const langLabel = useMemo(() => languages.find((l) => l.code === lang)?.label ?? lang, [languages, lang]);
  const voiceGroups = useMemo(() => groupVoicesByLanguage(voiceList, lang.split("-")[0].toLowerCase()), [voiceList, lang]);
  // Explicit per-character voice choice (by name); empty = auto.
  const [voiceSel, setVoiceSel] = useState<VoiceSel>(shared?.voiceSel ?? {});

  /** Copy a shareable link that encodes the whole studio state in the URL hash. */
  function share() {
    const cfg: ShareConfig = {
      left,
      right,
      lines,
      bgName,
      ...(bgName === "color" && typeof bg === "string" ? { color: bg } : {}),
      ...(lang ? { lang } : {}),
      ...(voiceSel.left || voiceSel.right ? { voiceSel } : {}),
      showLive: doc.showLive,
    };
    location.hash = `config=${toB64(JSON.stringify(cfg))}`;
    const note = bgName === "upload" ? " (uploaded bg not included)" : "";
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(location.href).then(
        () => setStatus("🔗 link copied" + note),
        () => setStatus("link in address bar" + note),
      );
    } else {
      setStatus("link in address bar" + note);
    }
  }

  /** Speak a short sample in a character's currently-resolved voice. */
  function previewVoice(side: Side) {
    const s = window.speechSynthesis;
    if (!s) return;
    const spec = buildVoices(voiceList, lang, voiceSel)[side];
    const sample = lines.find((l) => l.who === side)?.text || (side === "left" ? "Hi, I'm the left voice." : "Hi, I'm the right voice.");
    const u = new SpeechSynthesisUtterance(sample);
    const v = voiceList.find((x) => x.name === spec?.name);
    if (v) u.voice = v;
    u.lang = lang;
    u.pitch = spec?.pitch ?? 1;
    u.rate = spec?.rate ?? 1;
    s.cancel();
    s.speak(u);
  }

  // Avatar edit mode: focus a single character. Edits autosave live to the
  // scene; leave with "Done". Reverting is via the global undo/redo.
  const [editing, setEditing] = useState<Side | null>(null);
  const [magic, setMagic] = useState<{ side: Side } | null>(null);
  const [scriptMagicOpen, setScriptMagicOpen] = useState(false);

  const [premise, setPremise] = useState("");
  const [genBusy, setGenBusy] = useState(false);
  const [scriptStatus, setScriptStatus] = useState("");
  const [status, setStatus] = useState("");

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const preparedRef = useRef<PreparedScene | null>(null);
  const sceneRef = useRef<Scene | null>(null);
  const modeRef = useRef<"idle" | "busy">("idle");

  // AI availability (magic button only shows when the Prompt API exists)
  useEffect(() => {
    import("./ai.js")
      .then((m) => m.aiAvailability())
      .then((a) => setAiOk(a !== "unavailable"))
      .catch(() => setAiOk(false));
  }, []);

  const setLines = (l: EditLine[]) => edit((d) => ({ ...d, lines: l }));
  const setSide = (side: Side, cfg: AvatarConfig) => edit((d) => ({ ...d, [side]: cfg }));

  // Keyboard shortcuts: Cmd/Ctrl+Z undo, Cmd/Ctrl+Shift+Z (or Ctrl+Y) redo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const k = e.key.toLowerCase();
      if (k === "z") {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
      } else if (k === "y") {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  // Rebuild the scene + timeline whenever the inputs change (no loop restart).
  const scene = useMemo(() => buildScene(left, right, lines, bg, doc.showLive), [left, right, lines, bg, doc.showLive]);
  useEffect(() => {
    sceneRef.current = scene;
    preparedRef.current = prepareScene(scene);
    const c = canvasRef.current;
    if (c) {
      c.width = scene.size.w;
      c.height = scene.size.h;
    }
  }, [scene]);

  // One persistent preview loop; pauses while speaking/recording.
  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let start: number | undefined;
    const frame = (now: number) => {
      const prep = preparedRef.current;
      if (prep && modeRef.current === "idle") {
        if (start === undefined) start = now;
        const t = (now - start) % prep.durationMs;
        renderFrame(ctx, prep, t);
      } else {
        start = undefined; // resync on resume
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  function pickBg(name: string) {
    if (name in imagePresets) {
      const img = new Image();
      img.onload = () => edit((d) => ({ ...d, bg: imageBackground(img), bgName: name }));
      img.src = imagePresets[name];
    } else {
      edit((d) => ({ ...d, bg: colorPresets[name], bgName: name }));
    }
  }
  function pickBgFile(file: File) {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      edit((d) => ({ ...d, bg: imageBackground(img), bgName: "upload" }));
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  async function play() {
    const c = canvasRef.current;
    if (!c || !sceneRef.current) return;
    modeRef.current = "busy";
    setStatus("speaking…");
    try {
      const sp = speakScene(c, sceneRef.current, {
        voices: buildVoices(voiceList, lang, voiceSel),
        onLine: (i, n) => setStatus(`speaking… ${i + 1}/${n}`),
      });
      await sp.done;
    } catch (e) {
      setStatus("play error: " + (e instanceof Error ? e.message : String(e)));
    }
    setStatus("");
    modeRef.current = "idle";
  }

  async function record() {
    const c = canvasRef.current;
    if (!c || !sceneRef.current) return;
    modeRef.current = "busy";
    setStatus("recording (silent video)…");
    try {
      const blob = await recordScene(c, sceneRef.current, {
        fps: 30,
        onProgress: (f) => setStatus(`recording… ${Math.round(f * 100)}%`),
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "retro-antlitz-scene.webm";
      a.click();
      URL.revokeObjectURL(url);
      setStatus(`done · ${(blob.size / 1024).toFixed(0)} KB`);
    } catch (e) {
      setStatus("record error: " + (e instanceof Error ? e.message : String(e)));
    }
    modeRef.current = "idle";
  }

  async function generate() {
    const text = premise.trim();
    if (!text || genBusy) return;
    setGenBusy(true);
    setScriptStatus("✨ thinking…");
    try {
      const { script, leftConfig, rightConfig } = await generateScript(text, {
        language: langLabel,
        onStage: (m) => setScriptStatus("✨ " + m),
        onDownload: (f) => setScriptStatus(`downloading model… ${Math.round(f * 100)}%`),
      });
      edit((d) => ({
        ...d,
        left: leftConfig,
        right: rightConfig,
        lines: script.lines.map((l) => ({ who: l.who, text: l.text, shot: (l.shot ?? "wide") as ShotKind })),
      }));
      setScriptStatus("");
      setScriptMagicOpen(false); // done → back to the studio
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setScriptStatus(
        msg.includes("not available")
          ? "Prompt API unavailable — Chrome + chrome://flags/#prompt-api-for-gemini-nano"
          : "script error: " + msg,
      );
    }
    setGenBusy(false);
  }

  return (
    <div style={{ display: "flex", height: "100vh", background: "#0d0618", color: "#cdd6f4", font: "13px ui-monospace, monospace" }}>
      {/* ---------- left: studio panel ---------- */}
      <div style={{ width: "400px", flexShrink: 0, overflowY: "auto", padding: "14px", display: "flex", flexDirection: "column", gap: "12px", borderRight: "1px solid #241f36" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontWeight: 700, fontSize: "16px", color: "#fff" }}>🎬 Scene Studio</span>
          <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
            <button onClick={undo} disabled={!canUndo} title="Undo (⌘Z)" style={{ ...fieldStyle, cursor: canUndo ? "pointer" : "default", opacity: canUndo ? 1 : 0.4, padding: "5px 9px" }}>↺ undo</button>
            <button onClick={redo} disabled={!canRedo} title="Redo (⌘⇧Z)" style={{ ...fieldStyle, cursor: canRedo ? "pointer" : "default", opacity: canRedo ? 1 : 0.4, padding: "5px 9px" }}>redo ↻</button>
            <button onClick={share} title="copy a shareable link (#config)" style={{ ...altBtn, padding: "5px 10px" }}>🔗 share</button>
          </div>
        </div>

        {editing ? (
          /* ----- avatar edit mode: live autosave; leave with Done ----- */
          <Section title={`Editing ${editing} character`}>
            <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
              <button onClick={() => setEditing(null)} style={panelBtn}>✔ Done</button>
              {aiOk && (
                <button onClick={() => setMagic({ side: editing })} style={altBtn} title="design with AI">
                  ✨ magic
                </button>
              )}
              <button onClick={() => setSide(editing, { ...randomConfig(), view: (editing === "left" ? left : right).view })} style={{ ...fieldStyle, cursor: "pointer" }} title="randomise this character">
                🎲 random
              </button>
            </div>
            <div style={{ display: "flex", gap: "4px", alignItems: "center" }} title="voice for this character">
              <span style={{ fontSize: "11px", color: "#8a93b2" }}>🎙️ voice</span>
              <select
                value={voiceSel[editing] ?? ""}
                onChange={(e) => setVoiceSel((s) => ({ ...s, [editing]: e.target.value || undefined }))}
                style={{ ...fieldStyle, flex: 1, minWidth: 0, fontSize: "12px" }}
              >
                <option value="">🔀 auto ({langLabel})</option>
                {voiceGroups.map((g) => (
                  <optgroup key={g.base} label={g.label}>
                    {g.voices.map((v) => (
                      <option key={v.voiceURI || v.name} value={v.name}>
                        {v.name} · {v.lang}{v.localService ? "" : " 📶"}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <button onClick={() => previewVoice(editing)} style={{ ...fieldStyle, cursor: "pointer" }} title="preview voice">
                🔊
              </button>
            </div>
            <AvatarEditor value={editing === "left" ? left : right} onChange={(cfg) => setSide(editing, cfg)} defaultLayout="kompakt" showLayoutPicker={false} showRandom={false} />
          </Section>
        ) : (
          <>
            <Section title="Cast">
              <div style={{ display: "flex", gap: "10px" }}>
                {(["left", "right"] as Side[]).map((side) => (
                  <div key={side} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", padding: "8px", border: "1px solid #241f36", borderRadius: "10px" }}>
                    <AvatarThumb config={side === "left" ? left : right} />
                    <span style={{ fontSize: "11px", color: "#8a93b2", textTransform: "uppercase", letterSpacing: ".05em" }}>{side}</span>
                    <div style={{ display: "flex", gap: "4px" }}>
                      <button onClick={() => setEditing(side)} style={{ ...panelBtn, padding: "6px 10px" }}>✏️ Edit</button>
                      {aiOk && (
                        <button onClick={() => setMagic({ side })} style={{ ...altBtn, padding: "6px 9px" }} title="design with AI">
                          ✨
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Section>

            <ScriptEditor lines={lines} setLines={setLines} onOpenMagic={() => setScriptMagicOpen(true)} aiOk={aiOk} />

            <Section title="Background">
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                <select value={bgName} onChange={(e) => pickBg(e.target.value)} style={fieldStyle}>
                  {[...Object.keys(colorPresets), ...Object.keys(imagePresets)].map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                  {bgName === "upload" && <option value="upload">upload</option>}
                </select>
                <label style={{ ...fieldStyle, cursor: "pointer", display: "flex", alignItems: "center", gap: "4px" }}>
                  color
                  <input type="color" defaultValue="#12082a" onInput={(e) => { const v = (e.target as HTMLInputElement).value; edit((d) => ({ ...d, bg: v, bgName: "color" })); }} style={{ background: "none", border: "none", width: "24px", height: "20px", padding: 0 }} />
                </label>
                <label style={{ ...fieldStyle, cursor: "pointer" }}>
                  image…
                  <input type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && pickBgFile(e.target.files[0])} style={{ display: "none" }} />
                </label>
                <label style={{ ...fieldStyle, cursor: "pointer", display: "flex", alignItems: "center", gap: "5px" }} title="show the ● LIVE badge">
                  <input type="checkbox" checked={doc.showLive} onChange={(e) => edit((d) => ({ ...d, showLive: e.target.checked }))} />
                  ● LIVE badge
                </label>
              </div>
            </Section>
          </>
        )}

        <div style={{ marginTop: "auto", paddingTop: "10px", fontSize: "11px", color: "#ffffff77" }}>
          <a href={REPO} target="_blank" rel="noreferrer" style={{ color: "#fff" }}>@retro-antlitz-kartei</a>
        </div>
      </div>

      {/* ---------- right: stage ---------- */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "14px", padding: "16px", minWidth: 0 }}>
        <canvas
          ref={canvasRef}
          style={{ height: "78vh", width: "auto", imageRendering: "pixelated", borderRadius: "12px", boxShadow: "0 12px 40px #0008", background: "#0d0618" }}
        />
        <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
          <button onClick={play} style={panelBtn}>▶ Play</button>
          <button onClick={record} style={altBtn}>● Record webm</button>
          {status && <span style={{ color: "#8a93b2" }}>{status}</span>}
        </div>
      </div>

      {magic && (
        <MagicModal
          onConfig={(cfg) => {
            const view = (magic.side === "left" ? left : right).view;
            setSide(magic.side, { ...cfg, view });
          }}
          onClose={() => setMagic(null)}
        />
      )}
      {scriptMagicOpen && (
        <ScriptMagicModal
          premise={premise}
          setPremise={setPremise}
          lang={lang}
          setLang={setLang}
          languages={languages}
          onGenerate={generate}
          busy={genBusy}
          status={scriptStatus}
          onClose={() => setScriptMagicOpen(false)}
        />
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
