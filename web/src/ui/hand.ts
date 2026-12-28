/** A hand on the page. It shows the 3D hand, or the drawn one where 3D is not available, and moves from sign to sign. */
import { mix, type Pose } from "../core/pose";
import { onChoice, settings, SKINS } from "../core/settings";
import { h } from "./dom";
import { HandDrawing } from "./hand-drawing";
import type { Studio } from "./studio";

let studio: Promise<Studio> | null = null;
const open = () => (studio ??= import("./studio").then((m) => m.Studio.open(import.meta.env.BASE_URL)));

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const cuff = () => getComputedStyle(document.documentElement).getPropertyValue("--press").trim() || "#ff8a1f";

interface Options {
  /** Let people turn the hand. */
  turn?: boolean;
  /** Breathe a little and follow the pointer. Only for a hand that is alone on its screen. */
  alive?: boolean;
  label?: string;
}

const LIMIT = 1.15;

export class Hand {
  readonly el: HTMLElement;
  private readonly canvas = h("canvas", { "aria-hidden": "true" });
  private drawing: HandDrawing | null = null;
  private room: Studio | null = null;
  private points: ArrayLike<number> | null = null;
  private pose: Pose | null = null;
  private move: { from: Pose; to: Pose; start: number; ms: number } | null = null;
  private spin = { x: 0, y: 0 };
  private lean = { x: 0, y: 0, toX: 0, toY: 0 };
  private held: { x: number; y: number; spin: { x: number; y: number } } | null = null;
  private raf = 0;
  private flipped = true;
  private readonly size: ResizeObserver;
  private readonly forget: () => void;

  constructor(private readonly options: Options = {}) {
    const { turn, alive, label } = options;
    this.el = h("div", { class: "hand", tabindex: turn ? 0 : undefined, role: turn ? "img" : undefined, "aria-label": turn ? label ?? "The sign as a 3D hand. Drag it or use the arrow keys to turn it." : undefined, "aria-hidden": turn ? undefined : "true" }, this.canvas);
    this.size = new ResizeObserver(() => this.fit());
    this.size.observe(this.canvas);
    this.forget = onChoice((k) => k === "skin" && this.redraw());
    if (turn) this.allowTurning();
    if (alive && !still()) addEventListener("pointermove", this.follow, { passive: true });
    open().then(
      (room) => {
        this.room = room;
        if (this.points) this.show(this.points, 0);
        this.el.classList.add("ready");
      },
      () => {
        this.drawing = new HandDrawing(this.flipped);
        this.canvas.replaceWith(this.drawing.svg);
        if (this.points) this.drawing.show(this.points, 0);
        this.el.classList.add("ready");
      },
    );
  }

  /** Shown as in a mirror, which is how people see themselves on camera. */
  get mirror(): boolean {
    return this.flipped;
  }
  set mirror(on: boolean) {
    this.flipped = on;
    if (this.drawing) this.drawing.mirror = on;
    this.redraw();
  }

  /** Move to a new sign. With reduced motion, or as the first sign, it changes at once. */
  show(points: ArrayLike<number>, ms = 640): void {
    this.points = points;
    this.drawing?.show(points, ms && 420);
    if (!this.room) return;
    const to = this.room.solve(points);
    if (!this.pose || !ms || still()) {
      this.move = null;
      this.pose = to;
    } else this.move = { from: this.pose, to, start: performance.now(), ms };
    this.redraw();
  }

  /** Back to the front view. */
  face(): void {
    this.spin = { x: 0, y: 0 };
    this.redraw();
  }

  /** Must be called when the hand leaves the page. */
  remove(): void {
    cancelAnimationFrame(this.raf);
    this.raf = -1;
    this.size.disconnect();
    this.forget();
    removeEventListener("pointermove", this.follow);
  }

  redraw(): void {
    if (this.raf === 0) this.raf = requestAnimationFrame(this.frame);
  }

  private readonly frame = (now: number) => {
    this.raf = 0;
    if (!this.room || !this.pose || !this.canvas.isConnected) return;
    if (this.move) {
      const t = Math.min(1, (now - this.move.start) / this.move.ms);
      this.pose = mix(this.move.from, this.move.to, t);
      if (t === 1) this.move = null;
    }
    const alive = !!this.options.alive && !still();
    this.lean.x += (this.lean.toX - this.lean.x) * 0.08;
    this.lean.y += (this.lean.toY - this.lean.y) * 0.08;
    const sway = alive ? { x: Math.sin(now / 1900) * 0.035, y: Math.sin(now / 2600) * 0.07 } : { x: 0, y: 0 };
    const g = this.canvas.getContext("2d")!;
    this.room.draw(g, this.pose, { skin: SKINS[settings.skin]!, cuff: cuff() }, this.flipped, {
      x: this.spin.x + this.lean.x + sway.x,
      y: this.spin.y + this.lean.y + sway.y,
    });
    if (this.move || (alive && !document.hidden)) this.redraw();
  };

  private fit(): void {
    const ratio = Math.min(devicePixelRatio, 2);
    const [w, tall] = [Math.round(this.canvas.clientWidth * ratio), Math.round(this.canvas.clientHeight * ratio)];
    if (!w || !tall || (this.canvas.width === w && this.canvas.height === tall)) return;
    this.canvas.width = w;
    this.canvas.height = tall;
    this.redraw();
  }

  private readonly follow = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || this.held) return;
    const r = this.el.getBoundingClientRect();
    this.lean.toY = Math.max(-0.35, Math.min(0.35, ((e.clientX - r.left - r.width / 2) / innerWidth) * 0.7));
    this.lean.toX = Math.max(-0.2, Math.min(0.2, ((e.clientY - r.top - r.height / 2) / innerHeight) * 0.4));
  };

  private allowTurning(): void {
    const set = (x: number, y: number) => {
      this.spin = { x: Math.max(-LIMIT, Math.min(LIMIT, x)), y };
      this.redraw();
    };
    this.el.addEventListener("pointerdown", (e) => {
      this.held = { x: e.clientX, y: e.clientY, spin: { ...this.spin } };
      this.el.setPointerCapture(e.pointerId);
    });
    this.el.addEventListener("pointermove", (e) => {
      if (this.held) set(this.held.spin.x + (e.clientY - this.held.y) / 130, this.held.spin.y + (e.clientX - this.held.x) / 110);
    });
    for (const end of ["pointerup", "pointercancel"]) this.el.addEventListener(end, () => (this.held = null));
    this.el.addEventListener("dblclick", () => this.face());
    this.el.addEventListener("keydown", (e) => {
      const step = { ArrowLeft: [0, -0.25], ArrowRight: [0, 0.25], ArrowUp: [-0.2, 0], ArrowDown: [0.2, 0] }[e.key];
      if (!step) return;
      e.preventDefault();
      e.stopPropagation();
      set(this.spin.x + step[0]!, this.spin.y + step[1]!);
    });
  }
}

/** A still picture of a sign, for lists. Many can be on the page at once. */
export async function picture(canvas: HTMLCanvasElement, points: ArrayLike<number>): Promise<void> {
  try {
    const room = await open();
    room.draw(canvas.getContext("2d")!, room.solve(points), { skin: SKINS[settings.skin]!, cuff: cuff() }, true, { x: 0, y: 0 });
  } catch {
    const drawn = new HandDrawing();
    drawn.show(points, 0);
    canvas.replaceWith(drawn.svg);
  }
}
