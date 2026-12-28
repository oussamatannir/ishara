import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { defineConfig } from "vite";

const require = createRequire(import.meta.url);

/** The hand finder's WebAssembly is served from this site, never from another company's server. */
function vendor() {
  const out = join(import.meta.dirname, "public/vendor");
  mkdirSync(out, { recursive: true });
  const hands = join(dirname(require.resolve("@mediapipe/tasks-vision")), "wasm");
  for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) copyFileSync(join(hands, f), join(out, f));
}
vendor();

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
  build: { target: "es2022", sourcemap: false, assetsInlineLimit: 0 },
  server: { port: 5184, strictPort: true, fs: { allow: [".."] } },
  optimizeDeps: { include: ["three", "three/addons/environments/RoomEnvironment.js"] },
  preview: { port: 5185, strictPort: true, headers },
  test: { include: ["tests/**/*.test.ts"] },
} as import("vite").UserConfig);
