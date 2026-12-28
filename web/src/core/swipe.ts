/**
 * Spots a quick sideways swipe of the hand, used to delete. No letter is made by moving, so it cannot be confused
 * with one: a fist, for example, is already the letter Sad.
 */
interface Spot {
  x: number;
  y: number;
  at: number;
}

export class Swipe {
  private path: Spot[] = [];
  private last = { at: -Infinity, way: 0 };

  constructor(
    /** How far the hand must go, in palm lengths. */
    private readonly far = 1.5,
    /** And how quickly, in milliseconds. */
    private readonly within = 550,
    /** Moving back after a swipe is not a second swipe. */
    private readonly back = 1600,
  ) {}

  /** Wrist position and palm length in the same unit, or null without a hand. True once for each swipe. */
  push(hand: { x: number; y: number; palm: number } | null, at: number): boolean {
    if (!hand || !(hand.palm > 0)) return false;
    // A hand lost for a moment while it moves fast is normal. Lost for longer, it is a new hand.
    if (this.path.length && at - this.path[this.path.length - 1]!.at > 350) this.path = [];
    this.path.push({ x: hand.x, y: hand.y, at });
    while (at - this.path[0]!.at > this.within) this.path.shift();
    if (this.path.length < 3) return false;
    const start = this.path.reduce((a, b) => (Math.abs(hand.x - b.x) > Math.abs(hand.x - a.x) ? b : a));
    const [dx, dy] = [hand.x - start.x, hand.y - start.y];
    if (Math.abs(dx) < this.far * hand.palm || Math.abs(dy) > Math.abs(dx) * 0.6) return false;
    const way = Math.sign(dx);
    const returning = at - this.last.at < this.back && way !== this.last.way;
    this.path = [];
    if (returning) return false;
    this.last = { at, way };
    return true;
  }

  /** True while the hand moves too fast to be holding a sign. */
  get moving(): boolean {
    if (this.path.length < 2) return false;
    const [a, b] = this.path.slice(-2) as [Spot, Spot];
    return Math.abs(b.x - a.x) / Math.max(1, b.at - a.at) > 0.0014;
  }

  reset(): void {
    this.path = [];
  }
}
