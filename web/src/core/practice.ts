/** The word being spelled: which letters are done, which one is next. No screen code here. */
import { Hold } from "./hold";
import type { Step } from "./letters";

export type Mark = "todo" | "now" | "done" | "skipped";

export interface Progress {
  marks: Mark[];
  now: number;
  finished: boolean;
}

/** Below this the network is guessing, so nothing is shown as an answer. */
export const SURE = 0.5;

export class Practice {
  private readonly marks: Mark[];
  private i = 0;
  private readonly hold: Hold;

  constructor(readonly steps: Step[], time: number | (() => number) = 700) {
    this.hold = new Hold(time);
    this.marks = steps.map((_, i) => (i ? "todo" : "now"));
  }

  get progress(): Progress {
    return { marks: [...this.marks], now: this.i, finished: this.i >= this.steps.length };
  }

  get target(): Step | null {
    return this.steps[this.i] ?? null;
  }

  /** One camera frame. `hit` is true at the moment the wanted sign was held long enough, `other` names a different held sign. */
  see(odds: ArrayLike<number> | null, at: number): { hold: number; hit: boolean; other: number | null } {
    const want = this.target;
    if (!want) return { hold: 0, hit: false, other: null };
    let top = 0;
    if (odds) for (let k = 1; k < odds.length; k++) if (odds[k]! > odds[top]!) top = k;
    const label = odds && odds[top]! >= SURE ? String(top) : null;
    const h = this.hold.push(label, at);
    const right = h.label === String(want.sign);
    if (h.done && right) {
      this.next("done");
      return { hold: 1, hit: true, other: null };
    }
    return { hold: right ? h.progress : 0, hit: false, other: !right && h.progress === 1 ? Number(h.label) : null };
  }

  skip(): void {
    if (this.target) this.next("skipped");
  }

  /** Go to any letter of the word, for example to do a skipped one after all. */
  jump(to: number): void {
    if (!this.steps[to] || to === this.i) return;
    if (this.marks[this.i] === "now") this.marks[this.i] = "todo";
    this.i = to;
    this.marks[to] = "now";
    this.hold.reset();
  }

  /** One letter back. */
  back(): void {
    this.jump(this.i - 1);
  }

  private next(mark: Mark): void {
    this.marks[this.i] = mark;
    // The next open letter, then any that was jumped over earlier.
    const after = this.marks.indexOf("todo", this.i);
    const open = after >= 0 ? after : this.marks.indexOf("todo");
    this.i = open >= 0 ? open : this.steps.length;
    if (open >= 0) this.marks[open] = "now";
    this.hold.reset();
  }
}
