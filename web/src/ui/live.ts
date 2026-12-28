/** The simple view: the hand on one side, the network's changing guesses on the other. */
import { alphabet } from "../core/alphabet";
import { best } from "../core/engine";
import { button, h } from "./dom";
import { parade } from "./inside";
import type { Screen } from "./route";
import type { Stage } from "./stage";

const ROWS = 4;
/** Seconds of history in the chart. */
const SPAN = 7;

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function live(stage: Stage): Screen {
  const { signs, id, confusedWith } = alphabet();
  // One row per letter. They glide past each other when the order changes.
  const rows = signs.map((s) => {
    const bar = h("i");
    const share = h("span");
    return { bar, share, el: h("div", { class: "guess" }, h("b", { lang: id }, s.letter), h("div", { class: "track" }, bar), share) };
  });
  const chart = h("canvas", { "aria-hidden": "true" });
  const often = h("p", { class: "often-note" });
  const past: { at: number; odds: Float32Array }[] = [];
  let shown = -1;
  let raf = 0;

  stage.looks = true;
  const camera = button("Use my camera", () => {
    if (stage.state === "live") parade(stage, () => 3600);
    else void stage.start();
  }, { go: true, icon: "camera" });
  stage.onState = () => {
    camera.lastChild!.textContent = stage.state === "live" ? "Back to the example" : "Use my camera";
  };
  stage.onFrame = ({ at, hand }) => {
    if (!hand) return;
    past.push({ at, odds: hand.odds });
    while (at - past[0]!.at > SPAN * 1000 + 500) past.shift();
    const top = best(hand.odds, signs.length);
    top.forEach(({ sign, odds }, rank) => {
      const r = rows[sign]!;
      const inside = rank < ROWS;
      r.el.classList.toggle("in", inside);
      r.el.classList.toggle("first", rank === 0);
      r.el.style.translate = `0 ${Math.min(rank, ROWS) * 100}%`;
      r.bar.style.scale = `${odds} 1`;
      r.share.textContent = `${Math.round(odds * 100)}%`;
    });
    const first = top[0]!;
    if (first.sign !== shown && first.odds > 0.6) {
      shown = first.sign;
      const list = confusedWith(shown).slice(0, 2).map((c) => `\u2068${signs[c.sign]!.letter}\u2069 (${Math.max(1, Math.round(c.share * 100))}%)`);
      // The invisible marks keep the numbers on their side of each Arabic letter.
      const own = `\u2068${signs[shown]!.letter}\u2069`;
      often.textContent = list.length ? `In our own test, ${own} was most often mistaken for ${list.join(" and ")}.` : `In our own test, ${own} was not mistaken for another letter.`;
    }
  };

  /** The last seconds as lines: how the network made up its mind. */
  const draw = () => {
    raf = requestAnimationFrame(draw);
    const [w, tall] = [chart.clientWidth, chart.clientHeight];
    if (!w || !past.length) return;
    const ratio = Math.min(devicePixelRatio, 2);
    if (chart.width !== Math.round(w * ratio)) [chart.width, chart.height] = [Math.round(w * ratio), Math.round(tall * ratio)];
    const g = chart.getContext("2d")!;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, tall);
    const now = performance.now();
    const right = w - 40;
    const x = (at: number) => right - ((now - at) / (SPAN * 1000)) * right;
    const y = (v: number) => tall - 10 - v * (tall - 24);
    g.strokeStyle = css("--line");
    g.lineWidth = 1;
    for (const v of [0, 0.5, 1]) {
      g.beginPath();
      g.moveTo(0, y(v));
      g.lineTo(right, y(v));
      g.stroke();
    }
    const last = past[past.length - 1]!.odds;
    const peak = (k: number) => past.reduce((m, p) => Math.max(m, p.odds[k]!), 0);
    const seen = signs.map((_, k) => k).filter((k) => peak(k) > 0.12).sort((p, q) => last[p]! - last[q]!);
    g.lineJoin = "round";
    for (const k of seen) {
      const first = k === seen[seen.length - 1];
      g.beginPath();
      past.forEach((p, i) => g[i ? "lineTo" : "moveTo"](x(p.at), y(p.odds[k]!)));
      g.lineWidth = first ? 3.5 : 2;
      g.strokeStyle = css(first ? "--press" : "--mid");
      g.stroke();
      if (last[k]! > 0.12) {
        g.fillStyle = css(first ? "--ink" : "--soft");
        g.font = `600 ${first ? 24 : 17}px ${css(id === "ar" ? "--letters" : "--display")}`;
        g.textBaseline = "middle";
        g.textAlign = "center";
        g.fillText(signs[k]!.letter, w - 19, Math.max(14, y(last[k]!)));
      }
    }
  };
  draw();
  parade(stage, () => 3600);

  const el = h(
    "div",
    { class: "two" },
    stage.el,
    h(
      "div",
      { class: "col" },
      h("p", {}, "The camera picture becomes 21 points. The network reads the points and gives every letter its odds. Bigger dots on the hand are joints it looks at more."),
      h("section", { "aria-label": "Its best guesses" }, h("h2", {}, "What it thinks right now"), h("div", { class: "race" }, ...rows.map((r) => r.el))),
      h("section", { class: "mind", "aria-label": "The last seconds" }, h("h2", {}, "How it made up its mind"), chart),
      h("div", { class: "between" }, often, camera),
    ),
  );
  return { el, leave: () => cancelAnimationFrame(raf) };
}
