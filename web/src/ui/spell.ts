/** Main screen: pick a word, sign it letter by letter, finish. */
import { alphabet, named } from "../core/alphabet";
import { MAX_SIGNS, type Step } from "../core/letters";
import { Practice, type Mark } from "../core/practice";
import { settings } from "../core/settings";
import { holdTime } from "./controls";
import { button, h } from "./dom";
import { Hand } from "./hand";
import { listen } from "./keys";
import { asked, type Screen } from "./route";
import type { Stage } from "./stage";

/** The letters of the word. With `jump` each one is a button. */
function tiles(steps: Step[], marks: Mark[], jump?: (i: number) => void): HTMLElement {
  const { id, dir, signs } = alphabet();
  const SAY: Record<Mark, string> = { todo: "", now: ", now", done: ", done", skipped: ", skipped" };
  return h(
    "div",
    { class: "tiles", lang: id, dir, role: jump ? "group" : "img", "aria-label": steps.map((s) => (s.gap ? " " : "") + s.written).join("") },
    ...steps.map((s, i) => {
      const look = { class: s.gap ? "tile gap" : "tile", "data-mark": marks[i] };
      return jump ? h("button", { ...look, type: "button", "aria-label": signs[s.sign]!.name + SAY[marks[i]!], onclick: () => jump(i) }, s.written) : h("span", look, s.written);
    }),
  );
}

