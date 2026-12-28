/** 21 hand points as x, y, z in turn. */
export type Hand = Float32Array;

const WRIST = 0;
const MIDDLE_KNUCKLE = 9;

/** Same as `ml/ishara_ml/points.py`: wrist at 0, palm length 1, left hands mirrored, rotation kept. */
export function normalise(xyz: ArrayLike<number>, left: boolean): Hand {
  const out = new Float32Array(63);
  const side = left ? -1 : 1;
  for (let i = 0; i < 21; i++) {
    out[i * 3] = side * (xyz[i * 3]! - xyz[WRIST]!);
    out[i * 3 + 1] = xyz[i * 3 + 1]! - xyz[WRIST + 1]!;
    out[i * 3 + 2] = xyz[i * 3 + 2]! - xyz[WRIST + 2]!;
  }
  const k = MIDDLE_KNUCKLE * 3;
  const size = Math.hypot(out[k]!, out[k + 1]!, out[k + 2]!);
  if (!(size >= 1e-6)) return new Float32Array(63);
  for (let i = 0; i < 63; i++) out[i]! /= size;
  return out;
}
