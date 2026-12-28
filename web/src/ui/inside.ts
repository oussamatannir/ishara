/** How it works, in three views: watch it guess, look inside while it does, and see how it learned. */
import { alphabet } from "../core/alphabet";
import { deep } from "./deep";
import { choice, h } from "./dom";
import { learning } from "./learning";
import { live } from "./live";
import type { Screen } from "./route";
import type { Stage } from "./stage";

const VIEWS = { live, deep, learning };
type View = keyof typeof VIEWS;
let last: View = "live";

export function inside(stage: Stage): Screen {
  const place = h("div", { class: "view" });
  let leave = () => {};
  const open = (v: View) => {
    leave();
    stage.lend();
    last = v;
    const view = VIEWS[v](stage);
    leave = view.leave;
    place.replaceChildren(view.el);
  };
  const el = h(
    "div",
    { class: "screen fit works" },
    h("div", { class: "works-top" }, h("h1", {}, "How it works"), choice("View", [{ value: "live", text: "Watch it guess" }, { value: "deep", text: "Dive deeper" }, { value: "learning", text: "How it learned" }], last, open)),
    place,
  );
  open(last);
  return { el, leave: () => leave() };
}

/** Example hands go through the whole alphabet, so the screen is alive before the camera is on. */
export function parade(stage: Stage, every: () => number): void {
  const n = alphabet().signs.length;
  let [sign, since] = [Math.floor(Math.random() * n), performance.now()];
  stage.wanted = () => {
    if (performance.now() - since > every()) {
      sign = (sign + 7) % n;
      since = performance.now();
    }
    return sign;
  };
  void stage.startExample();
}
