/** Every sign at a glance, and one of them large, to turn around and look at from all sides. */
import { alphabet, named } from "../core/alphabet";
import { onChoice } from "../core/settings";
import { button, h } from "./dom";
import { Hand, picture } from "./hand";
import { listen, typed } from "./keys";
import { asked, type Screen } from "./route";

/** Comes back to the letter that was open. */
let open = 0;

export function letters(): Screen {
  const a = alphabet();
  const { signs, id, dir, order } = a;
  const hand = new Hand({ turn: true, alive: true });
  const big = h("b", { lang: id });
  const name = h("h2");
  const often = h("div", { class: "often" });
  let now = 0;

  const cards = order.map((sign, i) => {
    const c = h("canvas", { width: 176, height: 176, "aria-hidden": "true" });
    return { c, sign, el: h("button", { type: "button", "aria-label": signs[sign]!.name, onclick: () => pick(i) }, c, h("b", { lang: id }, signs[sign]!.letter)) };
  });
  const pick = (i: number) => {
    now = open = (i + order.length) % order.length;
    const sign = order[now]!;
    hand.face();
    hand.show(a.guide(sign));
    big.textContent = signs[sign]!.letter;
    name.textContent = named(sign);
    cards.forEach((c, k) => c.el.setAttribute("aria-pressed", String(k === now)));
    const like = a.confusedWith(sign).filter((c) => c.sign >= 0).slice(0, 3);
    often.replaceChildren(...(like.length ? [h("span", {}, "Easy to mix up with"), ...like.map((c) => h("button", { type: "button", lang: id, "aria-label": signs[c.sign]!.name, onclick: () => pick(order.indexOf(c.sign)) }, signs[c.sign]!.letter))] : [h("span", {}, "Rarely mixed up with another letter")]));
  };
  const paint = async () => {
    for (const { c, sign } of cards) {
      if (gone) return;
      await picture(c, a.guide(sign));
    }
  };
  let gone = false;
  const forget = onChoice((k) => k === "skin" && void paint());
  const columns = () => getComputedStyle(grid).gridTemplateColumns.split(" ").length;
  const deaf = listen((e) => {
    const side = dir === "rtl" ? -1 : 1;
    const step = { ArrowRight: side, ArrowLeft: -side, ArrowDown: columns(), ArrowUp: -columns() }[e.key];
    if (step) {
      if (now + step >= 0 && now + step < order.length) pick(now + step);
      if (grid.contains(document.activeElement)) cards[now]!.el.focus();
      return true;
    }
    const sign = a.split(typed(e, id === "ar") ?? "").steps[0]?.sign;
    if (sign === undefined) return false;
    return pick(order.indexOf(sign)), true;
  });
  const grid = h("div", { class: "alphabet", dir }, ...cards.map((c) => c.el));

  pick(open % order.length);
  void paint();
  const el = h(
    "div",
    { class: "screen fit two atlas" },
    h("div", { class: "col" }, h("h1", {}, `The ${a.name} sign alphabet`), grid, id === "en" && h("p", {}, "J and Z are drawn in the air. One picture cannot show a movement, so they are left out.")),
    h(
      "section",
      { class: "field star", "aria-label": "The chosen letter" },
      hand.el,
      h("div", { class: "say" }, big, name),
      h("div", { class: "under" }, often, h("div", { class: "acts" }, button("Front view", () => hand.face(), { icon: "turn", bare: true }), button("Practise it", () => {
        const sign = order[now]!;
        asked.steps = [{ sign, written: signs[sign]!.letter, gap: false }];
        location.hash = "spell";
      }, { go: true, icon: "hand" }))),
      h("p", { class: "tip" }, "Drag to turn it"),
    ),
  );
  return { el, leave: () => { gone = true; forget(); deaf(); hand.remove(); } };
}
