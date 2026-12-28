import { expect, it } from "vitest";
import { splitWord } from "../src/core/letters";
import { Practice } from "../src/core/practice";

const odds = (sign: number, p = 0.9) => Float32Array.from({ length: 32 }, (_, k) => (k === sign ? p : (1 - p) / 31));

function holdSign(p: Practice, sign: number | null, from: number, frames = 20, sure = 0.9) {
  const seen = Array.from({ length: frames }, (_, i) => p.see(sign === null ? null : odds(sign, sure), from + i * 50));
  return { hits: seen.filter((s) => s.hit).length, last: seen[seen.length - 1]! };
}

it("fills the word letter by letter", () => {
  const p = new Practice(splitWord("بيت").steps);
  for (let i = 0; i < 3; i++) expect(holdSign(p, p.target!.sign, i * 2000).hits).toBe(1);
  expect(p.progress).toEqual({ marks: ["done", "done", "done"], now: 3, finished: true });
});
it("needs the same letter to be held again when it comes twice", () => {
  const p = new Practice(splitWord("مم").steps);
  const sign = p.target!.sign;
  const first = Array.from({ length: 16 }, (_, i) => p.see(odds(sign), i * 50)).filter((s) => s.hit);
  expect(first).toHaveLength(1);
  expect(p.progress.now).toBe(1);
});
it("names the sign it sees when it is not the wanted one", () => {
  const p = new Practice(splitWord("ب").steps);
  const other = splitWord("س").steps[0]!.sign;
  const r = holdSign(p, other, 0);
  expect(r).toMatchObject({ hits: 0, last: { other, hold: 0 } });
});
it("says nothing while the network is unsure or no hand is seen", () => {
  const p = new Practice(splitWord("ب").steps);
  expect(holdSign(p, 0, 0, 20, 0.3).last.other).toBeNull();
  expect(holdSign(p, null, 2000).last).toEqual({ hold: 0, hit: false, other: null });
});
it("can skip, and ignores frames after the end", () => {
  const p = new Practice(splitWord("ب").steps);
  p.skip();
  p.skip();
  expect(p.progress).toEqual({ marks: ["skipped"], now: 1, finished: true });
  expect(p.see(odds(1), 0).hit).toBe(false);
});
it("can go back and jump, and finishes only when every letter is dealt with", () => {
  const p = new Practice(splitWord("بيت").steps);
  p.back();
  expect(p.progress.now).toBe(0);
  p.jump(2);
  expect(p.progress.marks).toEqual(["todo", "todo", "now"]);
  p.skip();
  expect(p.progress).toEqual({ marks: ["now", "todo", "skipped"], now: 0, finished: false });
  p.skip();
  p.back();
  expect(p.progress.marks).toEqual(["now", "todo", "skipped"]);
  p.jump(9);
  expect(p.progress.now).toBe(0);
});
it("uses a longer or shorter holding time from the next picture on", () => {
  let time = 1500;
  const p = new Practice(splitWord("بب").steps, () => time);
  const sign = p.target!.sign;
  expect(holdSign(p, sign, 0, 25).hits).toBe(0);
  time = 400;
  expect(holdSign(p, sign, 1250, 3).hits).toBe(1);
});
