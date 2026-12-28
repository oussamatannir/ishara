/** Downloads that survive a weak connection: a lost or silent one is tried again, and big files travel in pieces the browser keeps. */

export interface Pieces {
  /** Address of the pieces without their number, and how many there are. */
  path: string;
  count: number;
  /** Bytes in one piece (the last one is shorter) and in the whole file. */
  each: number;
  size: number;
}

const TRIES = 6;
/** Give up on a try when nothing arrives for this long. */
const SILENCE = 20_000;
/** Few at a time, so other files still get through. */
const TOGETHER = 3;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function once(url: string, tell: (bytes: number) => void, priority: RequestPriority): Promise<Uint8Array<ArrayBuffer>> {
  const stop = new AbortController();
  let timer = setTimeout(() => stop.abort(), SILENCE);
  try {
    const answer = await fetch(url, { signal: stop.signal, priority });
    if (!answer.ok || !answer.body) throw new Error(`${url} answered ${answer.status}`);
    const parts: Uint8Array[] = [];
    let at = 0;
    for (const from = answer.body.getReader(); ; ) {
      const { done, value } = await from.read();
      if (done) break;
      clearTimeout(timer);
      timer = setTimeout(() => stop.abort(), SILENCE);
      parts.push(value);
      tell((at += value.length));
    }
    const all = new Uint8Array(at);
    at = 0;
    for (const p of parts) {
      all.set(p, at);
      at += p.length;
    }
    return all;
  } finally {
    clearTimeout(timer);
  }
}

/** `size` is what the file must weigh. `tell` hears how many bytes are there. */
export async function download(url: string, size: number, tell: (bytes: number) => void = () => {}, priority: RequestPriority = "auto"): Promise<Uint8Array<ArrayBuffer>> {
  for (let n = 1; ; n++) {
    try {
      const all = await once(url, tell, priority);
      if (all.length !== size) throw new Error(`${url} is incomplete`);
      return all;
    } catch (e) {
      if (n === TRIES) throw e;
      await wait(400 * 2 ** (n - 1));
    }
  }
}

/** Several files at once, piece by piece, in the order given. `tell` hears how many bytes of each are there. */
export async function downloadPieces(base: string, files: readonly Pieces[], tell: (bytes: number[]) => void): Promise<Uint8Array<ArrayBuffer>[]> {
  const whole = files.map((f) => new Uint8Array(f.size));
  const todo = files.flatMap((f, k) => Array.from({ length: f.count }, (_, i) => ({ f, k, i })));
  const there = files.map((f) => new Array<number>(f.count).fill(0));
  const worker = async () => {
    for (let next = todo.shift(); next; next = todo.shift()) {
      const { f, k, i } = next;
      const from = i * f.each;
      const piece = await download(
        `${base}${f.path}${i}.bin`,
        Math.min(f.each, f.size - from),
        (bytes) => {
          // A second try starts again, but the visitor never sees the number fall.
          there[k]![i] = Math.max(there[k]![i]!, bytes);
          tell(there.map((all) => all.reduce((a, b) => a + b, 0)));
        },
        "low",
      );
      whole[k]!.set(piece, from);
    }
  };
  await Promise.all(Array.from({ length: TOGETHER }, worker));
  return whole;
}