export function spell(stage: Stage): Screen {
  const a = alphabet();
  const { signs, id, dir } = a;
  const root = h("div");
  let word = "";
  let steps: Step[] = [];
  let timer = 0;
  let hand: Hand | null = null;
  let deaf = () => {};

  /** Every view starts by cleaning up the one before it. */
  const clean = () => {
    clearInterval(timer);
    hand?.remove();
    deaf();
    stage.lend();
  };

  function pick(): void {
    clean();
    const star = (hand = new Hand({ alive: true }));
    const letter = h("div", { class: "big-letter", lang: id, "aria-hidden": "true" });
    const row = h("div");
    const note = h("p", { class: "note", role: "status", id: "word-note" });
    const input = h("input", {
      class: "word", id: "word", dir, lang: id, autocomplete: "off", spellcheck: "false", maxlength: 40,
      placeholder: a.placeholder, "aria-describedby": "word-note", "aria-label": `Your word in ${a.name}`,
    });
    input.value = word;
    const go = h("button", { class: "btn go", type: "submit" }, "Start");
    let i = 0;

    const tick = () => {
      const now = a.split(input.value || a.words[0]!).steps;
      if (!now.length) return;
      i %= now.length;
      star.show(a.guide(now[i]!.sign));
      letter.textContent = now[i]!.written;
      row.replaceChildren(tiles(now, now.map((_, k) => (k === i ? "now" : "todo"))));
      i++;
    };
    const changed = () => {
      const { steps: now, skipped, moving, tooLong } = a.split(input.value);
      const latin = id === "ar" && skipped.some((c) => /[a-z]/i.test(c));
      note.textContent = latin
        ? "Type it in Arabic letters, or switch to English at the top."
        : moving.length
          ? `${moving.join(" and ")} ${moving.length > 1 ? "are" : "is"} drawn in the air, which one picture cannot show, so ${moving.length > 1 ? "they are" : "it is"} left out.`
          : tooLong
            ? `Only the first ${MAX_SIGNS} letters will be used.`
            : skipped.length
              ? `No sign here for ${skipped.join(" ")}, so it is left out.`
              : "";
      go.disabled = input.value.trim() !== "" && !now.length;
      // The hand answers at once with the letter that was just typed.
      i = Math.max(0, now.length - 1);
      clearInterval(timer);
      tick();
      timer = window.setInterval(tick, 1700);
    };
    const submit = (text: string) => {
      word = text.trim();
      steps = a.split(word).steps;
      sign();
    };
    root.replaceChildren(
      h(
        "div",
        { class: "screen fit pick" },
        h(
          "div",
          { class: "ask" },
          h("h1", {}, "Spell your name with your hand"),
          h("p", { class: "lead" }, `Learn the ${a.name} sign alphabet letter by letter. Ishara shows the sign, your camera checks it.`),
          h("form", { onsubmit: (e) => { e.preventDefault(); submit(input.value || a.words[0]!); } }, input, go),
          note,
          h("div", { class: "chips", lang: id, dir, role: "group", "aria-label": "Or try one of these words" }, ...a.words.map((w) => button(w, () => submit(w)))),
        ),
        h("div", { class: "field preview" }, star.el, letter, row),
      ),
    );
    input.addEventListener("input", changed);
    changed();
    i = 0;
    // Typing anywhere goes into the box.
    deaf = listen((e) => {
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) input.focus();
      return false;
    });
  }

  function sign(): void {
    clean();
    const p = new Practice(steps, () => settings.hold);
    const teacher = (hand = new Hand({ turn: true }));
    const top = h("div", { class: "row" });
    const letter = h("b", { lang: id });
    const name = h("span");
    const say = h("p", { role: "status" });
    const move = (go: () => void) => () => { go(); calm = 0; update(); ask(); };
    const back = button("Back", move(() => p.back()), { icon: "left", bare: true, key: "Backspace" });
    const skip = button("Skip", move(() => p.skip()), { icon: "right", key: "Right arrow" });
    const foot = h("div", { class: "foot" }, say, holdTime("sign-hold"), h("div", { class: "acts" }, back, skip));
    let calm = 0;
    let shownOther: number | null = null;

    const tell = (text: string, tone = "") => {
      if (say.textContent !== text) say.textContent = text;
      foot.dataset.tone = tone;
    };
    const ask = () => {
      const t = p.target;
      if (t) tell(stage.running ? `Copy the hand and hold it still for ${signs[t.sign]!.name}.` : "Turn on the camera, or watch the example first.");
    };
    const update = () => {
      const { marks, now, finished } = p.progress;
      if (finished) return done(marks);
      const t = p.target!;
      top.replaceChildren(tiles(steps, marks, (i) => move(() => p.jump(i))()));
      letter.textContent = t.written;
      name.textContent = named(t.sign);
      back.disabled = now === 0;
      teacher.show(a.guide(t.sign));
      stage.hold(0);
    };

    stage.wanted = () => p.target?.sign ?? steps[steps.length - 1]!.sign;
    stage.onState = ask;
    stage.onSwipe = () => p.progress.now > 0 && back.click();
    stage.onFrame = ({ at, hand: seen }) => {
      const wanted = p.target;
      if (!wanted) return;
      // The teaching hand is the same side as the hand in front of the camera.
      if (seen && teacher.mirror === seen.left) teacher.mirror = !seen.left;
      const r = p.see(seen?.odds ?? null, at);
      stage.hold(r.hold);
      if (r.hit) {
        stage.celebrate();
        calm = at + 1100;
        shownOther = null;
        tell(`Yes, that is ${signs[wanted.sign]!.name}.`, "right");
        update();
      } else if (r.hold > 0 && shownOther !== null) {
        // The right sign is being held now: the hint about the wrong one goes.
        shownOther = null;
        calm = 0;
        ask();
      } else if (r.other !== null) {
        if (shownOther !== r.other) tell(`That looks like ${signs[r.other]!.name} (\u2068${signs[r.other]!.letter}\u2069). Compare it with the hand ${matchMedia("(max-width: 860px)").matches ? "above" : "on the left"}.`, "wrong");
        shownOther = r.other;
        calm = at + 1600;
      } else if (at > calm) {
        shownOther = null;
        ask();
      }
    };

    root.replaceChildren(
      h(
        "div",
        { class: "screen fit sign" },
        h("div", { class: "bar-top" }, button("Change word", pick, { icon: "left" }), top),
        h(
          "div",
          { class: "pair" },
          h("section", { class: "field guide", "aria-label": "How to sign it" }, teacher.el, h("div", { class: "say" }, letter, name), h("p", { class: "tip" }, "Drag to turn it")),
          stage.el,
        ),
        foot,
      ),
    );
    deaf = listen((e) => {
      if (e.key === "Backspace" || e.key === "ArrowLeft") return back.click(), true;
      if (e.key === "ArrowRight") return skip.click(), true;
      if (e.key === "Enter" && !stage.running) return void stage.start(), true;
    });
    update();
    ask();
  }

  function done(marks: Mark[]): void {
    const right = marks.filter((m) => m === "done").length;
    const example = stage.state === "example";
    clean();
    const star = (hand = new Hand({ alive: true }));
    let i = 0;
    const tick = () => star.show(a.guide(steps[i++ % steps.length]!.sign));
    tick();
    timer = window.setInterval(tick, 1200);
    const all = right === steps.length;
    const again = button(example ? "Now try it yourself" : "Sign it again", sign, { go: true });
    const title = h("h1", { tabindex: "-1" }, example ? "That is how it goes" : all ? "You spelled it" : right ? "Good practice" : "Try it once more");
    root.replaceChildren(
      h(
        "div",
        { class: "screen fit" },
        h(
          "div",
          { class: "field done-card" },
          h(
            "div",
            { class: "copy" },
            title,
            tiles(steps, marks),
            h("p", {}, example ? `The example hand signed ${right} of ${steps.length} letters.` : `${right} of ${steps.length} letters signed.`),
            h("div", { class: "acts" }, again, button("Another word", () => { word = ""; pick(); })),
          ),
          star.el,
        ),
      ),
    );
    deaf = listen((e) => (e.key === "Enter" ? (again.click(), true) : false));
    title.focus();
  }

  if (asked.steps) {
    steps = asked.steps;
    asked.steps = null;
    sign();
  } else pick();
  return { el: root, leave: clean };
}
