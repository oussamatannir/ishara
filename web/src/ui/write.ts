/** Sign any letters and they become text. The keyboard works too. */
import { alphabet, named } from "../core/alphabet";
import { best } from "../core/engine";
import { Hold } from "../core/hold";
import { SURE } from "../core/practice";
import { settings } from "../core/settings";
import { holdTime } from "./controls";
import { button, h, toast } from "./dom";
import { Hand } from "./hand";
import { listen, typed } from "./keys";
import type { Screen } from "./route";
import type { Stage } from "./stage";

/** Kept while the page is open, so looking at another screen does not lose the text. */
const kept: Record<string, string[]> = {};

export function write(stage: Stage): Screen {
  const a = alphabet();
  const { signs, id, dir } = a;
  let text = kept[id] ?? [];
  const past: string[][] = [];
  const hold = new Hold(() => settings.hold);

  const paper = h("div", { class: "paper", lang: id, dir, role: "textbox", "aria-readonly": "true", "aria-label": "Your text", tabindex: "0" });
  const said = h("p", { class: "unseen", role: "status" });
  const hint = h("p", { class: "hint" }, "Sign or type. For the same letter twice, lower your hand in between.");

  const show = () => {
    paper.textContent = text.join("");
    hint.hidden = text.length > 0;
    for (const b of [del, clear, read, copy]) b.disabled = !text.length;
    undo.disabled = !past.length;
    paper.scrollTop = paper.scrollHeight;
  };
  const change = (next: string[]) => {
    past.push(text);
    if (past.length > 200) past.shift();
    text = kept[id] = next;
    show();
  };
  const back = () => text.length && change(text.slice(0, -1));
  const add = (letter: string, sign: number) => {
    change([...text, letter]);
    paper.classList.remove("hit");
    void paper.offsetWidth;
    paper.classList.add("hit");
    if (sign >= 0) look(sign);
  };
  const takeBack = () => {
    const before = past.pop();
    if (before) text = kept[id] = before;
    show();
  };

  const space = button("Space", () => text.length && text[text.length - 1] !== " " && change([...text, " "]), { icon: "space" });
  const del = button("Delete", back, { icon: "delete", key: "Backspace" });
  const undo = button("Undo", takeBack, { icon: "undo", bare: true, key: "Ctrl + Z" });
  const copy = button("Copy", () => void navigator.clipboard.writeText(text.join("")).then(() => toast("Copied."), () => toast("The browser did not allow copying.")), { icon: "copy", bare: true });
  const read = button("Read aloud", () => {
    // Only voices that live on this device: others send the text to a server.
    const voice = speechSynthesis.getVoices().find((v) => v.localService && v.lang.startsWith(id));
    if (!voice) return toast(`This device has no ${a.name} voice installed.`);
    const u = new SpeechSynthesisUtterance(text.join(""));
    u.voice = voice;
    u.lang = voice.lang;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }, { icon: "sound", bare: true });
  read.hidden = !("speechSynthesis" in window);
  const clear = button("Clear all", () => { change([]); toast("Cleared.", { label: "Undo", run: takeBack }); }, { icon: "clear", bare: true });

  // The guide: pick a letter, see its sign.
  const hand = new Hand({ turn: true });
  const big = h("b", { lang: id });
  const name = h("span");
  const chips = a.order.map((sign) => h("button", { type: "button", lang: id, "aria-label": `Show ${signs[sign]!.name}`, onclick: () => look(sign) }, signs[sign]!.letter));
  const look = (sign: number) => {
    hand.show(a.guide(sign));
    big.textContent = signs[sign]!.letter;
    name.textContent = named(sign);
    a.order.forEach((s, i) => chips[i]!.setAttribute("aria-pressed", String(s === sign)));
  };
  look(a.order[0]!);

  const sample = a.split(a.words[0]!).steps.map((s) => s.sign);
  let step = 0;
  stage.wanted = () => sample[step % sample.length]!;
  stage.onState = () => { step = 0; hold.reset(); };
  stage.onSwipe = () => {
    if (!text.length) return;
    back();
    hold.reset();
    toast("Deleted with a swipe.", { label: "Undo", run: takeBack });
  };
  stage.onFrame = ({ at, hand: seen }) => {
    const top = seen ? best(seen.odds, 1)[0]! : null;
    const r = hold.push(top && top.odds >= SURE ? String(top.sign) : null, at);
    stage.hold(r.done || r.progress === 1 ? 0 : r.progress);
    if (!r.done) return;
    const s = signs[Number(r.label)]!;
    stage.celebrate();
    add(s.letter, Number(r.label));
    said.textContent = `Added ${s.name}.`;
    if (stage.state === "example" && ++step === sample.length) stage.stop();
  };

  const deaf = listen((e) => {
    if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ") return takeBack(), true;
    if (e.key === "Backspace") return back(), true;
    if (e.key === " ") return space.click(), true;
    const letter = typed(e, id === "ar");
    if (!letter) return false;
    const steps = a.split(letter).steps;
    return add(letter, steps[0]?.sign ?? -1), true;
  });

  show();
  const el = h(
    "div",
    { class: "screen fit two write" },
    h(
      "div",
      { class: "col" },
      h("h1", {}, "Write with your hand"),
      h("div", { class: "sheet" }, paper, hint, h("div", { class: "keys" }, space, del, undo, h("i"), copy, read, clear)),
      h("section", { class: "helper", "aria-label": "Letter guide" }, h("div", { class: "field" }, hand.el, h("div", { class: "say" }, big, name)), h("div", { class: "chart", dir }, ...chips)),
      said,
    ),
    h("div", { class: "col" }, stage.el, holdTime("write-hold")),
  );
  return { el, leave: () => { deaf(); hand.remove(); window.speechSynthesis?.cancel(); } };
}
