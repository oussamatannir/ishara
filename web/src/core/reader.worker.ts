/** The hand reader in the background, so the page never stands still while it works. */
import { loadReader, type Found, type Reader } from "./reader";

export type Ask = { base: string } | { picture: ImageBitmap };
export type Reply = { share: number } | { ready: true } | { found: Found | null } | { failed: string };

const say = (r: Reply) => postMessage(r);
let read: Reader | null = null;

addEventListener("message", async ({ data }: MessageEvent<Ask>) => {
  try {
    if ("base" in data) {
      read = await loadReader(data.base, (share) => say({ share }));
      say({ ready: true });
    } else {
      const found = read!(data.picture);
      data.picture.close();
      say({ found });
    }
  } catch (e) {
    say({ failed: String(e) });
  }
});
