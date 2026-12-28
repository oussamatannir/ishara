import { expect, it } from "vitest";
import { Hold } from "../src/core/hold";

const play = (h: Hold, labels: (string | null)[], from = 0, step = 50) =>
  labels.map((l, i) => h.push(l, from + i * step));
const of = (n: number, l: string | null) => Array<string | null>(n).fill(l);

it("accepts a sign once after it is held", () => {
  const r = play(new Hold(), of(40, "seen"));
  expect(r.filter((x) => x.done)).toHaveLength(1);
  expect(r.findIndex((x) => x.done)).toBe(14);
});
it("ignores one wrong frame", () => {
  const f = of(16, "seen");
  f[9] = "sheen";
  expect(play(new Hold(), f).some((x) => x.done)).toBe(true);
});
it("does not accept two signs that keep swapping", () => {
  const f = Array.from({ length: 60 }, (_, i) => (i % 2 ? "ra" : "zay"));
  expect(play(new Hold(), f).some((x) => x.done)).toBe(false);
});
it("starts again when the hand leaves the picture", () => {
  const h = new Hold();
  play(h, of(10, "ba"));
  play(h, of(8, null), 500);
  const after = play(h, of(8, "ba"), 900);
  expect(after.some((x) => x.done)).toBe(false);
  expect(after[0]!.progress).toBe(0);
});
it("can take the same letter twice after a reset", () => {
  const h = new Hold();
  expect(play(h, of(16, "meem")).some((x) => x.done)).toBe(true);
  h.reset();
  expect(play(h, of(16, "meem"), 800).some((x) => x.done)).toBe(true);
});
it("still counts on a slow computer, where pictures come 400 ms apart", () => {
  const h = new Hold();
  const done = [0, 400, 800, 1200].map((t) => h.push("ba", t).done);
  expect(done.filter(Boolean)).toHaveLength(1);
});
it("never counts from only two pictures", () => {
  const h = new Hold();
  expect([0, 900].map((t) => h.push("ba", t).done)).toEqual([false, false]);
});
