/** Right end of the top bar: which alphabet, and a small panel with the other choices. */
import { choose, settings } from "../core/settings";
import { holdTime, skinTone, swipeSwitch } from "./controls";
import { choice, h, icon } from "./dom";

const KEYS: [string, string][] = [
  ["Any letter", "Type it, or look it up"],
  ["Backspace", "Delete, or one letter back"],
  ["Ctrl + Z", "Undo"],
  ["Left, right", "Move between letters"],
  ["Esc", "Turn the camera off"],
];

export function tools(): Node[] {
  const panel = h(
    "div",
    { id: "prefs", popover: "auto", class: "prefs", role: "dialog", "aria-label": "Settings" },
    h("h2", {}, "Settings"),
    holdTime("prefs-hold"),
    skinTone(),
    swipeSwitch(),
    h("h3", {}, "Keyboard"),
    h("dl", {}, ...KEYS.flatMap(([k, what]) => [h("dt", {}, k), h("dd", {}, what)])),
    h("p", {}, "Your choices stay on this device."),
  );
  return [
    choice("Sign alphabet", [{ value: "ar", text: "عربي", lang: "ar" }, { value: "en", text: "English" }], settings.alphabet, (v) => choose("alphabet", v)),
    h("button", { type: "button", class: "btn bare", popovertarget: "prefs", "aria-label": "Settings", title: "Settings" }, icon("prefs")),
    panel,
  ];
}
