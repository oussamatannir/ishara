/** The measured results, read from the files the training run saved. No number is typed in by hand. */
import { alphabet } from "../core/alphabet";
import ablation from "../../../results/ablation.json";
import arFinal from "../../../results/final.json";
import arValidation from "../../../results/validation.json";
import enFinal from "../../../results/english/final.json";
import enValidation from "../../../results/english/validation.json";
import { h } from "./dom";
import type { Screen } from "./route";

interface Spread { mean: number; sd: number }
interface Row { name: string; what: string; own: Spread; other: Spread; chosen: boolean }
type Part = "test" | "val";
interface Own {
  baselines: Record<string, Record<Part, { accuracy: number }>>;
  networks: Record<string, Record<Part, { accuracy: Spread }>>;
}
interface Final {
  baselines: Record<string, { accuracy: number }>;
  networks: Record<string, { accuracy: Spread }>;
  per_letter: Record<string, { photos: number; accuracy: number }>;
  most_confused: { sign: string; seen_as: string; times: number }[];
}

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

const NAMES: Record<string, [string, string]> = {
  "nearest neighbour": ["Nearest neighbour", "Compares points with known hands"],
  "logistic regression": ["Logistic regression", "The simplest trained model"],
  points: ["Points network", "Reads the 21 points"],
  photo: ["Photo network", "Reads the picture of the hand"],
  joint: ["Joint network", "Reads both"],
};

/** The words that differ between the two alphabets. */
const TEXT = {
  ar: {
    part: "test" as Part,
    own: "Own photo set, new scenes",
    other: "Second photo set, new people",
    title: "Five ways to read a hand",
    claim: (own: number, other: number, photos: number): [string, string] => [
      `On people and rooms it had never seen, it read ${other} of 100 photos right`,
      `That is the hard test: ${photos.toLocaleString("en")} photos of more than 200 people from a second photo set, used once, after every choice was made. On new scenes from its own photo set it reads ${own} of 100.`,
    ],
  },
  en: {
    part: "val" as Part,
    own: "Photos used to choose",
    other: "Final test, new people",
    title: "Three ways to read a hand",
    claim: (own: number, other: number, photos: number): [string, string] => [
      `For English, it read ${other} of 100 photos of new people right`,
      `${photos.toLocaleString("en")} photos of three people the network never saw, from a separate photo set, used once at the end. On the photos that helped to choose the best version it reads ${own} of 100. The English alphabet has fewer people in its test than the Arabic one, so read this number with more care.`,
    ],
  },
};

function rows(own: Own, final: Final, part: Part): Row[] {
  const row = (k: string, a: Spread, b: Spread): Row => ({ name: NAMES[k]![0], what: NAMES[k]![1], own: a, other: b, chosen: k === "points" });
  return [
    ...Object.entries(own.baselines).map(([k, v]) => row(k, { mean: v[part].accuracy, sd: 0 }, { mean: final.baselines[k]!.accuracy, sd: 0 })),
    ...Object.entries(own.networks).map(([k, v]) => row(k, v[part].accuracy, final.networks[k]!.accuracy)),
  ];
}

const cell = ({ mean, sd }: Spread) =>
  h("td", {}, h("div", { class: "meter" }, h("i", { style: `width:${mean * 100}%` })), h("span", {}, pct(mean), sd ? h("small", {}, ` ± ${(sd * 100).toFixed(1)}`) : null));

const link = (text: string, href: string) => h("a", { href, target: "_blank", rel: "noopener noreferrer" }, text);

function credits(): HTMLElement {
  return h(
    "section",
    { class: "credits" },
    h("h2", {}, "Credits"),
    h(
      "dl",
      {},
      h("dt", {}, "Made by"), h("dd", {}, "Oussama Tannir, ", link("github.com/oussamatannir", "https://github.com/oussamatannir")),
      h("dt", {}, "Arabic photos"), h("dd", {}, link("ArSL21L", "https://data.mendeley.com/datasets/8hrn3bvdvk/1"), " (CC BY 4.0) for training. AASL for the final test only."),
      h("dt", {}, "English photos"), h("dd", {}, "ASL Now (MIT) and ", link("Cabana, 2025", "https://data.mendeley.com/datasets/jdyksv2jhh/1"), " (CC BY 4.0) for training. Rasband (CC0) to choose. ", link("SignAlphaSet", "https://data.mendeley.com/datasets/8fmvr9m98w/3"), " (CC BY 4.0) for the final test only."),
      h("dt", {}, "Hand points"), h("dd", {}, "Google MediaPipe (Apache 2.0)."),
      h("dt", {}, "3D hand"), h("dd", {}, "Hand and skin from MakeHuman (CC0), smoothed and posed for this site. Drawn with three.js (MIT)."),
      h("dt", {}, "Lettering"), h("dd", {}, "Familjen Grotesk, Instrument Sans and IBM Plex Sans Arabic (SIL Open Font License)."),
      h("dt", {}, "Licences"), h("dd", {}, link("All licence texts", "licences.txt")),
    ),
    h("p", {}, "No photo from any set is shown or stored here."),
  );
}

