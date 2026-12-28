/** Decides when a sign has been held long enough to count. One wrong frame does not spoil it, a lost hand does. */
export class Hold {
  private seen: { at: number; label: string }[] = [];
  private start: number | null = null;
  private locked: string | null = null;
  private pictures = 0;

  constructor(
    /** How long a sign must be held. A function, so a new choice counts at once. */
    private readonly time: number | (() => number) = 700,
    private readonly agree = 0.8,
    /** No hand for this long means it left. */
    private readonly gap = 250,
    /** Slow computers read only a few pictures a second, so time without any picture is judged more gently. */
    private readonly pause = 1500,
    private readonly atLeast = 3,
  ) {}

  private get ms(): number {
    return typeof this.time === "number" ? this.time : this.time();
  }

  /** Give the label of this frame (null = no hand or not sure). `done` is true once per held sign. */
  push(label: string | null, at: number): { label: string | null; progress: number; done: boolean } {
    const last = this.seen[this.seen.length - 1];
    if (label === null) {
      if (!last || at - last.at > this.gap) this.reset();
      return { label: this.leader()?.label ?? null, progress: 0, done: false };
    }
    if (last && at - last.at > this.pause) this.reset();
    this.start ??= at;
    this.pictures++;
    this.seen.push({ at, label });
    while (this.seen.length && at - this.seen[0]!.at > this.ms) this.seen.shift();
    const top = this.leader()!;
    if (top.share < this.agree) {
      this.restart(at);
      return { label: top.label, progress: 0, done: false };
    }
    if (this.locked === top.label) return { label: top.label, progress: 1, done: false };
    if (this.locked !== null) this.restart(at);
    const progress = Math.min(1, (at - this.start) / this.ms, this.pictures / this.atLeast);
    if (progress < 1) return { label: top.label, progress, done: false };
    this.locked = top.label;
    return { label: top.label, progress: 1, done: true };
  }

  /** Forget everything, for example after a letter was accepted and the same letter is needed again. */
  reset(): void {
    this.seen = [];
    this.start = null;
    this.locked = null;
    this.pictures = 0;
  }

  /** Another sign took over: count its time from here. */
  private restart(at: number): void {
    this.start = at;
    this.locked = null;
    this.pictures = 1;
  }

  private leader(): { label: string; share: number } | null {
    if (!this.seen.length) return null;
    const count = new Map<string, number>();
    for (const s of this.seen) count.set(s.label, (count.get(s.label) ?? 0) + 1);
    const [label, n] = [...count].reduce((a, b) => (b[1] > a[1] ? b : a));
    return { label, share: n / this.seen.length };
  }
}
