import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { download, downloadPieces } from "../src/core/fetching";

const bytes = (n: number, from = 0) => Uint8Array.from({ length: n }, (_, i) => (i + from) % 251);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function settle<T>(p: Promise<T>): Promise<T> {
  p.catch(() => {});
  await vi.runAllTimersAsync();
  return p;
}

describe("downloads on a weak connection", () => {
  it("tries again after a lost connection, a server error and a file cut short", async () => {
    const answers = [() => Promise.reject(new TypeError("lost")), async () => new Response("no", { status: 503 }), async () => new Response(bytes(4)), async () => new Response(bytes(10))];
    const ask = vi.fn(() => answers.shift()!());
    vi.stubGlobal("fetch", ask);
    expect(await settle(download("/a", 10))).toEqual(bytes(10));
    expect(ask).toHaveBeenCalledTimes(4);
  });

  it("gives up in the end", async () => {
    const ask = vi.fn(() => Promise.reject(new TypeError("lost")));
    vi.stubGlobal("fetch", ask);
    await expect(settle(download("/a", 10))).rejects.toThrow("lost");
    expect(ask).toHaveBeenCalledTimes(6);
  });

  it("does not wait forever for a silent server", async () => {
    let n = 0;
    vi.stubGlobal("fetch", (_: string, { signal }: RequestInit) =>
      n++ ? Promise.resolve(new Response(bytes(10))) : new Promise((_, no) => signal!.addEventListener("abort", () => no(new Error("silent")))),
    );
    expect(await settle(download("/a", 10))).toEqual(bytes(10));
  });

  it("puts pieces together in order, asks again only for the lost one, and never counts backwards", async () => {
    const [one, two] = [bytes(25), bytes(12, 7)];
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      if (url === "/one-1.bin" && asked.filter((u) => u === url).length === 1) throw new TypeError("lost");
      const [, name, i] = /(one|two)-(\d)/.exec(url)!;
      return new Response((name === "one" ? one : two).slice(+i! * 10, (+i! + 1) * 10));
    });
    const told: number[] = [];
    const files = [
      { path: "one-", count: 3, each: 10, size: 25 },
      { path: "two-", count: 2, each: 10, size: 12 },
    ];
    expect(await settle(downloadPieces("/", files, ([a, b]) => told.push(a! + b!)))).toEqual([one, two]);
    expect(asked).toHaveLength(6);
    expect(told).toEqual([...told].sort((a, b) => a - b));
    expect(told.at(-1)).toBe(37);
  });
});
