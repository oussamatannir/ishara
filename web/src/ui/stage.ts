/** The camera panel. The same one is used on every screen that reads signs. */
import { alphabet } from "../core/alphabet";
import { best, CameraError, Engine, loaded, loadNetwork, type CameraProblem, type Frame } from "../core/engine";
import { settings } from "../core/settings";
import { Swipe } from "../core/swipe";
import { button, h, icon } from "./dom";

export const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
] as const;

const PROBLEM: Record<CameraProblem, [string, string]> = {
  refused: ["The camera is blocked", "Allow it from the camera icon in your browser's address bar, then try again. You can also watch the example."],
  missing: ["No camera found", "Connect one and try again, or watch the example."],
  busy: ["Another app is using the camera", "Close it there, then try again."],
  unsupported: ["This browser can't share a camera here", "Open Ishara in a current Chrome, Edge, Firefox or Safari, or watch the example."],
  failed: ["The hand reader didn't load", "Check your connection and try again."],
};

/** "warming": the camera picture is there, the hand reader is still loading. */
type State = "off" | "loading" | "warming" | "live" | "example" | CameraProblem;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const colour = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export class Stage {
  readonly el: HTMLElement;
  state: State = "off";
  onFrame: (f: Frame) => void = () => {};
  /** Draw each joint as big as the network's last layer looked at it. */
  looks = false;
  /** Which sign the example hand should make next. */
  wanted: () => number = () => 0;
  onState: () => void = () => {};
  /** The hand was swiped sideways. */
  onSwipe: (() => void) | null = null;

  private readonly video = h("video", { playsinline: true, muted: true, "aria-label": "Your camera, mirrored" });
  private readonly canvas = h("canvas", { "aria-hidden": "true" });
  private readonly cover = h("div", { class: "cover" });
  private readonly letter = h("b", {});
  private readonly said = h("span", {});
  private readonly pill = h("div", { class: "pill" }, this.letter, this.said);
  private readonly off = button("Stop", () => this.stop(), { cls: "off", icon: "stop", key: "Esc" });
  private readonly engine: Engine;
  private readonly swipe = new Swipe();
  private example = 0;
  private closing = 0;
  private burst = -Infinity;
  private paint = { line: "", dot: "", ring: "", right: "" };

  constructor() {
    this.video.muted = true;
    this.el = h("section", { class: "stage", "aria-label": "Camera" }, this.video, this.canvas, this.pill, this.off, this.cover);
    this.engine = new Engine(this.video, (f) => this.take(f), () => this.set("failed"));
    this.set("off");
  }

  get running(): boolean {
    return this.filming || this.state === "example";
  }

  /** The camera is on. */
  get filming(): boolean {
    return this.state === "live" || this.state === "warming";
  }

  /** Give a new screen a clean panel. */
  lend(): void {
    this.stop();
    this.onFrame = () => {};
    this.onState = () => {};
    this.onSwipe = null;
    this.wanted = () => 0;
    this.engine.watch = false;
    this.looks = false;
    this.el.classList.remove("mini");
  }

  /** Keep what happens inside the network, for the screen that draws it. */
  set watch(on: boolean) {
    this.engine.watch = on;
  }

  async start(): Promise<void> {
    const run = ++this.example;
    this.set("loading");
    try {
      await this.engine.startCamera(() => {
        if (run === this.example) this.warm(run);
      });
      if (run === this.example && this.engine.live) this.set("live");
    } catch (e) {
      if (run === this.example) this.set(e instanceof CameraError ? e.problem : "failed");
    }
  }

  /** Shows the camera at once, with how far the hand reader is. */
  private warm(run: number): void {
    this.set("warming");
    const step = () => {
      if (run !== this.example || this.state !== "warming") return;
      const p = Math.round(loaded() * 100);
      this.said.textContent = p < 100 ? `Loading the hand reader, ${p}%` : "Almost ready";
      setTimeout(step, 150);
    };
    step();
  }

  stop(): void {
    this.example++;
    this.engine.stop();
    if (this.state !== "off") this.set("off");
  }

  /** Real hand points from photos the network never trained on, read by the same network. */
  async startExample(): Promise<void> {
    this.engine.stop();
    const run = ++this.example;
    this.set("loading");
    let [turn, sign, until] = [0, -1, 0];
    let before: Float32Array | null = null;
    try {
      const [net, hands] = await Promise.all([loadNetwork(), alphabet().examples()]);
      if (run !== this.example) return;
      this.set("example");
      while (run === this.example) {
        const at = performance.now();
        if (sign !== this.wanted() || at > until) {
          turn = sign === this.wanted() ? turn + 1 : 0;
          sign = this.wanted();
          const set = hands[alphabet().signs[sign]!.id]!;
          // A real hand first. If the network misreads it, the example corrects itself with the hand the site teaches.
          const next = Float32Array.from(turn % 2 ? alphabet().guide(sign) : set[(turn / 2) % set.length]!);
          // The hand rests a moment, then glides into the next sign instead of jumping.
          for (let t = -0.8; before && t < 1 && run === this.example; t = (performance.now() - at) / 420 - 0.8) {
            const from: Float32Array = before;
            this.showPoints(net, next.map((v, i) => from[i]! + (v - from[i]!) * Math.max(0, t)), true);
            await wait(38);
          }
          before = next;
          if (run !== this.example) return;
          // Counted from here, so a slow computer that draws few pictures still holds each sign long enough.
          until = performance.now() + 2600 + settings.hold;
        }
        this.showPoints(net, before!.map((v) => v + (Math.random() - 0.5) * 0.012));
        await wait(55);
      }
    } catch {
      if (run === this.example) this.set("failed");
    }
  }

  private showPoints(net: Awaited<ReturnType<typeof loadNetwork>>, points: Float32Array, between = false): void {
    const onPicture = Array.from({ length: 21 }, (_, j) => ({ x: 0.5 + points[j * 3]! * 0.2, y: 0.78 + points[j * 3 + 1]! * 0.267 }));
    const answer = net.run(points, this.engine.watch);
    if (between) answer.odds = answer.odds.map((v) => v * 0.4);
    this.take({ at: performance.now(), hand: { points, onPicture, left: false, ...answer } });
  }

  /** How long the sign has been held, from 0 to 1. The ring around the hand closes with it. */
  hold(p: number): void {
    this.closing = p;
  }

  /** A sign was accepted. */
  celebrate(): void {
    this.closing = 0;
    this.burst = performance.now();
    this.pill.classList.remove("hit");
    void this.pill.offsetWidth;
    this.pill.classList.add("hit");
  }

  private take(f: Frame): void {
    const { signs, id } = alphabet();
    this.letter.lang = id;
    if (performance.now() - this.burst < 620) {
      // The accepted letter stays readable for a moment.
    } else if (!f.hand) {
      this.letter.textContent = "";
      this.said.textContent = this.state === "example" ? "Example hand" : "Show one hand";
    } else {
      const top = best(f.hand.odds, 1)[0]!;
      const sure = top.odds >= 0.5;
      this.letter.textContent = sure ? signs[top.sign]!.letter : "";
      this.said.textContent = sure ? `${Math.round(top.odds * 100)}%` : "Looking…";
    }
    let swiped = false;
    if (this.onSwipe && settings.swipe && this.state === "live") {
      // Measured in picture heights, so it means the same on every camera.
      const wide = this.video.videoWidth / this.video.videoHeight;
      const [w, m] = f.hand ? [f.hand.onPicture[0]!, f.hand.onPicture[9]!] : [];
      swiped = this.swipe.push(w && m ? { x: w.x * wide, y: w.y, palm: Math.hypot((w.x - m.x) * wide, w.y - m.y) } : null, f.at);
      if (swiped) this.onSwipe();
      // A hand that rushes past is not holding a sign.
      if (f.hand && (swiped || this.swipe.moving)) f = { ...f, hand: { ...f.hand, odds: f.hand.odds.map((v) => v * 0.4) } };
    }
    this.onFrame(f);
    this.draw(f);
  }

  private draw(f: Frame): void {
    const c = this.canvas;
    const [w, tall] = [c.clientWidth, c.clientHeight];
    const ratio = Math.min(devicePixelRatio, 2);
    if (c.width !== Math.round(w * ratio) || c.height !== Math.round(tall * ratio)) {
      c.width = Math.round(w * ratio);
      c.height = Math.round(tall * ratio);
    }
    const g = c.getContext("2d")!;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, tall);
    if (!f.hand) return;
    // The video fills the panel and is cut at the edges, so the points are scaled the same way. An example hand has empty
    // sides, which a narrow panel can lose.
    const [vw, vh] = this.state === "live" ? [this.video.videoWidth, this.video.videoHeight] : [4, 3];
    const s = this.state === "live" ? Math.max(w / vw, tall / vh) : Math.min(w / (vw * 0.65), tall / vh);
    const at = (j: number) => {
      const p = f.hand!.onPicture[j]!;
      return [w - ((p.x - 0.5) * vw * s + w / 2), (p.y - 0.5) * vh * s + tall / 2] as const;
    };
    const size = Math.min(1, w / 420);
    g.lineCap = "round";
    g.lineJoin = "round";

    // The ring that closes while a sign is held, and opens outwards when it counts.
    const spots = Array.from({ length: 21 }, (_, j) => at(j));
    const mid = [0, 1].map((k) => (Math.min(...spots.map((q) => q[k]!)) + Math.max(...spots.map((q) => q[k]!))) / 2) as [number, number];
    const far = Math.max(...spots.map((q) => Math.hypot(q[0] - mid[0], q[1] - mid[1]))) + 26 * size;
    const since = (performance.now() - this.burst) / 620;
    if (since < 1) {
      g.beginPath();
      g.arc(...mid, far * (1 + since * 0.35), 0, 7);
      g.globalAlpha = (1 - since) ** 2;
      g.lineWidth = 12 * size * (1 - since) + 1;
      g.strokeStyle = this.paint.right;
      g.stroke();
    } else if (this.closing > 0) {
      g.lineWidth = 8 * size;
      g.globalAlpha = 0.28;
      g.strokeStyle = "#fff";
      g.beginPath();
      g.arc(...mid, far, 0, 7);
      g.stroke();
      g.globalAlpha = 1;
      g.strokeStyle = this.closing >= 1 ? this.paint.right : this.paint.ring;
      g.beginPath();
      g.arc(...mid, far, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * this.closing);
      g.stroke();
    }
    g.globalAlpha = 1;
    for (const [width, line] of [[8, "#00000059"], [3.5, this.paint.line]] as const) {
      g.lineWidth = width * size;
      g.strokeStyle = line;
      g.beginPath();
      for (const [a, b] of BONES) {
        g.moveTo(...spots[a]!);
        g.lineTo(...spots[b]!);
      }
      g.stroke();
    }
    const lit = since < 1 ? this.paint.right : this.paint.dot;
    for (let j = 0; j < 21; j++) {
      g.beginPath();
      // Area, not radius, follows the share, so twice the attention looks twice as big.
      g.arc(...spots[j]!, (this.looks ? 2.5 + 7 * Math.sqrt(f.hand.looked[j]! * 5) : since < 1 ? 7 : 5) * size, 0, 7);
      g.fillStyle = lit;
      g.fill();
    }
  }

  private set(state: State): void {
    this.state = state;
    const on = this.running;
    this.paint = { line: "#ffffff", dot: colour("--press"), ring: colour("--press"), right: colour("--right-fill") };
    this.el.dataset.state = state;
    this.video.hidden = !this.filming;
    this.canvas.hidden = this.pill.hidden = this.off.hidden = !on;
    this.cover.hidden = on;
    this.hold(0);
    this.swipe.reset();
    if (on) {
      this.letter.textContent = "";
      this.said.textContent = "Show one hand";
    } else this.cover.replaceChildren(...this.coverFor(state));
    this.onState();
  }

  private coverFor(state: State): Node[] {
    const go = button("Turn on camera", () => void this.start(), { go: true, icon: "camera" });
    const example = button("Watch an example", () => void this.startExample(), { icon: "play" });
    const acts = h("div", { class: "acts" }, go, example);
    if (state === "loading")
      return [h("div", { class: "wait" }), h("p", { role: "status" }, "Opening. If your browser asks, allow the camera.")];
    if (state === "off")
      return [h("div", { class: "lens" }, icon("camera")), h("h2", {}, "Your camera checks the sign"), h("p", {}, "The picture is read on this device and never sent anywhere."), acts];
    const [title, text] = PROBLEM[state as CameraProblem];
    go.lastChild!.textContent = "Try again";
    return [h("h2", { role: "alert" }, title), h("p", {}, text), acts];
  }
}
