/**
 * Looks inside the network while it answers. Everything drawn is the real calculation: lines are the shares with which
 * each point reads the others, a dot is as bright as the layer changed it, and the letters show the final odds.
 */
import { alphabet } from "../core/alphabet";
import { HEADS, TOKENS } from "../core/network";
import type { Frame } from "../core/engine";
import { button, choice, h, toast } from "./dom";
import { parade } from "./inside";
import type { Screen } from "./route";
import { BONES, type Stage } from "./stage";

const LAYERS = 4;
const FINGERS = ["Thumb", "Index", "Middle", "Ring", "Little"];
const PARTS = ["base", "lower joint", "upper joint", "tip"];
const nameOf = (t: number) => (t === 0 ? "Summary" : t === 1 ? "Wrist" : `${FINGERS[Math.floor((t - 2) / 4)]} ${PARTS[(t - 2) % 4]}`);

/** Row of each token in a column: the summary on top, then the wrist, then finger by finger, with small gaps. */
const ROW = Array.from({ length: TOKENS }, (_, t) => (t === 0 ? 0 : t === 1 ? 1.7 : 2.4 + (t - 2) + Math.floor((t - 2) / 4) * 0.7));
const LAST = ROW[TOKENS - 1]!;

const STEPS = (letters: number) => [
  "The camera picture is reduced to 21 points. Each point becomes a row of 96 numbers.",
  "Layer 1. Every point reads the others. The strong lines are the ones it reads most.",
  "Layer 2. The points read each other again, using what layer 1 worked out.",
  "Layer 3. And again. A brighter dot is a point this layer changed more.",
  "Layer 4. The summary on top collects what it needs for the answer.",
  `The summary becomes ${letters} odds that add up to 100%. The highest one is the answer.`,
];

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
type Seen = NonNullable<Frame["hand"]>;

