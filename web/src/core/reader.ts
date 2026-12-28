/**
 * Finds the 21 joints of a hand in a picture, with Google's MediaPipe. It runs on the processor, not the graphics card:
 * a graphics card would be about twice as quick later on, but the first visit froze the page for ten seconds while it got ready.
 */
import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import { downloadPieces } from "./fetching";

export interface Found {
  /** Joints as fractions of the picture. */
  marks: { x: number; y: number; z: number }[];
  left: boolean;
}

/** Null when no hand is in the picture. */
export type Reader = (picture: ImageBitmap | HTMLVideoElement) => Found | null;

/** How much of the waiting the first of the two big files is (they are packed for the trip). */
const PART = 0.38;

/** `base` is the full address of the site. `tell` hears how much is loaded, from 0 to 1. */
export async function loadReader(base: string, tell: (share: number) => void): Promise<Reader> {
  const [wasm, model] = await downloadPieces(base, [__WASM__, __MODEL__], ([a, b]) =>
    tell((a! / __WASM__.size) * PART + (b! / __MODEL__.size) * (1 - PART)),
  );
  // MediaPipe asks for its program by address. It is already here, so hand it over.
  const real = globalThis.fetch;
  globalThis.fetch = async (what, how) =>
    String(what instanceof Request ? what.url : what).endsWith(".wasm") ? new Response(wasm!, { headers: { "Content-Type": "application/wasm" } }) : real(what, how);
  try {
    return await start(base, model!);
  } finally {
    globalThis.fetch = real;
  }
}

async function start(base: string, model: Uint8Array): Promise<Reader> {
  const hands = await HandLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(`${base}vendor`, true), {
    baseOptions: { modelAssetBuffer: model, delegate: "CPU" },
    runningMode: "VIDEO",
    numHands: 1,
  });
  // The first picture is always the slowest, so it is an empty one that nobody waits for.
  hands.detectForVideo(new ImageData(64, 64), performance.now());
  return (picture) => {
    const { landmarks, handedness } = hands.detectForVideo(picture, performance.now());
    return landmarks[0] ? { marks: landmarks[0], left: handedness[0]?.[0]?.categoryName === "Left" } : null;
  };
}
