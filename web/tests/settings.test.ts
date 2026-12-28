import { expect, it } from "vitest";
import { choose, onChoice, read, settings } from "../src/core/settings";

const start = { hold: 700, alphabet: "ar", skin: 1, swipe: true };

it("starts with sensible values when nothing, or nonsense, is stored", () => {
  for (const t of [null, "", "null", "{", "[]", '{"hold":9e9,"alphabet":"xx","skin":99,"swipe":"yes"}', '{"hold":-1,"skin":1.5}']) expect(read(t)).toEqual(start);
});
it("keeps valid values", () => {
  const mine = { hold: 2200, alphabet: "en", skin: 4, swipe: false };
  expect(read(JSON.stringify(mine))).toEqual(mine);
});
it("tells listeners once per real change", () => {
  const heard: string[] = [];
  const stop = onChoice((k) => heard.push(k));
  choose("hold", 1200);
  choose("hold", 1200);
  stop();
  choose("hold", 700);
  expect(heard).toEqual(["hold"]);
  expect(settings.hold).toBe(700);
});
