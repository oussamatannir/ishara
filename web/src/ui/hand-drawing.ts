/** Draws a hand from its 21 points as a flat illustration. Used where a browser cannot show the 3D hand. */

const NS = "http://www.w3.org/2000/svg";
const FINGERS = [
  [1, 2, 3, 4],
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
];
const PALM = [0, 1, 5, 9, 13, 17];
const WIDTH = [0.36, 0.31, 0.32, 0.3, 0.26];
const OUTLINE = 0.09;

function el<K extends keyof SVGElementTagNameMap>(tag: K, cls: string): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  e.setAttribute("class", cls);
  return e;
}

export class HandDrawing {
  readonly svg = el("svg", "drawn");
  private readonly layer = el("g", "");
  private readonly parts: { box: SVGGElement; back: SVGPathElement; front: SVGPathElement; joints: number[] }[] = [];
  private shown: Float32Array | null = null;
  private raf = 0;

  constructor(public mirror = true) {
    this.svg.setAttribute("viewBox", "-1.45 -2.25 2.9 2.9");
    this.svg.setAttribute("aria-hidden", "true");
    this.svg.append(this.layer);
    [PALM, ...FINGERS].forEach((joints, i) => {
      const box = el("g", i ? "finger" : "palm");
      const back = el("path", "hand-line");
      const front = el("path", "hand-fill");
      const w = i ? WIDTH[i - 1]! : 0.3;
      back.setAttribute("stroke-width", String(w + OUTLINE));
      front.setAttribute("stroke-width", String(w));
      box.append(back, front);
      this.parts.push({ box, back, front, joints });
      this.layer.append(box);
    });
  }

  show(points: ArrayLike<number>, ms = 420): void {
    const to = Float32Array.from(points);
    const from = this.shown;
    cancelAnimationFrame(this.raf);
    if (!from || ms === 0 || matchMedia("(prefers-reduced-motion: reduce)").matches) return this.draw(to);
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const e = 1 - (1 - t) ** 4;
      this.draw(to.map((v, i) => from[i]! + (v - from[i]!) * e));
      if (t < 1) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  private draw(p: Float32Array): void {
    this.shown = p;
    const side = this.mirror ? -1 : 1;
    const x = (j: number) => side * p[j * 3]!;
    const y = (j: number) => p[j * 3 + 1]!;
    const all = Array.from({ length: 21 }, (_, j) => j);
    const [x0, x1, y0, y1] = [Math.min(...all.map(x)), Math.max(...all.map(x)), Math.min(...all.map(y)), Math.max(...all.map(y))];
    const size = Math.max(x1 - x0, y1 - y0, 1.7) + 0.62;
    this.svg.setAttribute("viewBox", `${(x0 + x1 - size) / 2} ${(y0 + y1 - size) / 2} ${size} ${size}`);
    for (const { back, front, joints } of this.parts) {
      const d = `M${joints.map((j) => `${x(j).toFixed(3)} ${y(j).toFixed(3)}`).join("L")}${joints === PALM ? "Z" : ""}`;
      back.setAttribute("d", d);
      front.setAttribute("d", d);
    }
    const depth = (js: number[]) => js.reduce((s, j) => s + p[j * 3 + 2]!, 0) / js.length;
    [...this.parts]
      .map((part) => ({ part, z: depth(part.joints === PALM ? PALM : part.joints.slice(1)) }))
      .sort((a, b) => b.z - a.z)
      .forEach(({ part }) => this.layer.append(part.box));
  }
}
