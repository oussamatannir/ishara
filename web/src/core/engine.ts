/** Camera or prepared example -> 21 hand points -> the network's odds for each sign. All of it on this device. */
import { alphabet } from "./alphabet";
import { download } from "./fetching";
import { Network, type Trace } from "./network";
import { normalise } from "./normalise";
import type { Found } from "./reader";
import type { Ask, Reply } from "./reader.worker";

export interface Frame {
  at: number;
  /** Null when no hand is in the picture. */
  hand: {
    /** Points as the network reads them. */
    points: Float32Array;
    /** Points as fractions of the picture, for drawing over the video. */
    onPicture: { x: number; y: number }[];
    left: boolean;
    odds: Float32Array;
    /** How much the network looked at each joint. */
    looked: Float32Array;
    trace?: Trace;
  } | null;
}

export type CameraProblem = "refused" | "missing" | "busy" | "unsupported" | "failed";

export class CameraError extends Error {
  constructor(readonly problem: CameraProblem) {
    super(problem);
  }
}

const base = import.meta.env.BASE_URL;

const networks = new Map<string, Promise<Network>>();

export function loadNetwork(): Promise<Network> {
  const { file, tensors } = alphabet().network;
  const known = networks.get(file);
  if (known) return known;
  const size = 4 * tensors.reduce((all, t) => all + t.shape.reduce((a, b) => a * b, 1), 0);
  const loading = download(`${base}model/${file}`, size).then((all) => new Network(tensors, all.buffer));
  networks.set(file, loading);
  loading.catch(() => networks.delete(file));
  return loading;
}

type Finder = (video: HTMLVideoElement) => Promise<Found | null>;
let finder: Promise<Finder> | null = null;
/** How much of the hand reader is loaded, from 0 to 1. */
let share = 0;
export const loaded = () => share;

/** The hand reader in its own thread. Only one picture is on its way at a time. */
function inBackground(): Promise<Finder> {
  return new Promise((ready, failed) => {
    const worker = new Worker(new URL("./reader.worker.ts", import.meta.url), { type: "module" });
    let take: (f: Found | null) => void = () => {};
    let give: (e: Error) => void = failed;
    const end = (why: string) => {
      worker.terminate();
      give(new Error(why));
    };
    const ask = (m: Ask, move: Transferable[] = []) => worker.postMessage(m, move);
    worker.onerror = (e) => end(e.message || "the hand reader could not start");
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      if ("share" in data) share = Math.max(share, data.share);
      else if ("found" in data) take(data.found);
      else if ("failed" in data) end(data.failed);
      else
        ready(async (video) => {
          const picture = await createImageBitmap(video);
          return new Promise((yes, no) => {
            [take, give] = [yes, no];
            ask({ picture }, [picture]);
          });
        });
    };
    ask({ base: new URL(base, location.href).href });
  });
}

/** For browsers that cannot do it in the background. */
async function onThePage(): Promise<Finder> {
  const { loadReader } = await import("./reader");
  const read = await loadReader(new URL(base, location.href).href, (s) => (share = Math.max(share, s)));
  return async (video) => read(video);
}

function loadFinder(): Promise<Finder> {
  if (finder) return finder;
  const loading = inBackground().catch(onThePage);
  finder = loading;
  loading.catch(() => (finder = null));
  return loading;
}

/** Loads everything the camera needs before it is asked for, unless the visitor saves data. */
export function prepare(): void {
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  // The network first: it is small, and the examples need it too.
  loadNetwork()
    .then(loadFinder)
    .catch(() => {});
}

/** The best guesses, best first. */
export function best(odds: ArrayLike<number>, n = 3): { sign: number; odds: number }[] {
  return Array.from({ length: odds.length }, (_, sign) => ({ sign, odds: odds[sign] ?? 0 }))
    .sort((a, b) => b.odds - a.odds)
    .slice(0, n);
}

export class Engine {
  private stream: MediaStream | null = null;
  private run = 0;
  /** Keep what happens inside the network, for the screen that draws it. */
  watch = false;

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly onFrame: (f: Frame) => void,
    /** The camera or the hand reader stopped by itself. */
    private readonly onLost: () => void,
  ) {}

  get live(): boolean {
    return this.stream !== null;
  }

  /** Ask for the camera, load everything, then read frames until `stop`. `open` is called as soon as there is a picture. */
  async startCamera(open: () => void): Promise<void> {
    this.stop();
    const run = this.run;
    if (!navigator.mediaDevices?.getUserMedia) throw new CameraError("unsupported");
    // Loading goes on while the browser asks for permission.
    const parts = Promise.all([loadFinder(), loadNetwork()]);
    parts.catch(() => {});
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      });
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "";
      throw new CameraError(
        name === "NotAllowedError" || name === "SecurityError"
          ? "refused"
          : name === "NotFoundError" || name === "OverconstrainedError"
            ? "missing"
            : name === "NotReadableError"
              ? "busy"
              : "failed",
      );
    }
    if (run !== this.run) return stream.getTracks().forEach((t) => t.stop());
    this.stream = stream;
    this.video.srcObject = stream;
    try {
      await this.video.play();
      if (run !== this.run) return;
      open();
      const [find, net] = await parts;
      if (run === this.run)
        void this.loop(find, net, run).catch(() => {
          finder = null;
          if (run !== this.run) return;
          this.stop();
          this.onLost();
        });
    } catch {
      if (run !== this.run) return;
      this.stop();
      throw new CameraError("failed");
    }
  }

  stop(): void {
    this.run++;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  private async loop(find: Finder, net: Network, run: number): Promise<void> {
    let last = -1;
    while (run === this.run) {
      await new Promise((r) => requestAnimationFrame(r));
      const v = this.video;
      if (run !== this.run || v.readyState < 2 || v.currentTime === last) continue;
      last = v.currentTime;
      const at = performance.now();
      const found = await find(v);
      if (run !== this.run) return;
      if (!found) {
        this.onFrame({ at, hand: null });
        continue;
      }
      const { marks, left } = found;
      const [w, h] = [v.videoWidth, v.videoHeight];
      const xyz = new Float32Array(marks.flatMap((m) => [m.x * w, m.y * h, m.z * w]));
      const points = normalise(xyz, left);
      this.onFrame({ at, hand: { points, onPicture: marks.map(({ x, y }) => ({ x, y })), left, ...net.run(points, this.watch) } });
    }
  }
}
