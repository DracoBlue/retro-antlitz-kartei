import { describe, it, expect } from "vitest";
import { configFromSeed } from "@retro-antlitz-kartei/generator";
import { duo, prepareScene, estimateDurationMs, synthWords, lineAt, wordAt, visemeAt, VISEME_MOUTH } from "./index.js";

describe("prepareScene timeline", () => {
  const scene = duo(configFromSeed("A"), configFromSeed("B"), [
    { who: "left", text: "hello there world" },
    { who: "right", text: "hi", shot: { closeup: "right" } },
  ]);
  const prep = prepareScene(scene);

  it("lays lines out sequentially without gaps", () => {
    expect(prep.lines).toHaveLength(2);
    expect(prep.lines[0].startMs).toBe(0);
    expect(prep.lines[1].startMs).toBe(prep.lines[0].endMs);
    expect(prep.durationMs).toBe(prep.lines[1].endMs);
  });

  it("finds the active line and word at a time", () => {
    expect(lineAt(prep, 0)?.who).toBe("left");
    expect(lineAt(prep, prep.durationMs + 1000)?.who).toBe("right"); // clamps past end
    expect(lineAt(prep, -1)).toBeNull();
    const first = prep.lines[0];
    expect(wordAt(first, first.words[0].start)).toBe(0);
  });
});

describe("estimateDurationMs / synthWords", () => {
  it("has a floor and grows with length", () => {
    expect(estimateDurationMs("")).toBeGreaterThanOrEqual(900);
    expect(estimateDurationMs("hi")).toBeLessThan(estimateDurationMs("a considerably longer line of dialogue"));
  });

  it("splits text into ordered, non-overlapping word spans", () => {
    const words = synthWords("one two three", 3000);
    expect(words.map((w) => w.word)).toEqual(["one", "two", "three"]);
    expect(words[0].start).toBe(0);
    for (let i = 1; i < words.length; i++) expect(words[i].start).toBe(words[i - 1].end);
    expect(synthWords("   ", 1000)).toEqual([]);
  });
});

describe("duo layout", () => {
  it("faces the two characters at each other on a 9:16 stage", () => {
    const s = duo(configFromSeed("A"), configFromSeed("B"), []);
    expect(s.size).toEqual({ w: 540, h: 960 });
    expect(s.cast.left.view).toBe("right");
    expect(s.cast.right.view).toBe("left");
    expect(s.cast.left.x).toBeLessThan(s.cast.right.x);
  });
});

describe("visemes", () => {
  it("maps every viseme to a known mouth part id", () => {
    for (const mouth of Object.values(VISEME_MOUTH)) expect(typeof mouth).toBe("string");
  });

  it("rests between words and flaps while a word is active", () => {
    const prep = prepareScene(duo(configFromSeed("A"), configFromSeed("B"), [{ who: "left", text: "one two" }]));
    const line = prep.lines[0];
    expect(visemeAt(line, -5)).toBe("rest");
    expect(["open", "wide", "round"]).toContain(visemeAt(line, line.words[0].start + 1));
  });
});
