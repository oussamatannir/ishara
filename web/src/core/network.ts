/**
 * Runs the trained network. It is a small transformer, so its arithmetic is written out here instead of loading a
 * 15 MB runtime. `tests/network.test.ts` checks it against the answers PyTorch gave for the same hands.
 */

export interface Tensor {
  name: string;
  shape: number[];
  /** Position of the first number in the file. */
  at: number;
}

/** What happened inside, for drawing it. */
export interface Trace {
  /** For each layer: how much every token read from every other one, as [head][reader][read] in one row. */
  shares: Float32Array[];
  /** For the input and after each layer: how strongly each token is lit, from 0 to 1 within its column. */
  lit: Float32Array[];
}

export interface Answer {
  /** Odds for each sign, adding up to 1. */
  odds: Float32Array;
  /** How much the last layer looked at each of the 21 joints, adding up to 1. */
  looked: Float32Array;
  trace?: Trace;
}

const JOINTS = 21;
/** The summary token comes first, then the 21 joints. */
export const TOKENS = JOINTS + 1;
export const HEADS = 4;

/** out = x · Wᵀ + b, for `rows` rows. Four sums side by side, because a processor waits for each addition to the same sum. */
function linear(x: Float32Array, rows: number, w: Float32Array, b: Float32Array, inn: number, out: number, offset = 0): Float32Array {
  const y = new Float32Array(rows * out);
  const fours = inn - (inn % 4);
  for (let r = 0; r < rows; r++)
    for (let o = 0; o < out; o++) {
      let [s0, s1, s2, s3] = [b[offset + o]!, 0, 0, 0];
      let i = r * inn;
      let j = (offset + o) * inn;
      for (const end = i + fours; i < end; i += 4, j += 4) {
        s0 += x[i]! * w[j]!;
        s1 += x[i + 1]! * w[j + 1]!;
        s2 += x[i + 2]! * w[j + 2]!;
        s3 += x[i + 3]! * w[j + 3]!;
      }
      for (const end = (r + 1) * inn; i < end; i++, j++) s0 += x[i]! * w[j]!;
      y[r * out + o] = s0 + s1 + s2 + s3;
    }
  return y;
}

function layerNorm(x: Float32Array, width: number, w: Float32Array, b: Float32Array): Float32Array {
  const y = new Float32Array(x.length);
  for (let r = 0; r < x.length; r += width) {
    let mean = 0;
    for (let i = 0; i < width; i++) mean += x[r + i]!;
    mean /= width;
    let spread = 0;
    for (let i = 0; i < width; i++) spread += (x[r + i]! - mean) ** 2;
    const k = 1 / Math.sqrt(spread / width + 1e-5);
    for (let i = 0; i < width; i++) y[r + i] = (x[r + i]! - mean) * k * w[i]! + b[i]!;
  }
  return y;
}

/** x · Φ(x), with the error function from Numerical Recipes (off by less than 1.2e-7). */
function gelu(x: number): number {
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.5 * z);
  const tail =
    t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 +
      t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x * (x >= 0 ? 1 - tail / 2 : tail / 2);
}

function softmax(x: Float32Array): Float32Array {
  const top = x.reduce((a, b) => Math.max(a, b), -Infinity);
  const e = x.map((v) => Math.exp(v - top));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / sum);
}

/** Size of what changed in each token, scaled so the strongest one is 1. */
function strength(x: Float32Array, before: Float32Array | null, width: number): Float32Array {
  const s = new Float32Array(TOKENS);
  for (let i = 0; i < x.length; i++) s[Math.floor(i / width)]! += (x[i]! - (before ? before[i]! : 0)) ** 2;
  const top = Math.sqrt(s.reduce((a, b) => Math.max(a, b), 1e-9));
  return s.map((v) => Math.sqrt(v) / top);
}

export class Network {
  private readonly parts = new Map<string, Float32Array>();
  private readonly width: number;
  private readonly depth: number;

