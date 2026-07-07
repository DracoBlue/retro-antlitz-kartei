import { composeSprite, type PartId, type SpriteCanvas } from "@retro-antlitz-kartei/generator";
import type { CastMember } from "./types.js";
import type { PreparedScene } from "./timing.js";

/**
 * Get (and cache) a composed sprite for a cast member with a given facing and
 * mouth. Side views ("left"/"right") share one right-facing sprite — the
 * renderer mirrors "left" — so we only ever compose "front" or "right".
 */
export function memberSprite(
  prepared: PreparedScene,
  memberId: string,
  member: CastMember,
  view: "left" | "right" | "front",
  mouth: PartId<"mouth">,
): SpriteCanvas {
  const composedView: "front" | "right" = view === "front" ? "front" : "right";
  const key = `${memberId}|${composedView}|${mouth}`;
  const hit = prepared.cache.get(key);
  if (hit) return hit;
  const sprite = composeSprite({ ...member.config, view: composedView, mouth }, composedView);
  prepared.cache.set(key, sprite);
  return sprite;
}
