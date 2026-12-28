import { describe, expect, it } from "vitest";
import fixture from "../../shared/points-fixture.json";
import { normalise } from "../src/core/normalise";

describe("normalise", () => {
  it("gives the same numbers as the Python training code", () => {
    for (const c of fixture) {
      const out = normalise(c.input.flat(), c.left);
      c.output.flat().forEach((v, i) => expect(Math.abs(out[i]! - v)).toBeLessThan(1e-5));
    }
  });
  it("returns zeros for a collapsed hand", () => {
    expect([...normalise(new Float32Array(63).fill(1), false)].every((v) => v === 0)).toBe(true);
  });
});
