/**
 * Turns 21 hand points into rotations for a 3D hand. The model keeps its own bone lengths and bends only where, and as
 * far as, a real hand does, so every sign is made by the same believable hand.
 */
import { Matrix4, Quaternion, Vector3 } from "three";

/** One finger: its four points in the 21, and the model's joints from the knuckle to the tip. */
const FINGERS = [
  { points: [1, 2, 3, 4], bones: ["thumb-metacarpal", "thumb-phalanx-proximal", "thumb-phalanx-distal", "thumb-tip"] },
  ...(["index", "middle", "ring", "pinky"] as const).map((f, i) => ({
    points: [0, 1, 2, 3].map((k) => 5 + i * 4 + k),
    bones: ["phalanx-proximal", "phalanx-intermediate", "phalanx-distal", "tip"].map((b) => `${f}-finger-${b}`),
  })),
];
/** Where every joint of the model is at rest, by name. The wrist is at zero. */
export type Rest = Map<string, Vector3>;

/** The whole hand's turn, then three bends for each finger, each relative to the part before it. */
export interface Pose {
  palm: Quaternion;
  bends: Quaternion[][];
}

function palmFrame(wrist: Vector3, index: Vector3, middle: Vector3, pinky: Vector3): Quaternion {
  const up = middle.clone().sub(wrist).normalize();
  const out = index.clone().sub(pinky).cross(up).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(out.clone().cross(up).negate(), up, out));
}

const RAD = Math.PI / 180;
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));
const turnBy = (axis: Vector3, angle: number) => new Quaternion().setFromAxisAngle(axis, angle);

/** In a fist the fingers lean together: how far each one goes sideways, in degrees, from the index to the little finger. */
const FIST = [-4, -1, 3, 7];

/** From the middle of a finger to the middle of a thumb lying on it, in metres. */
const THICK = 0.017;

/** How far real finger joints go, in degrees. */
export const LIMITS = { knuckle: [-20, 92], middle: [0, 112], last: [0, 72], thumbKnuckle: [-8, 55], thumbLast: [-18, 75] } as const;

/** In the palm's own frame (x to the side, y up the hand, z out of the palm): how far a bone leans forward and sideways. */
const lean = (d: Vector3) => ({ bend: Math.atan2(d.z, d.y), side: Math.asin(clamp(d.x, -1, 1)) });
const leaning = (bend: number, side: number) => turnBy(X, bend).multiply(turnBy(Z, -side));

/** The bend of a hinge whose bone lies along y when straight. Backwards is negative. */
const hinge = (d: Vector3) => Math.acos(clamp(d.y, -1, 1)) * (d.z < 0 && d.y > 0 ? -1 : 1);

/**
 * The hand finder only guesses how far away a hidden joint is, so in a fist its points ask for bends no hand can make.
 * Here a knuckle leans forward and a little sideways, the two joints after it only fold, and each stays in its range.
 */
function finger(points: Vector3[], lies: Vector3[], palm: Quaternion, frame: Quaternion, axis: Vector3, closed: number, nudge: number): Quaternion[] {
  const flat = palm.clone().multiply(frame).invert();
  const way = [0, 1, 2].map((k) => points[k + 1]!.clone().sub(points[k]!).normalize().applyQuaternion(flat));
  let { bend, side } = lean(way[0]!);
  if (bend < -Math.PI / 2) bend = LIMITS.knuckle[1] * RAD;
  const next = way[1]!.clone().applyQuaternion(leaning(bend, side).invert());
  // This joint cannot bend backwards. When it seems to, by a lot, the finder has mistaken near for far.
  let middle = hinge(next) / RAD;
  if (middle < -25) middle = -middle;
  let last = Math.acos(clamp(way[1]!.dot(way[2]!), -1, 1)) / RAD;
  let first = bend / RAD;
  // What the middle joint cannot fold, the knuckle does.
  first = clamp(first + Math.max(0, middle - LIMITS.middle[1]) * 0.8, ...LIMITS.knuckle);
  middle = clamp(middle, ...LIMITS.middle);
  // One tendon folds the last two joints, so they fold together.
  last = clamp(last, middle * 0.25, middle * 0.65 + 8);
  // 0 for an open finger, 1 for one folded into the palm, where the fingertip rests on the skin.
  const fold = clamp((first + middle - 130) / 30, 0, 1) * clamp((middle - 60) / 20, 0, 1);
  first += Math.max(0, 76 - first) * fold;
  middle += (LIMITS.middle[1] - middle) * fold;
  last = clamp(last + (LIMITS.last[1] - last) * fold, ...LIMITS.last);
  // A bent finger can hardly move sideways.
  const reach = 32 - 24 * clamp(first / 80, 0, 1);
  side = clamp(side / RAD + nudge, -reach, reach);
  side += (closed - side) * fold;

  const own = lies.map((d) => d.clone().normalize().applyQuaternion(frame.clone().invert()));
  const start = lean(own[0]!);
  const straight = leaning(start.bend, start.side);
  const base = own.slice(1).map((d, i) => hinge(d.clone().applyQuaternion(straight.clone().invert())) - (i ? hinge(own[1]!.clone().applyQuaternion(straight.clone().invert())) : 0));
  const knuckle = frame.clone().multiply(leaning(first * RAD, side * RAD)).multiply(straight.invert()).multiply(frame.clone().invert());
  return [knuckle, turnBy(axis, middle * RAD - base[0]!), turnBy(axis, last * RAD - base[1]!)];
}

