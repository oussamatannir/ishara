import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import final from "../../results/final.json";
import validation from "../../results/validation.json";
import ablation from "../../results/ablation.json";
import enFinal from "../../results/english/final.json";
import enValidation from "../../results/english/validation.json";

const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
type Score = { accuracy: number | { mean: number } };
const mean = (s: Score) => (typeof s.accuracy === "number" ? s.accuracy : s.accuracy.mean);

const rows: [string, Score, Score][] = [
  ...Object.keys(validation.baselines).map((k) => [k, (validation.baselines as any)[k].test, (final.baselines as any)[k]] as [string, Score, Score]),
  ...Object.keys(validation.networks).map((k) => [`${k} network`, (validation.networks as any)[k].test, (final.networks as any)[k]] as [string, Score, Score]),
];

it.each(rows)("README shows the saved scores of the %s", (name, own, other) => {
  const line = readme.split("\n").find((l) => l.startsWith("|") && l.toLowerCase().includes(name));
  expect(line).toBeDefined();
  expect(line).toContain(pct(mean(own)));
  expect(line).toContain(pct(mean(other)));
});

it.each(Object.entries(ablation))("README shows what '%s' scored", (name, s) => {
  const line = readme.split("\n").find((l) => l.startsWith("|") && l.toLowerCase().includes(name));
  expect(line).toContain(pct(mean(s as Score)));
});

const english = readme.slice(readme.indexOf("## The English alphabet"), readme.indexOf("## Limits"));
const enRows: [string, Score, Score][] = [
  ...Object.keys(enValidation.baselines).map((k) => [k, (enValidation.baselines as any)[k].val, (enFinal.baselines as any)[k]] as [string, Score, Score]),
  ["points network", enValidation.networks.points.val, enFinal.networks.points],
];

it.each(enRows)("README shows the saved English scores of the %s", (name, own, other) => {
  const line = english.split("\n").find((l) => l.startsWith("|") && l.toLowerCase().includes(name));
  expect(line).toContain(pct(mean(own)));
  expect(line).toContain(pct(mean(other)));
});
