import "./styles.css";
import { prepare } from "./core/engine";
import { onChoice } from "./core/settings";
import { inside } from "./ui/inside";
import { letters } from "./ui/letters";
import { tools } from "./ui/prefs";
import { results } from "./ui/results";
import type { Screen } from "./ui/route";
import { spell } from "./ui/spell";
import { Stage } from "./ui/stage";
import { write } from "./ui/write";

const SCREENS: Record<string, (stage: Stage) => Screen> = { spell, write, letters, inside, results };

const main = document.querySelector<HTMLElement>("#main")!;
const nav = document.querySelector<HTMLElement>("nav")!;
const mark = nav.querySelector<HTMLElement>(".slide")!;
const stage = new Stage();
let leave = () => {};

/** Moves the highlight in the menu under the current link. */
function slide(): void {
  const now = nav.querySelector<HTMLElement>("[aria-current]");
  if (!now) return;
  mark.style.width = `${now.offsetWidth}px`;
  mark.style.translate = `${now.offsetLeft}px 0`;
}

function show(first = false): void {
  const asked = location.hash.slice(1);
  if (asked === "main") return;
  const name = Object.hasOwn(SCREENS, asked) ? asked : "spell";
  const swap = () => {
    leave();
    stage.lend();
    const screen = SCREENS[name]!(stage);
    leave = screen.leave;
    main.replaceChildren(screen.el);
    nav.querySelectorAll("a").forEach((a) => {
      if (a.getAttribute("href") === `#${name}`) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    slide();
    scrollTo(0, 0);
    if (!first) main.focus({ preventScroll: true });
  };
  if (first || !document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) swap();
  else document.startViewTransition(swap).ready.catch(() => {}); // a quicker second click skips the animation
}

document.querySelector("#tools")!.append(...tools());
addEventListener("hashchange", () => show());
onChoice((what) => what === "alphabet" && show());
new ResizeObserver(slide).observe(nav);
addEventListener("keydown", (e) => {
  if (e.key === "Escape" && stage.running && !document.querySelector(":popover-open")) stage.stop();
});
// Leaving the page or switching tabs turns the camera off, so it is never on unseen.
document.addEventListener("visibilitychange", () => {
  if (document.hidden && stage.running) stage.stop();
});
show(true);
void document.fonts.ready.then(slide);
// Once the page itself is there, the camera's parts load quietly, so the camera opens at once later.
const quiet = () => setTimeout(prepare, 800);
if (document.readyState === "complete") quiet();
else addEventListener("load", quiet, { once: true });