/** The thumb's base turns freely and rolls a little. Its other two joints only fold. */
function thumb(points: Vector3[], lies: Vector3[], palm: Quaternion, axis: Vector3): Quaternion[] {
  const flat = palm.clone().invert();
  const way = [0, 1, 2].map((k) => points[k + 1]!.clone().sub(points[k]!).normalize().applyQuaternion(flat));
  const own = lies.map((d) => d.clone().normalize());
  const swing = new Quaternion().setFromUnitVectors(own[0]!, way[0]!);
  const angle = (from: Vector3, to: Vector3) => {
    const [a, b] = [from, to].map((v) => v.clone().addScaledVector(axis, -v.dot(axis)).normalize());
    return Math.atan2(a!.clone().cross(b!).dot(axis), a!.dot(b!)) / RAD;
  };
  const rest = [angle(own[0]!, own[1]!), angle(own[1]!, own[2]!)];
  let best: { off: number; bends: Quaternion[] } | null = null;
  for (let roll = -40; roll <= 40; roll += 4) {
    const base = swing.clone().multiply(turnBy(own[0]!, roll * RAD));
    const back = base.clone().invert();
    const [b, c] = [way[1]!, way[2]!].map((d) => d.clone().applyQuaternion(back));
    const one = clamp(angle(own[1]!, b!) + rest[0]!, ...LIMITS.thumbKnuckle) - rest[0]!;
    const first = turnBy(axis, one * RAD);
    const two = clamp(angle(own[2]!, c!.applyQuaternion(first.clone().invert())) + rest[1]!, ...LIMITS.thumbLast) - rest[1]!;
    const second = turnBy(axis, two * RAD);
    const off = own[1]!.clone().applyQuaternion(first).angleTo(b!) + own[2]!.clone().applyQuaternion(second).angleTo(c!) + (roll / 120) ** 2;
    if (!best || off < best.off) best = { off, bends: [base, first, second] };
  }
  return best!.bends;
}

/**
 * In a hand seen from the side, the knuckles hide behind each other and their depth is a guess. Folded fingers show better
 * which way the palm faces, because they all point straight out of it.
 */
function sideways(at: (j: number) => Vector3, palm: Quaternion): number {
  const flat = palm.clone().invert();
  const [out, sum] = [new Vector3(), { weight: 0 }];
  for (const j of [5, 9, 13, 17]) {
    const d = at(j + 1).sub(at(j)).normalize().applyQuaternion(flat);
    const folded = d.z > 0 ? clamp((Math.hypot(d.x, d.z) - 0.6) / 0.25, 0, 1) : 0;
    out.addScaledVector(d, folded);
    sum.weight += folded;
  }
  return sum.weight < 2 ? 0 : clamp(Math.atan2(out.x, out.z), -35 * RAD, 35 * RAD);
}

/** Open fingers held side by side touch each other. How far each has to lean for that, in degrees. */
function together(at: (j: number) => Vector3, palm: Quaternion): number[] {
  const flat = palm.clone().invert();
  const way = [5, 9, 13, 17].map((j) => lean(at(j + 3).sub(at(j)).normalize().applyQuaternion(flat)));
  const out = [0, 0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const [a, b] = [way[i]!, way[i + 1]!];
    if (Math.max(Math.abs(a.bend), Math.abs(b.bend)) > 0.8 || Math.abs(a.bend - b.bend) > 0.35) continue;
    const apart = (a.side - b.side) / RAD;
    // Crossed fingers stay crossed, and spread ones stay spread.
    if (apart < -5) continue;
    const shut = (apart + 5) * (1 - clamp((apart - 6) / 5, 0, 1));
    // The fingers on both sides of the gap move, each with those beyond it.
    for (let k = 0; k < 4; k++) out[k]! += k <= i ? -shut / 2 : shut / 2;
  }
  return out;
}

