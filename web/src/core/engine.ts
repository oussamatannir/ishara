/** Camera or prepared example -> 21 hand points -> the network's odds for each sign. All of it on this device. */
import type { HandLandmarker } from "@mediapipe/tasks-vision";
import { alphabet } from "./alphabet";
import { Network, type Trace } from "./network";
import { normalise } from "./normalise";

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
let finder: Promise<HandLandmarker> | null = null;

export function loadNetwork(): Promise<Network> {
  const { file, tensors } = alphabet().network;
  const known = networks.get(file);
  if (known) return known;
  const loading = (async () => {
    const answer = await fetch(`${base}model/${file}`);
    if (!answer.ok) throw new Error("the network file did not load");
    return new Network(tensors, await answer.arrayBuffer());
  })();
  networks.set(file, loading);
  loading.catch(() => networks.delete(file));
  return loading;
}

function loadFinder(): Promise<HandLandmarker> {
  finder ??= (async () => {
    const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
    const files = await FilesetResolver.forVisionTasks(`${base}vendor`);
    const options = (delegate: "GPU" | "CPU") => ({
      baseOptions: { modelAssetPath: `${base}model/hand_landmarker.task`, delegate },
      runningMode: "VIDEO" as const,
      numHands: 1,
    });
    try {
      return await HandLandmarker.createFromOptions(files, options("GPU"));
    } catch {
      return HandLandmarker.createFromOptions(files, options("CPU"));
    }
  })();
  finder.catch(() => (finder = null));
  return finder;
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
  ) {}

  get live(): boolean {
    return this.stream !== null;
  }

  /** Ask for the camera, load everything, then read frames until `stop`. */
  async startCamera(): Promise<void> {
    this.stop();
    const run = this.run;
    if (!navigator.mediaDevices?.getUserMedia) throw new CameraError("unsupported");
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
    let hands: HandLandmarker;
    let net: Network;
    try {
      [hands, net] = await Promise.all([loadFinder(), loadNetwork(), this.video.play()]);
    } catch (e) {
      if (run === this.run) this.stop();
      throw e instanceof CameraError ? e : new CameraError("failed");
    }
    if (run === this.run) void this.loop(hands, net, run);
  }

  stop(): void {
    this.run++;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  private async loop(hands: HandLandmarker, net: Network, run: number): Promise<void> {
    let last = -1;
    while (run === this.run) {
      await new Promise((r) => requestAnimationFrame(r));
      const v = this.video;
      if (run !== this.run || v.readyState < 2 || v.currentTime === last) continue;
      last = v.currentTime;
      const at = performance.now();
      const found = hands.detectForVideo(v, at);
      const marks = found.landmarks[0];
      if (!marks) {
        this.onFrame({ at, hand: null });
        continue;
      }
      const [w, h] = [v.videoWidth, v.videoHeight];
      const left = found.handedness[0]?.[0]?.categoryName === "Left";
      const xyz = new Float32Array(marks.flatMap((m) => [m.x * w, m.y * h, m.z * w]));
      const points = normalise(xyz, left);
      this.onFrame({ at, hand: { points, onPicture: marks.map(({ x, y }) => ({ x, y })), left, ...net.run(points, this.watch) } });
    }
  }
}
