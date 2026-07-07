export type { Scene, Line, CastMember, WordTiming, Background, Shot, Side, Prop } from "./types.js";
export {
  prepareScene,
  sceneDuration,
  lineAt,
  wordAt,
  estimateDurationMs,
  synthWords,
  type PreparedScene,
  type TimedLine,
} from "./timing.js";
export { VISEME_MOUTH, visemeAt, type Viseme } from "./visemes.js";
export { memberSprite } from "./sprites.js";
export { drawCaption, type CaptionStyle } from "./caption.js";
export { renderFrame, renderSceneFrame, drawScene, type Playhead } from "./render.js";
export { duo, defaultBackground, imageBackground, vignette, neonBadge, sparkles, type DuoOptions } from "./helpers.js";
export {
  recordScene,
  recordSceneSpoken,
  recordSceneWithAudio,
  playScene,
  type RecordOptions,
  type RecordSpokenOptions,
  type RecordAudioOptions,
  type PlayHandle,
} from "./record.js";
export { beepBuffer, BEEP_FREQS } from "./audio.js";
export { speakScene, type SpeakOptions, type SpeakHandle, type VoiceSpec } from "./speech.js";


