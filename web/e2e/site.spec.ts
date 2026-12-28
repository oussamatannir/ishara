import { expect, test as base } from "@playwright/test";

/** Each test starts with an empty browser, so online it waits for the whole 11 MB on whatever connection there is. */
const READER = { timeout: process.env.SITE ? 200_000 : 60_000 };

/** Every test also fails on a page error, a blocked file, or a request to any other server. */
const test = base.extend<{ clean: void }>({
  clean: [
    async ({ page, baseURL }, use) => {
      const home = new URL(baseURL!).origin;
      const bad: string[] = [];
      page.on("pageerror", (e) => bad.push(String(e)));
      page.on("console", (m) => {
        if (m.type() === "error" && /Content Security|Refused|Failed to load/i.test(m.text())) bad.push(m.text());
      });
      page.on("request", (r) => {
        if (!r.url().startsWith(`${home}/`) && !/^(data|blob):/.test(r.url())) bad.push(`outside request: ${r.url()}`);
        if (r.method() !== "GET") bad.push(`sends data: ${r.method()} ${r.url()}`);
      });
      await use();
      expect(bad).toEqual([]);
    },
    { auto: true },
  ],
});

test("the example spells a whole word through the real network", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Your word in Arabic").fill("سلام");
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Watch an example" }).click();
  await expect(page.getByRole("heading", { name: "That is how it goes" })).toBeVisible({ timeout: 45_000 });
  await expect(page.locator('.tile[data-mark="done"]')).toHaveCount(3);
});

test("the camera picture shows while the hand reader still loads, and Stop turns it off", async ({ page }) => {
  let go = () => {};
  const held = new Promise<void>((r) => (go = r));
  await page.context().route("**/parts/model-*-0.bin", async (r) => {
    await held;
    await r.continue();
  });
  await page.goto("/#write");
  await page.getByRole("button", { name: "Turn on camera" }).click();
  await expect(page.locator(".stage")).toHaveAttribute("data-state", "warming");
  await expect(page.locator(".stage video")).toBeVisible();
  await expect(page.locator(".stage .pill")).toContainText("Loading the hand reader");
  go();
  await expect(page.locator(".stage")).toHaveAttribute("data-state", "live", READER);
  await expect(page.locator(".stage .pill")).toContainText("Show one hand");
  const track = await page.locator(".stage video").evaluateHandle((v: HTMLVideoElement) => (v.srcObject as MediaStream).getTracks()[0]!);
  await page.getByRole("button", { name: "Stop" }).click();
  expect(await track.evaluate((t) => t.readyState)).toBe("ended");
});

test("a lost connection does not start the hand reader over", async ({ page }) => {
  const asked = new Map<string, number>();
  await page.context().route("**/parts/*.bin", async (r) => {
    const url = r.request().url();
    const n = (asked.get(url) ?? 0) + 1;
    asked.set(url, n);
    await (/-3\.bin$/.test(url) && n < 3 ? r.abort() : r.continue());
  });
  await page.goto("/#write");
  await page.getByRole("button", { name: "Turn on camera" }).click();
  await expect(page.locator(".stage")).toHaveAttribute("data-state", "live", READER);
  for (const [url, n] of asked) expect(n, url).toBe(/-3\.bin$/.test(url) ? 3 : 1);
});

test("a blocked camera is explained, and the example still works", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("no", "NotAllowedError"));
  });
  await page.goto("/#write");
  await page.getByRole("button", { name: "Turn on camera" }).click();
  await expect(page.getByRole("alert")).toHaveText("The camera is blocked");
  await page.getByRole("button", { name: "Watch an example" }).click();
  await expect(page.getByLabel("Your text")).toHaveText("سلام", { timeout: 45_000 });
});

test("no camera at all is explained", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("no", "NotFoundError"));
  });
  await page.goto("/#write");
  await page.getByRole("button", { name: "Turn on camera" }).click();
  await expect(page.getByRole("alert")).toHaveText("No camera found");
});