export function deep(stage: Stage): Screen {
  const { signs, id } = alphabet();
  const canvas = h("canvas", { "aria-hidden": "true" });
  const steps = STEPS(signs.length);
  const caption = h("p", { class: "caption" });
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let slow = false;
  let head = -1;
  let focus = -1;
  let next: Seen | null = null;
  let raf = 0;
  let wave = 0;
  let before = performance.now();
  const now = {
    points: null as Float32Array | null,
    odds: new Float32Array(signs.length),
    lit: Array.from({ length: LAYERS + 1 }, () => new Float32Array(TOKENS)),
    share: Array.from({ length: LAYERS }, () => new Float32Array(TOKENS * TOKENS)),
  };
  let aim: Seen | null = null;

  const speed = button("Slow motion", () => {
    slow = !slow;
    wave = 0;
    speed.setAttribute("aria-pressed", String(slow));
  }, { icon: "pause" });
  speed.setAttribute("aria-pressed", "false");
  const camera = button("Use my camera", () => {
    if (stage.state === "live") parade(stage, () => (slow ? 9000 : 3600));
    else void stage.start();
  }, { go: true, icon: "camera" });

  stage.el.classList.add("mini");
  stage.watch = true;
  stage.onFrame = ({ hand }) => {
    if (hand?.trace) next = hand;
  };
  stage.onState = () => {
    const s = stage.state;
    camera.lastChild!.textContent = s === "live" ? "Back to the example" : "Use my camera";
    if (["refused", "missing", "busy", "unsupported", "failed"].includes(s)) {
      toast(stage.el.querySelector("h2")?.textContent ?? "The camera did not start.");
      // Later, so the panel has finished changing its state.
      if (s !== "failed") setTimeout(() => stage.state === s && parade(stage, () => (slow ? 9000 : 3600)));
    }
  };

  /** Slide the drawn numbers towards the newest calculation. */
  const follow = (k: number) => {
    if (!aim) return;
    const to = (from: Float32Array, goal: ArrayLike<number>) => {
      for (let i = 0; i < from.length; i++) from[i]! += (goal[i]! - from[i]!) * k;
    };
    now.points ??= Float32Array.from(aim.points);
    to(now.points, aim.points);
    to(now.odds, aim.odds);
    aim.trace!.lit.forEach((v, l) => to(now.lit[l]!, v));
    aim.trace!.shares.forEach((all, l) => {
      const mine = now.share[l]!;
      const size = TOKENS * TOKENS;
      for (let i = 0; i < size; i++) {
        let v = 0;
        if (head >= 0) v = all[head * size + i]!;
        else for (let q = 0; q < HEADS; q++) v += all[q * size + i]! / HEADS;
        mine[i]! += (v - mine[i]!) * k;
      }
    });
  };

  const place = (w: number, tall: number) => {
    const small = w < 620;
    const top = 40;
    const step = (tall - top - 18) / LAST;
    const from = small ? 0.33 : 0.31;
    const col = (c: number) => w * (from + (c * (small ? 0.46 : 0.5)) / LAYERS);
    const node = (c: number, t: number) => [col(c), top + ROW[t]! * step] as const;
    const wide = small ? 2 : 3;
    const rows = Math.ceil(signs.length / wide);
    const room = (tall - top - 10) / rows;
    const letter = (k: number) => [w * ((small ? 0.89 : 0.882) + Math.floor(k / rows) * (small ? 0.07 : 0.045)), top + ((k % rows) + 0.5) * room] as const;
    const size = Math.min(w * (small ? 0.25 : 0.19), tall * 0.56) / 2.2;
    const joint = (j: number) => [w * 0.115 - now.points![j * 3]! * size, tall * 0.74 + now.points![j * 3 + 1]! * size] as const;
    return { small, col, node, letter, joint, room };
  };

  const draw = (at: number) => {
    raf = requestAnimationFrame(draw);
    const gone = Math.min(100, at - before);
    before = at;
    const [w, tall] = [canvas.clientWidth, canvas.clientHeight];
    if (!w || (!next && !aim)) return;
    // In slow motion one hand is followed from start to end. Otherwise the newest one always counts.
    wave += gone / (slow ? 1900 : 420);
    if (wave > 6.6) wave = 0;
    if (!slow || wave < 0.1 || !aim) aim = next ?? aim;
    follow(still ? 1 : 0.16);
    const ratio = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(tall * ratio)) [canvas.width, canvas.height] = [Math.round(w * ratio), Math.round(tall * ratio)];
    const g = canvas.getContext("2d")!;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, tall);
    const { small, col, node, letter, joint, room } = place(w, tall);
    const [bright, dim, accent] = [css("--on-field"), css("--on-field-soft"), css("--press")];
    /** How close the wave is to a place, from 0 to 1. */
    const near = (spot: number) => (still ? 0 : Math.exp(-((wave - spot) ** 2) * 5));
    const curve = (a: readonly [number, number], b: readonly [number, number]) => {
      const mx = (a[0] + b[0]) / 2;
      g.beginPath();
      g.moveTo(...a);
      g.bezierCurveTo(mx, a[1], mx, b[1], ...b);
    };
    const along = (a: readonly [number, number], b: readonly [number, number], t: number) => {
      const s = t * t * (3 - 2 * t);
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * s] as const;
    };
    const pulse = (a: readonly [number, number], b: readonly [number, number], gap: number, r: number) => {
      const t = wave - gap;
      if (still || t < 0 || t > 1) return;
      g.globalAlpha = Math.min(1, Math.sin(t * Math.PI) * 1.6);
      g.fillStyle = accent;
      g.beginPath();
      g.arc(...along(a, b, t), r, 0, 7);
      g.fill();
    };

    // Each joint of the hand feeds one dot of the first column.
    g.lineWidth = 1;
    for (let j = 0; j < 21; j++) {
      const mine = focus < 0 || focus === j + 1;
      g.strokeStyle = dim;
      g.globalAlpha = mine ? (focus < 0 ? 0.16 : 0.9) : 0.04;
      curve(joint(j), node(0, j + 1));
      g.stroke();
      if (mine) pulse(joint(j), node(0, j + 1), 0, 2);
    }
    // Who reads from whom, layer by layer.
    for (let l = 0; l < LAYERS; l++) {
      const glow = near(l + 1.5);
      for (let a = 0; a < TOKENS; a++)
        for (let c = 0; c < TOKENS; c++) {
          const v = now.share[l]![a * TOKENS + c]!;
          if (v < 0.075) continue;
          const mine = focus < 0 || focus === a || focus === c;
          g.globalAlpha = mine ? Math.min(0.95, v * (focus < 0 ? 0.9 : 2.4) * (1 + glow)) : 0.03;
          g.strokeStyle = a === 0 ? accent : dim;
          g.lineWidth = 0.5 + v * 5;
          const [from, to] = [node(l, c), node(l + 1, a)];
          curve(from, to);
          g.stroke();
          if (mine && v > 0.13) pulse(from, to, l + 1, 1.2 + v * 4);
        }
    }
    // The summary turns into the odds.
    let first = 0;
    now.odds.forEach((v, k) => (first = v > now.odds[first]! ? k : first));
    for (let k = 0; k < signs.length; k++) {
      const v = now.odds[k]!;
      const to = letter(k);
      const end = [to[0] - (small ? 8 : 14), to[1]] as const;
      g.globalAlpha = 0.1 + v * 0.9;
      g.strokeStyle = k === first ? accent : dim;
      g.lineWidth = 0.6 + v * 5;
      curve(node(LAYERS, 0), end);
      g.stroke();
      if (v > 0.03) pulse(node(LAYERS, 0), end, LAYERS + 1, 1.5 + v * 4);
    }
    // The hand itself.
    g.globalAlpha = 0.9;
    g.strokeStyle = dim;
    g.lineWidth = 2.5;
    g.lineCap = "round";
    g.beginPath();
    for (const [a, b] of BONES) {
      g.moveTo(...joint(a));
      g.lineTo(...joint(b));
    }
    g.stroke();
    for (let j = 0; j < 21; j++) {
      g.globalAlpha = 1;
      g.fillStyle = focus === j + 1 || near(0) > 0.5 ? accent : bright;
      g.beginPath();
      g.arc(...joint(j), focus === j + 1 ? 7 : 3.6, 0, 7);
      g.fill();
    }
    // The dots of every column.
    for (let c = 0; c <= LAYERS; c++)
      for (let t = 0; t < TOKENS; t++) {
        const v = now.lit[c]![t]!;
        const flash = near(c + 1);
        const p = node(c, t);
        const mine = focus < 0 || focus === t;
        g.globalAlpha = mine ? Math.min(1, 0.25 + v * 0.75 + flash * 0.4) : 0.2;
        g.fillStyle = t === 0 ? accent : bright;
        g.beginPath();
        g.arc(...p, (small ? 1.8 : 2.4) + v * (small ? 2.4 : 3.6) + flash * 1.4, 0, 7);
        g.fill();
      }
    // Letters, larger the likelier.
    g.textAlign = "center";
    g.textBaseline = "middle";
    const face = css(id === "ar" ? "--letters" : "--display");
    for (let k = 0; k < signs.length; k++) {
      const v = now.odds[k]!;
      g.globalAlpha = 0.55 + Math.min(0.45, v);
      g.fillStyle = k === first && v > 0.3 ? accent : bright;
      g.font = `600 ${Math.min(room * 0.72, 18) + v * (small ? 7 : 14)}px ${face}`;
      g.fillText(signs[k]!.letter, ...letter(k));
    }
    // Headings.
    g.globalAlpha = 0.85;
    g.fillStyle = dim;
    g.font = `500 ${small ? 10.5 : 13}px ${css("--body")}`;
    for (let c = 0; c <= LAYERS; c++) g.fillText(c ? (small ? `L${c}` : `Layer ${c}`) : small ? "Input" : "Points in", col(c), 18);
    g.fillText("Answer", w * 0.93, 18);
    g.textAlign = "right";
    if (!small) {
      FINGERS.forEach((f, i) => g.fillText(f, col(0) - 13, (node(0, 2 + i * 4)[1] + node(0, 5 + i * 4)[1]) / 2));
      g.fillText("Summary", col(0) - 13, node(0, 0)[1]);
    }
    if (focus >= 0) {
      g.textAlign = "left";
      g.globalAlpha = 1;
      g.fillStyle = bright;
      g.font = `600 15px ${css("--body")}`;
      g.fillText(nameOf(focus), 18, tall - 20);
    }
    const text = slow ? steps[Math.min(5, Math.floor(wave))]! : "One prediction from left to right, many times a second. Point at a joint to follow it, or slow it down.";
    if (caption.textContent !== text) caption.textContent = text;
  };

  const point = (e: PointerEvent) => {
    if (!now.points) return;
    const r = canvas.getBoundingClientRect();
    const [x, y] = [e.clientX - r.left, e.clientY - r.top];
    const { node, joint } = place(r.width, r.height);
    let [found, least] = [-1, 18];
    const check = (t: number, p: readonly [number, number]) => {
      const d = Math.hypot(p[0] - x, p[1] - y);
      if (d < least) [found, least] = [t, d];
    };
    for (let j = 0; j < 21; j++) check(j + 1, joint(j));
    for (let c = 0; c <= LAYERS; c++) for (let t = 0; t < TOKENS; t++) check(t, node(c, t));
    focus = found;
  };
  canvas.addEventListener("pointermove", point);
  canvas.addEventListener("pointerdown", point);
  canvas.addEventListener("pointerleave", () => (focus = -1));

  raf = requestAnimationFrame(draw);
  parade(stage, () => (slow ? 13000 : 3600));
  const el = h(
    "div",
    { class: "deep" },
    h("div", { class: "field net" }, canvas, stage.el),
    h(
      "div",
      { class: "between" },
      caption,
      h("div", { class: "acts" }, choice("Which attention head to show", [{ value: -1, text: "All heads" }, ...[1, 2, 3, 4].map((n) => ({ value: n - 1, text: String(n) }))], -1, (v) => (head = v)), speed, camera),
    ),
  );
  return { el, leave: () => cancelAnimationFrame(raf) };
}
