/** A recording of the Arabic network while it learned: hands it never trained on find their place, epoch by epoch. */
import recording from "../../../results/learning.json";
import { SIGNS } from "../core/letters";
import { button, h } from "./dom";
import type { Screen } from "./route";

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const { epochs, accuracy, labels, maps } = recording;
const END = maps.length - 1;
/** Before the first epoch the network can only guess. */
const scored = (epoch: number) => (epoch < 1 ? 1 / SIGNS.length : accuracy[Math.min(accuracy.length, epoch) - 1]!);

export function learning(): Screen {
  const map = h("canvas", { "aria-hidden": "true" });
  const line = h("canvas", { "aria-hidden": "true" });
  const big = h("b");
  const when = h("span");
  const slider = h("input", { type: "range", min: 0, max: END, step: 0.01, "aria-label": "Moment of the training" });
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let at = still ? END : 0;
  let playing = !still;
  let before = performance.now();
  let raf = 0;
  let mark = 0;
  let wait = 900;

  const play = button("Play", () => {
    if (at >= END) at = 0;
    playing = !playing;
    face();
  }, { go: true, icon: "play" });
  const face = () => {
    play.lastChild!.textContent = playing ? "Pause" : at >= END ? "Play again" : "Play";
    play.querySelector("use")!.setAttribute("href", playing ? "#i-pause" : "#i-play");
  };
  face();
  slider.addEventListener("input", () => {
    at = Number(slider.value);
    playing = false;
    face();
  });

  const fit = (c: HTMLCanvasElement) => {
    const ratio = Math.min(devicePixelRatio, 2);
    const [w, tall] = [c.clientWidth, c.clientHeight];
    if (c.width !== Math.round(w * ratio) || c.height !== Math.round(tall * ratio)) [c.width, c.height] = [Math.round(w * ratio), Math.round(tall * ratio)];
    const g = c.getContext("2d")!;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, tall);
    return { g, w, tall };
  };
  /** Where hand number n is now, as part of the panel's size. */
  const spot = (n: number, w: number, tall: number) => {
    const i = Math.min(END - 1, Math.floor(at));
    const t = at - i;
    const e = t * t * (3 - 2 * t);
    const v = (axis: number) => maps[i]![n * 2 + axis]! * (1 - e) + maps[i + 1]![n * 2 + axis]! * e;
    // Hands of one letter end up on the same spot. A small ring keeps all of them visible.
    const turn = (n * Math.PI * 2) / 8;
    const ring = Math.min(13, w / 46);
    return [w / 2 + (v(0) / 500) * (w / 2 - 38) + Math.cos(turn) * ring, tall / 2 + (v(1) / 500) * (tall / 2 - 38) + Math.sin(turn) * ring] as const;
  };

  const draw = (time: number) => {
    raf = requestAnimationFrame(draw);
    const gone = Math.min(100, time - before);
    before = time;
    if (playing && (wait -= gone) < 0) {
      at = Math.min(END, at + gone / 1100);
      if (at >= END) {
        playing = false;
        face();
      }
    }
    const i = Math.min(END - 1, Math.floor(at));
    const epoch = epochs[i]! + (epochs[i + 1]! - epochs[i]!) * (at - i);
    slider.value = String(at);
    slider.style.setProperty("--at", `${(at / END) * 100}%`);
    const whole = Math.round(epoch);
    slider.setAttribute("aria-valuetext", `Epoch ${whole}`);
    big.textContent = `${Math.round(scored(whole) * 100)}%`;
    when.textContent = whole ? `of the photos kept for checking read right after ${whole} ${whole === 1 ? "round" : "rounds"} of training` : "of the photos read right by pure guessing, before any training";

    const { g, w, tall } = fit(map);
    if (!w) return;
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const chosen of [false, true])
      labels.forEach((k, n) => {
        if ((k === mark) !== chosen) return;
        g.fillStyle = css(chosen ? "--press" : "--on-field-soft");
        g.globalAlpha = chosen ? 1 : 0.8;
        g.font = `600 ${chosen ? 20 : 14}px ${css("--letters")}`;
        g.fillText(SIGNS[k]!.letter, ...spot(n, w, tall));
      });

    const l = fit(line);
    const total = epochs[END]!;
    const x = (e: number) => 2 + (e / total) * (l.w - 10);
    const y = (v: number) => l.tall - 4 - v * (l.tall - 12);
    const run = (to: number) => {
      l.g.beginPath();
      l.g.moveTo(x(0), y(scored(0)));
      for (let e = 1; e <= to; e++) l.g.lineTo(x(e), y(scored(e)));
    };
    l.g.lineJoin = l.g.lineCap = "round";
    l.g.strokeStyle = css("--line");
    l.g.lineWidth = 3;
    run(total);
    l.g.stroke();
    l.g.strokeStyle = css("--press");
    l.g.lineWidth = 4;
    run(whole);
    l.g.stroke();
    l.g.fillStyle = css("--press");
    l.g.beginPath();
    l.g.arc(x(whole), y(scored(whole)), 6, 0, 7);
    l.g.fill();
  };
  raf = requestAnimationFrame(draw);

  const point = (e: PointerEvent) => {
    const r = map.getBoundingClientRect();
    let least = 30;
    labels.forEach((k, n) => {
      const [x, y] = spot(n, r.width, r.height);
      const d = Math.hypot(x - (e.clientX - r.left), y - (e.clientY - r.top));
      if (d < least) [mark, least] = [k, d];
    });
  };
  map.addEventListener("pointermove", point);
  map.addEventListener("pointerdown", point);

  const el = h(
    "div",
    { class: "two learned" },
    h("div", { class: "field" }, map),
    h(
      "div",
      { class: "col" },
      h("p", {}, "Each letter on the map is one photo of a hand the network never trained on. Hands it finds alike lie close together. At first they are mixed up. As it learns, every letter gathers in its own place."),
      h("div", { class: "score" }, big, when),
      line,
      h("div", { class: "player" }, play, slider),
      h("p", { class: "small" }, "Point at a letter to follow it. This is a real recording: the Arabic network was trained once more with the same photos and settings while its answers were saved."),
    ),
  );
  return { el, leave: () => cancelAnimationFrame(raf) };
}
