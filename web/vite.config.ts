import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { defineConfig } from "vite";

const require = createRequire(import.meta.url);

const here = (path: string) => join(import.meta.dirname, path);
const wasm = join(dirname(require.resolve("@mediapipe/tasks-vision")), "wasm");

/** The hand finder is served from this site, never from another company's server. Its small starter goes as it is. */
function vendor() {
  rmSync(here("public/vendor"), { recursive: true, force: true });
  mkdirSync(here("public/vendor/parts"), { recursive: true });
  copyFileSync(join(wasm, "vision_wasm_module_internal.js"), here("public/vendor/vision_wasm_module_internal.js"));
}
vendor();

/** The two big files go in pieces: after a lost connection or a closed page, only the missing pieces are fetched. */
function pieces(name: string, file: string) {
  const [all, each] = [readFileSync(file), 2 ** 19];
  const path = `vendor/parts/${name}-${createHash("sha256").update(all).digest("hex").slice(0, 12)}-`;
  const count = Math.ceil(all.length / each);
  for (let i = 0; i < count; i++) writeFileSync(here(`public/${path}${i}.bin`), all.subarray(i * each, (i + 1) * each));
  return JSON.stringify({ path, count, each, size: all.length });
}

/** The licence texts of everything the site hands to visitors, in one file. */
function licences() {
  const parts = ["three", "@mediapipe/tasks-vision", "@fontsource-variable/familjen-grotesk", "@fontsource-variable/instrument-sans", "@fontsource/ibm-plex-sans-arabic"];
  const texts = parts.map((p) => `${p}\n${"=".repeat(p.length)}\n\n${readFileSync(join(import.meta.dirname, "node_modules", p, "LICENSE"), "utf8").trim()}`);
  texts.push(`Ishara\n======\n\n${readFileSync(join(import.meta.dirname, "../LICENSE"), "utf8").trim()}`);
  writeFileSync(join(import.meta.dirname, "public/licences.txt"), `The hand finder model (hand_landmarker.task) is by Google, under the Apache License 2.0 printed below for MediaPipe.\n\n\n${texts.join("\n\n\n")}\n`);
}
licences();

/** `npm run preview` sends the same security headers as the real site, so the tests run under the real rules. */
const rules = JSON.parse(readFileSync(join(import.meta.dirname, "vercel.json"), "utf8")).headers[0].headers as { key: string; value: string }[];
const headers = Object.fromEntries(rules.map((r) => [r.key, r.value.replace("; upgrade-insecure-requests", "")]));

export default defineConfig({
  define: {
    __WASM__: pieces("program", join(wasm, "vision_wasm_module_internal.wasm")),
    __MODEL__: pieces("model", here("model/hand_landmarker.task")),
  },
  worker: { format: "es" },
  build: { target: "es2022", sourcemap: false, assetsInlineLimit: 0 },
  server: { port: 5184, strictPort: true, fs: { allow: [".."] } },
  optimizeDeps: { include: ["three", "three/addons/environments/RoomEnvironment.js"] },
  preview: { port: 5185, strictPort: true, headers },
  test: { include: ["tests/**/*.test.ts"] },
} as import("vite").UserConfig);
