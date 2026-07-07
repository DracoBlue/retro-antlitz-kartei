// One-sentence premise → a short two-character dialogue + two avatar looks,
// via Chrome's on-device Prompt API (Gemini Nano). "Skript aus einem Satz".
// Stage 1: premise → { left, right, lines[] }. Stage 2: each look → AvatarConfig
// (reusing configFromPrompt). Chrome-only, experimental — lives in the demo.
import type { AvatarConfig } from "@retro-antlitz-kartei/generator";
import { configFromPrompt } from "./ai.js";

/* eslint-disable @typescript-eslint/no-explicit-any */
function getLM(): any | null {
  const g = globalThis as any;
  return g.LanguageModel ?? g.ai?.languageModel ?? null;
}

export interface ScriptLine {
  who: "left" | "right";
  text: string;
  shot?: "wide" | "front" | "closeup";
}
export interface GeneratedScript {
  /** One-line visual description of each character. */
  left: string;
  right: string;
  lines: ScriptLine[];
}

const DIALOGUE_SCHEMA = {
  type: "object",
  properties: {
    left: { type: "string", description: "one-line visual look of the LEFT character (clothes, hair, vibe)" },
    right: { type: "string", description: "one-line visual look of the RIGHT character" },
    lines: {
      type: "array",
      minItems: 4,
      maxItems: 8,
      items: {
        type: "object",
        properties: {
          who: { type: "string", enum: ["left", "right"] },
          text: { type: "string", description: "the spoken line, under ~12 words" },
          shot: { type: "string", enum: ["wide", "front", "closeup"], description: "camera framing" },
        },
        required: ["who", "text"],
        additionalProperties: false,
      },
    },
  },
  required: ["left", "right", "lines"],
  additionalProperties: false,
} as const;

function dialogueSystem(language: string): string {
  return [
    "You are a snappy comedy writer for short vertical videos.",
    "Given a one-sentence premise, invent two pixel-art avatar characters, 'left' and 'right',",
    "and write a short, punchy back-and-forth between them.",
    "Rules:",
    "- 4 to 6 lines total, alternating left/right, starting with left.",
    "- Each line is spoken dialogue, under ~12 words, natural and funny.",
    "- Give each character a vivid one-line visual look (hair, clothes, vibe).",
    "- Use 'closeup' shots for punchlines/reactions, 'front' when they address the viewer, else 'wide'.",
    `- Write ALL dialogue text in ${language}, regardless of the premise's language.`,
    "Respond with structured JSON only.",
  ].join("\n");
}

/** Create a dedicated dialogue-writing session (separate system prompt from the avatar one). */
export async function createScriptSession(language = "English", onDownload?: (fraction: number) => void): Promise<any> {
  const LM = getLM();
  if (!LM) throw new Error("Prompt API not available in this browser.");
  return LM.create({
    expectedInputs: [{ type: "text" }],
    expectedOutputs: [{ type: "text" }],
    initialPrompts: [{ role: "system", content: dialogueSystem(language) }],
    monitor(m: any) {
      m?.addEventListener?.("downloadprogress", (e: any) => onDownload?.(e.loaded ?? 0));
    },
  });
}

function parseJson(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return JSON.parse(text.replace(/```json|```/g, "").trim());
  }
}

/** Stage 1: premise → dialogue + two character looks. */
export async function writeDialogue(session: any, premise: string): Promise<GeneratedScript> {
  let text: string;
  try {
    text = await session.prompt(premise, { responseConstraint: DIALOGUE_SCHEMA });
  } catch {
    text = await session.prompt(`${premise}\n\nReturn only the JSON dialogue.`);
  }
  const data = parseJson(text) as GeneratedScript;
  if (!Array.isArray(data.lines) || !data.lines.length) throw new Error("no dialogue returned");
  // keep only valid lines; ensure it starts with 'left' and alternates loosely
  data.lines = data.lines.filter((l) => l && (l.who === "left" || l.who === "right") && typeof l.text === "string" && l.text.trim());
  return data;
}

export interface ScriptResult {
  script: GeneratedScript;
  leftConfig: AvatarConfig;
  rightConfig: AvatarConfig;
}

/**
 * Full "script from one sentence": write the dialogue, then turn each character
 * look into an AvatarConfig. Stages are surfaced via `onStage` for UI status.
 */
export async function generateScript(
  premise: string,
  opts: { language?: string; onStage?: (msg: string) => void; onDownload?: (f: number) => void } = {},
): Promise<ScriptResult> {
  const { language = "English", onStage, onDownload } = opts;
  onStage?.("Writing the dialogue…");
  const session = await createScriptSession(language, onDownload);
  let script: GeneratedScript;
  try {
    script = await writeDialogue(session, premise);
  } finally {
    session.destroy?.();
  }
  onStage?.("Designing the two characters…");
  const avatarSession = await (await import("./ai.js")).createAiSession(onDownload);
  try {
    const leftConfig = await configFromPrompt(avatarSession, script.left);
    const rightConfig = await configFromPrompt(avatarSession, script.right);
    return { script, leftConfig, rightConfig };
  } finally {
    (avatarSession as any).destroy?.();
  }
}
