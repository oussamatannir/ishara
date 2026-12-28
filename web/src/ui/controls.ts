/** Controls for the saved choices, used in more than one place. All copies stay in step. */
import { choose, HOLD, onChoice, settings, SKINS } from "../core/settings";
import { h } from "./dom";

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const pace = (ms: number) => (ms < 600 ? "Quick" : ms <= 1000 ? "Normal" : ms <= 1800 ? "Relaxed" : "Slow");

/** How long a sign must be held before it counts. */
export function holdTime(id: string): HTMLElement {
  const input = h("input", { type: "range", id, min: HOLD.least, max: HOLD.most, step: HOLD.step, value: settings.hold });
  const out = h("output", { for: id });
  const show = () => {
    input.value = String(settings.hold);
    input.style.setProperty("--at", `${((settings.hold - HOLD.least) / (HOLD.most - HOLD.least)) * 100}%`);
    out.textContent = `${seconds(settings.hold)}, ${pace(settings.hold).toLowerCase()}`;
    input.setAttribute("aria-valuetext", out.textContent);
  };
  input.addEventListener("input", () => choose("hold", Number(input.value)));
  const stop = onChoice((k) => {
    if (k !== "hold") return;
    if (input.isConnected || !seen) show();
    else stop();
  });
  let seen = false;
  requestAnimationFrame(() => (seen = true));
  show();
  return h("div", { class: "hold-time" }, h("label", { for: id }, "Hold each sign for"), input, out);
}

export function skinTone(): HTMLElement {
  const names = ["Light", "Medium light", "Medium", "Medium dark", "Dark"];
  return h(
    "fieldset",
    { class: "skins" },
    h("legend", {}, "Teaching hand"),
    ...SKINS.map((c, i) =>
      h("label", { title: names[i]! }, h("input", { type: "radio", name: "skin", value: i, checked: i === settings.skin, "aria-label": names[i]!, onchange: () => choose("skin", i) }), h("i", { style: `background:${c}` })),
    ),
  );
}

export function swipeSwitch(): HTMLElement {
  const box = h("input", { type: "checkbox", role: "switch", checked: settings.swipe, onchange: () => choose("swipe", box.checked) });
  return h("label", { class: "switch" }, h("span", {}, "Swipe your hand sideways to delete"), box);
}
