import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import arAnswers from "../../results/answers.json";
import arExamples from "../../results/examples.json";
import arGuides from "../../results/guides.json";
import arNetwork from "../../results/network.json";
import enAnswers from "../../results/english/answers.json";
import enExamples from "../../results/english/examples.json";
import enGuides from "../../results/english/guides.json";
import enNetwork from "../../results/english/network.json";
import { ENGLISH, SIGNS } from "../src/core/letters";
import { HEADS, Network, TOKENS } from "../src/core/network";

function load(name: string): ArrayBuffer {
  const file = readFileSync(new URL(`../public/model/${name}`, import.meta.url));
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
}

const ALL = [
  { name: "Arabic", signs: SIGNS, file: load("ishara.bin"), info: arNetwork, answers: arAnswers, examples: arExamples as Record<string, number[][]>, guides: arGuides as Record<string, number[][]> },
  { name: "English", signs: ENGLISH, file: load("english.bin"), info: enNetwork, answers: enAnswers, examples: enExamples as Record<string, number[][]>, guides: enGuides as Record<string, number[][]> },
];

describe.each(ALL)("the $name network", ({ signs, file, info, answers, examples, guides }) => {
  const net = new Network(info.tensors, file);
  it("gives PyTorch's answers for real hands", () => {
    expect(answers.length).toBeGreaterThan(5);
    for (const a of answers) {
      const { odds, looked } = net.run(a.points);
      expect(odds).toHaveLength(signs.length);
      a.odds.forEach((o, i) => expect(Math.abs(odds[i]! - o)).toBeLessThan(1e-4));
      expect(looked.reduce((x, y) => x + y, 0)).toBeCloseTo(1, 5);
    }
  });
  it("uses the same order of signs as the site", () => expect(info.signs).toEqual(signs.map((s) => s.id)));
  it("has example hands and a guide for every sign, and reads its own guides right", () => {
    signs.forEach((s, k) => {
      expect(examples[s.id]!.length).toBeGreaterThan(0);
      const { odds } = net.run(guides[s.id]!.flat());
      expect(odds.indexOf(Math.max(...odds)), s.name).toBe(k);
    });
  });
  it("keeps a true record of what happened inside, without changing the answer", () => {
    const p = answers[0]!.points;
    const plain = net.run(p);
    const seen = net.run(p, true);
    expect(plain.trace).toBeUndefined();
    expect(seen.odds).toEqual(plain.odds);
    expect(seen.trace!.shares).toHaveLength(4);
    expect(seen.trace!.lit).toHaveLength(5);
    for (const layer of seen.trace!.shares)
      for (let r = 0; r < HEADS * TOKENS; r++) expect(layer.slice(r * TOKENS, (r + 1) * TOKENS).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 4);
    for (const l of seen.trace!.lit) expect(Math.max(...l)).toBeCloseTo(1, 5);
  });
  it("refuses a file that was cut off", () => expect(() => new Network(info.tensors, file.slice(0, 400))).toThrow());
  // Shared build machines have no steady speed, so this one is for a real computer.
  it.skipIf(!!process.env.CI)("keeps up with a camera at 15 pictures a second, also on a slow laptop", () => {
    // The median: a program that happens to run at the same time must not decide this.
    const times = Array.from({ length: 30 }, () => {
      const t = performance.now();
      net.run(answers[0]!.points, true);
      return performance.now() - t;
    }).sort((x, y) => x - y);
    expect(times[15]).toBeLessThan(1000 / 15);
  });
});