export function results(): Screen {
  const { id, signs, name } = alphabet();
  const text = TEXT[id];
  const final = (id === "ar" ? arFinal : enFinal) as unknown as Final;
  const all = rows((id === "ar" ? arValidation : enValidation) as unknown as Own, final, text.part);
  const ours = all.find((r) => r.chosen)!;
  const letter = (of: string) => h("b", { lang: id }, signs.find((s) => s.id === of)!.letter);
  const scores = Object.entries(final.per_letter).sort((a, b) => b[1].accuracy - a[1].accuracy);
  const photos = scores.reduce((n, [, v]) => n + v.photos, 0);
  const [title, about] = text.claim(Math.round(ours.own.mean * 100), Math.round(ours.other.mean * 100), photos);
  const helped = Object.entries(ablation as unknown as Record<string, { accuracy: Spread }>);

  const el = h(
    "div",
    { class: "screen results" },
    h("section", { class: "claim" }, h("h1", {}, title), h("p", {}, about)),
    h(
      "section",
      {},
      h("h2", {}, text.title),
      h("p", {}, "Photos where no hand was found count as wrong. Networks were trained three times; ± is the spread between runs."),
      h(
        "table",
        {},
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Model"), h("th", { scope: "col" }, text.own), h("th", { scope: "col" }, text.other))),
        h("tbody", {}, ...all.map((r) => h("tr", { class: r.chosen ? "chosen" : undefined }, h("th", { scope: "row" }, r.name, h("small", {}, r.chosen ? `${r.what}. Used on this site` : r.what)), cell(r.own), cell(r.other)))),
      ),
    ),
    h(
      "section",
      {},
      h("h2", {}, "Which letters work, and which do not"),
      h("p", {}, "Share of photos read right in the final test, best to worst."),
      h("ol", { class: "scores" }, ...scores.map(([k, v]) => h("li", { style: `--v:${v.accuracy}`, class: v.accuracy < 0.55 ? "low" : undefined }, letter(k), h("span", {}, `${Math.round(v.accuracy * 100)}%`)))),
      id === "ar" && final.per_letter.waw!.accuracy < 0.5 && h("p", {}, "The weak one is ", letter("waw"), ". The second photo set turns the hand down for it, while our training photos keep it upright. Copy the hand shown on this site and it is read well."),
      id === "en" && final.per_letter.X!.accuracy < 0.5 && h("p", {}, "Most of the misses come from how the letters were shown. The test people sign ", letter("D"), " from the front with closed fingers and ", letter("X"), " from the side with a round thumb; our training photos do it the other way round. Closed fists that differ only in where the thumb sits, such as ", letter("M"), " and ", letter("S"), ", are hard for 21 points."),
      h("h3", {}, "Mixed up most often"),
      h("ul", { class: "mixed" }, ...final.most_confused.slice(0, 5).map((m) => h("li", {}, letter(m.sign), " read as ", letter(m.seen_as), h("span", {}, `${m.times} times`)))),
    ),
    id === "ar" &&
      h(
        "section",
        {},
        h("h2", {}, "What made a difference"),
        h("p", {}, "The points network, trained again with one thing changed. Tested on its own photo set."),
        h("ul", { class: "helped" }, ...helped.map(([k, v]) => h("li", {}, h("span", {}, k[0]!.toUpperCase() + k.slice(1)), h("div", { class: "meter" }, h("i", { style: `width:${v.accuracy.mean * 100}%` })), h("b", {}, pct(v.accuracy.mean))))),
        h("p", {}, "The careless split puts photos taken seconds apart on both sides of the test. It looks better without the network being any better, which is why we do not use it."),
      ),
    h(
      "section",
      {},
      h("h2", {}, "What it is not"),
      h("p", {}, `Ishara reads single ${name} letters, not words or sentences, and it is a practice aid, not an interpreter. Sign alphabets differ between countries. It has not been reviewed by a deaf signer yet, and that is the most useful next step.`),
    ),
    credits(),
  );
  return { el, leave: () => {} };
}
