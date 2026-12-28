import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ENGLISH, SIGNS, splitEnglish, splitWord, MAX_SIGNS } from "../src/core/letters";

const letters = (t: string) => splitWord(t).steps.map((s) => SIGNS[s.sign]!.letter);

describe("letters", () => {
  it("keeps the order the network was trained on", () => {
    const py = readFileSync(new URL("../../ml/ishara_ml/labels.py", import.meta.url), "utf8");
    const names = [...py.matchAll(/"([a-z]+)"/g)].map((m) => m[1]);
    expect(names.slice(0, 32)).toEqual(SIGNS.map((s) => s.id));
  });
  it("knows that the data set calls the two finger sign ta, and the Tah sign taa", () => {
    expect(SIGNS.find((s) => s.id === "ta")!.letter).toBe("ت");
    expect(SIGNS.find((s) => s.id === "taa")!.letter).toBe("ط");
  });
  it("splits a name", () => expect(letters("أسامة")).toEqual(["ا", "س", "ا", "م", "ة"]));
  it("keeps what was typed for display", () => expect(splitWord("أمل").steps[0]!.written).toBe("أ"));
  it("uses one sign for lam-alif, also with a hamza", () => {
    expect(letters("سلام")).toEqual(["س", "لا", "م"]);
    expect(splitWord("لأ").steps).toHaveLength(1);
  });
  it("ignores vowel marks and the stretching line", () => expect(letters("مُحَمَّــد")).toEqual(["م", "ح", "م", "د"]));
  it("handles hamza forms", () => {
    expect(letters("لؤي")).toEqual(["ل", "و", "ي"]);
    expect(splitWord("سماء").skipped).toEqual(["ء"]);
  });
  it("marks where a second word starts", () =>
    expect(splitWord(" بنت حلوة ").steps.map((s) => s.gap)).toEqual([false, false, false, true, false, false, false]));
  it("reports Latin letters, digits and emoji instead of failing", () => {
    const r = splitWord("Sam 7 👋");
    expect(r.steps).toEqual([]);
    expect(r.skipped).toEqual(["S", "a", "m", "7", "👋"]);
  });
  it("stops at the longest word", () => {
    const r = splitWord("ب".repeat(30));
    expect(r.steps).toHaveLength(MAX_SIGNS);
    expect(r.tooLong).toBe(true);
  });
  it("accepts empty text", () => expect(splitWord("   ").steps).toEqual([]));
});

it("splits English, with small letters and accents", () => {
  const { steps, skipped, moving } = splitEnglish("Élan b");
  expect(steps.map((s) => ENGLISH[s.sign]!.letter).join("")).toBe("ELANB");
  expect(steps[4]!.gap).toBe(true);
  expect([skipped, moving]).toEqual([[], []]);
});
it("says which English letters are movements", () => {
  expect(splitEnglish("jazz 1!")).toMatchObject({ moving: ["J", "Z"], skipped: ["1", "!"] });
  expect(ENGLISH).toHaveLength(24);
});
