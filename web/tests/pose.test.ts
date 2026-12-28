import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import english from "../../results/english/guides.json";
import arabic from "../../results/guides.json";
import model from "../src/core/hand-model.json";
import { LIMITS, mix, place, solve, type Pose, type Rest } from "../src/core/pose";

const vector = (v: number[]) => new Vector3().fromArray(v);
const rest: Rest = new Map(model.joints.map((j) => [j.name, vector(j.at)]));
const hinges = model.hinges.map(vector);
const pose = (rows: number[][]) => solve(rows.flat(), rest, hinges);
const guides = arabic as Record<string, number[][]>;
const FINGERS = ["index", "middle", "ring", "pinky"];
const joints = (p: Pose, f: string) => {
  const all = place(p, rest);
  return ["phalanx-proximal", "phalanx-intermediate", "phalanx-distal", "tip"].map((k) => all.get(`${f}-finger-${k}`)!.at);
};
const degrees = (a: Vector3, b: Vector3) => (a.angleTo(b) * 180) / Math.PI;

describe.each([...Object.entries(guides), ...Object.entries(english as Record<string, number[][]>)])("the 3D hand for %s", (_, rows) => {
  const p = pose(rows);
  const at = (j: number) => new Vector3(rows[j]![0], -rows[j]![1]!, -rows[j]![2]!);

  it("keeps the length of every bone and never bends a finger further than a real one", () => {
    FINGERS.forEach((f) => {
      const [a, b, c, d] = joints(p, f) as [Vector3, Vector3, Vector3, Vector3];
      expect(a.distanceTo(b)).toBeCloseTo(rest.get(`${f}-finger-phalanx-proximal`)!.distanceTo(rest.get(`${f}-finger-phalanx-intermediate`)!), 5);
      const [one, two, three] = [b.clone().sub(a), c.clone().sub(b), d.clone().sub(c)];
      expect(degrees(one, two), `${f}, middle joint`).toBeLessThan(LIMITS.middle[1] + 4);
      expect(degrees(two, three), `${f}, last joint`).toBeLessThan(LIMITS.last[1] + 4);
      // No sideways break: all three parts lie in one plane, as on a hinge.
      if (degrees(one, two) > 25 && degrees(two, three) > 25) expect(Math.abs(90 - degrees(one.clone().cross(two), three)), `${f}, sideways`).toBeLessThan(14);
    });
  });

  it("points open fingers the way the hand points say", () => {
    FINGERS.forEach((f, i) => {
      const k = 5 + i * 4;
      const seen = [0, 1, 2].map((n) => at(k + n + 1).sub(at(k + n)));
      if (degrees(seen[0]!, seen[1]!) > 20 || degrees(seen[1]!, seen[2]!) > 20) return;
      const [a, , , d] = joints(p, f);
      expect(degrees(d!.clone().sub(a!), at(k + 3).sub(at(k))), f).toBeLessThan(16);
    });
  });
});

// The four signs whose fingers once came out twisted: the hand finder cannot see how far away hidden fingertips are.
it.each(["aleff", "dhad", "saad", "waw"])("closes all four fingers into a fist for %s", (id) => {
  const p = pose(guides[id]!);
  const palm = place(p, rest).get("middle-finger-phalanx-proximal")!.at.length();
  for (const f of FINGERS) {
    const [knuckle, , , tip] = joints(p, f);
    expect(tip!.distanceTo(knuckle!) / palm, f).toBeLessThan(0.5);
  }
});

it("moves from one sign to the next without a jump at either end", () => {
  const [a, b] = [pose(guides.seen!), pose(guides.saad!)];
  const tip = (t: number) => joints(mix(a, b, t), "index")[3]!;
  expect(tip(0).distanceTo(joints(a, "index")[3]!)).toBeLessThan(1e-6);
  expect(tip(1).distanceTo(joints(b, "index")[3]!)).toBeLessThan(1e-6);
  for (let i = 0; i < 100; i++) expect(tip(i / 100).distanceTo(tip((i + 1) / 100))).toBeLessThan(0.02);
});