/** Where the thumb meets an open fingertip in the points, it meets it on the model too, whose fingers have other lengths. */
function touch(pose: Pose, at: (j: number) => Vector3, rest: Rest, frame: Quaternion): void {
  const size = rest.get("middle-finger-phalanx-proximal")!.length();
  const palm = at(9).distanceTo(at(0));
  const inPalm = pose.palm.clone().multiply(frame).invert();
  const joint = (finger: number, k: number) => place(pose, rest).get(FINGERS[finger]!.bones[k]!)!.at;
  const swing = (finger: number, from: Vector3, to: Vector3, share: number) => {
    const root = joint(finger, 0);
    const turn = new Quaternion().slerp(new Quaternion().setFromUnitVectors(from.clone().sub(root).normalize(), to.clone().sub(root).normalize()), share);
    // The turn is worked out in the room; the bend is kept in the palm's own frame.
    pose.bends[finger]![0]!.premultiply(pose.palm.clone().invert().multiply(turn).multiply(pose.palm));
  };
  const folded = (f: number) => joint(f, 3).distanceTo(joint(f, 0)) < size * 0.5;
  const [close] = [1, 2, 3, 4].map((f) => ({ f, gap: at(4).distanceTo(at(4 + f * 4)) / palm })).sort((a, b) => a.gap - b.gap);
  if (close && close.gap < 0.42 && !folded(close.f)) {
    const reach = Math.max(0.006, close.gap * size * 0.6);
    for (let i = 0; i < 6; i++) {
      for (const f of [0, close.f]) {
        const [mine, other] = [joint(f, 3), joint(f ? 0 : close.f, 3)];
        swing(f, mine, other.clone().add(mine.clone().sub(other).setLength(reach)), f ? 0.25 : 0.6);
      }
    }
  }
  // Skin cannot pass through skin: a thumb that ends up inside a folded finger goes over or under it, as in the points.
  for (let i = 0; i < 3; i++) {
    for (const f of [1, 2, 3, 4]) {
      if (!folded(f)) continue;
      const tip = joint(0, 3);
      const off = tip.clone().sub(joint(f, 1).add(joint(f, 2)).multiplyScalar(0.5)).applyQuaternion(inPalm);
      if (Math.abs(off.x) > 0.013 || Math.abs(off.y) > 0.02 || Math.abs(off.z) > THICK) continue;
      const over = at(4).sub(at(2 + f * 4).add(at(3 + f * 4)).multiplyScalar(0.5)).applyQuaternion(inPalm).z > 0;
      const push = new Vector3(0, 0, (over ? THICK : -THICK) - off.z).applyQuaternion(inPalm.clone().invert());
      swing(0, tip, tip.clone().add(push), 1);
    }
  }
}

/** `p` holds x, y, z of each point with y down and z away from the viewer, as the hand finder gives them. `hinges`: the axis each finger of the model folds around. */
export function solve(p: ArrayLike<number>, rest: Rest, hinges: Vector3[]): Pose {
  const at = (j: number) => new Vector3(p[j * 3]!, -p[j * 3 + 1]!, -p[j * 3 + 2]!);
  const r = (name: string) => rest.get(name)!;
  const knuckle = (f: string) => r(`${f}-finger-phalanx-proximal`);
  const frame = palmFrame(r("wrist"), knuckle("index"), knuckle("middle"), knuckle("pinky"));
  const seenPalm = palmFrame(at(0), at(5), at(9), at(17));
  const palm = seenPalm.multiply(turnBy(Y, sideways(at, seenPalm))).multiply(frame.clone().invert());
  const nudges = together(at, palm.clone().multiply(frame));
  const bends = FINGERS.map(({ points, bones }, f) => {
    const lies = [0, 1, 2].map((k) => r(bones[k + 1]!).clone().sub(r(bones[k]!)));
    const seen = points.map(at);
    return f === 0 ? thumb(seen, lies, palm, hinges[0]!) : finger(seen, lies, palm, frame, hinges[f]!, FIST[f - 1]!, nudges[f - 1]!);
  });
  const pose = { palm, bends };
  touch(pose, at, rest, frame);
  return pose;
}

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** Part of the way from one sign to another. Fingers start one after the other, as real ones do. */
export function mix(a: Pose, b: Pose, t: number): Pose {
  const late = (i: number) => ease(Math.min(1, Math.max(0, (t - i * 0.05) / 0.8)));
  return {
    palm: a.palm.clone().slerp(b.palm, ease(Math.min(1, t / 0.9))),
    bends: a.bends.map((f, i) => f.map((q, k) => q.clone().slerp(b.bends[i]![k]!, late(i)))),
  };
}

/** Where every joint of the model ends up, and how far it has turned. */
export function place(pose: Pose, rest: Rest): Map<string, { at: Vector3; turn: Quaternion }> {
  const out = new Map([["wrist", { at: new Vector3(), turn: pose.palm }]]);
  FINGERS.forEach(({ bones }, f) => {
    let at = rest.get(bones[0]!)!.clone().applyQuaternion(pose.palm);
    let turn = pose.palm;
    bones.forEach((name, k) => {
      if (k < 3) turn = turn.clone().multiply(pose.bends[f]![k]!);
      out.set(name, { at, turn });
      if (k < 3) at = at.clone().add(rest.get(bones[k + 1]!)!.clone().sub(rest.get(name)!).applyQuaternion(turn));
    });
  });
  return out;
}