  constructor(tensors: Tensor[], file: ArrayBuffer) {
    const numbers = new Float32Array(file);
    const size = (t: Tensor) => t.shape.reduce((a, b) => a * b, 1);
    if (tensors.reduce((n, t) => n + size(t), 0) !== numbers.length) throw new Error("the network file is incomplete");
    for (const t of tensors) this.parts.set(t.name, numbers.subarray(t.at, t.at + size(t)));
    this.width = this.get("points.norm.weight").length;
    this.depth = tensors.filter((t) => /layers\.\d+\.norm1\.weight$/.test(t.name)).length;
  }

  private get(name: string): Float32Array {
    const t = this.parts.get(name);
    if (!t) throw new Error(`the network has no part called ${name}`);
    return t;
  }

  /** `points` are 21 normalised joints: 63 numbers. */
  run(points: ArrayLike<number>, watch = false): Answer {
    const d = this.width;
    const joints = linear(Float32Array.from(points), JOINTS, this.get("points.embed.weight"), this.get("points.embed.bias"), 3, d);
    const place = this.get("points.joint");
    let x = new Float32Array(TOKENS * d);
    x.set(this.get("points.summary"));
    for (let i = 0; i < joints.length; i++) x[d + i] = joints[i]! + place[i]!;

    const trace: Trace | undefined = watch ? { shares: [], lit: [strength(x, null, d)] } : undefined;
    let looked = new Float32Array(JOINTS);
    for (let l = 0; l < this.depth; l++) {
      const p = `points.layers.layers.${l}.`;
      const attended = this.attention(layerNorm(x, d, this.get(`${p}norm1.weight`), this.get(`${p}norm1.bias`)), p, trace);
      const before = x;
      looked = attended.looked;
      x = x.map((v, i) => v + attended.out[i]!);
      const inner = this.get(`${p}linear1.bias`).length;
      const n = layerNorm(x, d, this.get(`${p}norm2.weight`), this.get(`${p}norm2.bias`));
      const wide = linear(n, TOKENS, this.get(`${p}linear1.weight`), this.get(`${p}linear1.bias`), d, inner).map(gelu);
      const back = linear(wide, TOKENS, this.get(`${p}linear2.weight`), this.get(`${p}linear2.bias`), inner, d);
      x = x.map((v, i) => v + back[i]!);
      trace?.lit.push(strength(x, before, d));
    }
    const summary = layerNorm(x.slice(0, d), d, this.get("points.norm.weight"), this.get("points.norm.bias"));
    const signs = this.get("head.bias").length;
    return { odds: softmax(linear(summary, 1, this.get("head.weight"), this.get("head.bias"), d, signs)), looked, trace };
  }

  private attention(x: Float32Array, p: string, trace?: Trace): { out: Float32Array; looked: Float32Array<ArrayBuffer> } {
    const d = this.width;
    const h = d / HEADS;
    const [w, b] = [this.get(`${p}self_attn.in_proj_weight`), this.get(`${p}self_attn.in_proj_bias`)];
    const [q, k, v] = [0, d, 2 * d].map((o) => linear(x, TOKENS, w, b, d, d, o)) as [Float32Array, Float32Array, Float32Array];
    const mixed = new Float32Array(TOKENS * d);
    const looked = new Float32Array(JOINTS);
    const score = new Float32Array(TOKENS);
    const kept = trace && new Float32Array(HEADS * TOKENS * TOKENS);
    if (kept) trace.shares.push(kept);
    for (let head = 0; head < HEADS; head++)
      for (let a = 0; a < TOKENS; a++) {
        for (let c = 0; c < TOKENS; c++) {
          let s = 0;
          for (let i = head * h; i < (head + 1) * h; i++) s += q[a * d + i]! * k[c * d + i]!;
          score[c] = s / Math.sqrt(h);
        }
        const share = softmax(score);
        kept?.set(share, (head * TOKENS + a) * TOKENS);
        for (let c = 0; c < TOKENS; c++) {
          if (a === 0 && c > 0) looked[c - 1]! += share[c]!;
          for (let i = head * h; i < (head + 1) * h; i++) mixed[a * d + i]! += share[c]! * v[c * d + i]!;
        }
      }
    const sum = looked.reduce((m, n) => m + n, 0) || 1;
    return {
      out: linear(mixed, TOKENS, this.get(`${p}self_attn.out_proj.weight`), this.get(`${p}self_attn.out_proj.bias`), d, d),
      looked: looked.map((n) => n / sum),
    };
  }
}