test("typed text is checked and never becomes code", async ({ page }) => {
  await page.goto("/");
  const input = page.getByLabel("Your word in Arabic");
  await input.fill("Sam");
  await expect(page.getByText("Type it in Arabic letters")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start" })).toBeDisabled();
  await input.fill("<img src=x onerror=alert(1)>");
  await expect(page.locator("main img")).toHaveCount(0);
  await input.fill("سماء");
  await expect(page.getByText("No sign here for ء")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start" })).toBeEnabled();
});

test("letters can be skipped to the end", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Your word in Arabic").fill("نور");
  await page.keyboard.press("Enter");
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(page.getByText("0 of 3 letters signed.")).toBeVisible();
  await page.getByRole("button", { name: "Another word" }).click();
  await expect(page.getByRole("heading", { name: "Spell your name with your hand" })).toBeVisible();
});

test("the keyboard writes, deletes and undoes", async ({ page }) => {
  await page.goto("/#write");
  const text = page.getByLabel("Your text");
  await expect(text).toBeVisible();
  // The same keys as on an Arabic keyboard, without switching the computer to Arabic.
  await page.keyboard.type("sghl");
  await expect(text).toHaveText("سلام");
  await page.keyboard.press("Backspace");
  await expect(text).toHaveText("سلا");
  await page.keyboard.press("Control+z");
  await expect(text).toHaveText("سلام");
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(text).toHaveText("");
  await page.locator("#toast").getByRole("button", { name: "Undo" }).click();
  await expect(text).toHaveText("سلام");
  // The text is still there after a look at another screen.
  await page.locator('nav a[href="#letters"]').click();
  await page.locator('nav a[href="#write"]').click();
  await expect(text).toHaveText("سلام");
});

test("the English alphabet has its own words, letters and network", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "English" }).click();
  await page.getByLabel("Your word in English").fill("Jazz");
  await expect(page.getByText("J and Z are drawn in the air")).toBeVisible();
  await page.getByLabel("Your word in English").fill("moon");
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Watch an example" }).click();
  await expect(page.getByRole("heading", { name: "That is how it goes" })).toBeVisible({ timeout: 45_000 });
  await expect(page.locator('.tile[data-mark="done"]')).toHaveCount(4);
  await page.reload();
  await expect(page.getByLabel("Your word in English")).toBeVisible();
});

test("choices are kept, and a longer holding time is used", async ({ page }) => {
  await page.goto("/#write");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.locator("#prefs-hold").fill("2500");
  await expect(page.locator("#write-hold")).toHaveValue("2500");
  await page.getByRole("radio", { name: "Dark", exact: true }).check();
  await page.reload();
  await expect(page.locator("#write-hold")).toHaveValue("2500");
  await page.getByRole("button", { name: "Watch an example" }).click();
  await page.waitForTimeout(1800);
  await expect(page.getByLabel("Your text")).toHaveText("");
  await expect(page.getByLabel("Your text")).toHaveText(/^س/, { timeout: 30_000 });
});

test("a letter can be looked up and practised", async ({ page }) => {
  await page.goto("/#letters");
  await expect(page.locator(".alphabet button")).toHaveCount(32);
  await page.getByRole("button", { name: "Sheen", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Sheen" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("heading", { name: "Seen" })).toBeVisible();
  await page.getByRole("button", { name: "Practise it" }).click();
  await expect(page.locator(".tile")).toHaveCount(1);
  await expect(page.locator(".guide .say")).toContainText("Seen");
});

test("the network can be watched, opened and replayed", async ({ page }) => {
  await page.goto("/#inside");
  await expect(page.locator(".guess.first span")).toHaveText(/[5-9]\d%|100%/, { timeout: 30_000 });
  await page.getByRole("button", { name: "Dive deeper" }).click();
  await page.getByRole("button", { name: "Slow motion" }).click();
  await expect(page.getByText("Layer 1. Every point reads the others.")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "How it learned" }).click();
  const at = page.getByLabel("Moment of the training");
  await at.fill("0");
  await expect(page.getByText("before any training")).toBeVisible();
  await at.fill("11");
  await expect(page.getByText(/rounds of training/)).toBeVisible();
});

test("the 3D hand is drawn, or the flat one where 3D is missing", async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    // @ts-expect-error a browser without 3D
    HTMLCanvasElement.prototype.getContext = function (kind: string, ...rest: unknown[]) {
      return kind.startsWith("webgl") ? null : (get as any).call(this, kind, ...rest);
    };
    const off = OffscreenCanvas.prototype.getContext;
    // @ts-expect-error the same for canvases off the page
    OffscreenCanvas.prototype.getContext = function (kind: string, ...rest: unknown[]) {
      return kind.startsWith("webgl") ? null : (off as any).call(this, kind, ...rest);
    };
  });
  await page.goto("/");
  await expect(page.locator(".hand .drawn")).toBeVisible();
});

test("no screen scrolls sideways", async ({ page }) => {
  for (const s of ["spell", "write", "letters", "inside", "results"]) {
    await page.goto(`/#${s}`);
    await expect(page.locator(`nav a[href="#${s}"]`)).toHaveAttribute("aria-current", "page");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});

test("switching screens faster than the page animation is fine", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('nav a[href="#spell"]')).toHaveAttribute("aria-current", "page");
  await page.evaluate(async () => {
    for (const s of ["write", "letters", "results", "write", "letters"]) {
      location.hash = s;
      await new Promise((r) => setTimeout(r, 30));
    }
  });
  await expect(page.locator('nav a[href="#letters"]')).toHaveAttribute("aria-current", "page");
});

test("the page may not be framed, and asks for nothing but the camera", async ({ request }) => {
  const h = (await request.get("/")).headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["content-security-policy"]).not.toContain("unsafe-inline");
  expect(h["permissions-policy"]).toContain("camera=(self), microphone=()");
});

test("a wrong address gets the 404 page, and the licences are there", async ({ request }) => {
  test.skip(!process.env.SITE, "the local preview server has no 404 page");
  const lost = await request.get("/nothing-here");
  expect(lost.status()).toBe(404);
  expect(await lost.text()).toContain("Ishara");
  expect(await (await request.get("/licences.txt")).text()).toContain("MIT");
});
