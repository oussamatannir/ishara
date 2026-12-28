import { expect, it } from "vitest";
import { Swipe } from "../src/core/swipe";

/** Moves a hand with a palm of 0.2 from one place to another and counts the swipes. */
const move = (s: Swipe, from: [number, number], to: [number, number], start: number, ms: number) => {
  let n = 0;
  const steps = Math.max(3, Math.round(ms / 33));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (s.push({ x: from[0] + (to[0] - from[0]) * t, y: from[1] + (to[1] - from[1]) * t, palm: 0.2 }, start + t * ms)) n++;
  }
  return n;
};

it("sees a quick sideways swipe, in both directions", () => {
  expect(move(new Swipe(), [0.3, 0.5], [0.75, 0.5], 0, 300)).toBe(1);
  expect(move(new Swipe(), [0.8, 0.5], [0.3, 0.55], 0, 300)).toBe(1);
});
it("does not count the way back", () => {
  const s = new Swipe();
  expect(move(s, [0.3, 0.5], [0.75, 0.5], 0, 300)).toBe(1);
  expect(move(s, [0.75, 0.5], [0.3, 0.5], 500, 300)).toBe(0);
  expect(move(s, [0.3, 0.5], [0.75, 0.5], 2600, 300)).toBe(1);
});
it("ignores slow drifting, lowering the hand and small shakes", () => {
  expect(move(new Swipe(), [0.2, 0.5], [0.9, 0.5], 0, 3000)).toBe(0);
  expect(move(new Swipe(), [0.5, 0.3], [0.55, 0.95], 0, 250)).toBe(0);
  expect(move(new Swipe(), [0.45, 0.5], [0.6, 0.5], 0, 120)).toBe(0);
});
it("survives one lost picture but not a hand that was gone", () => {
  const s = new Swipe();
  s.push({ x: 0.2, y: 0.5, palm: 0.2 }, 0);
  s.push(null, 60);
  s.push({ x: 0.4, y: 0.5, palm: 0.2 }, 120);
  expect(s.push({ x: 0.6, y: 0.5, palm: 0.2 }, 200)).toBe(true);
  const t = new Swipe();
  t.push({ x: 0.2, y: 0.5, palm: 0.2 }, 0);
  t.push({ x: 0.6, y: 0.5, palm: 0.2 }, 500);
  expect(t.push({ x: 0.61, y: 0.5, palm: 0.2 }, 530)).toBe(false);
});
