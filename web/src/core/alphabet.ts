/** Everything that differs between the two sign alphabets. The rest of the site does not know which one is in use. */
import arConfusions from "../../../results/confusions.json";
import arGuides from "../../../results/guides.json";
import arNetwork from "../../../results/network.json";
import enConfusions from "../../../results/english/confusions.json";
import enGuides from "../../../results/english/guides.json";
import enNetwork from "../../../results/english/network.json";
import { ENGLISH, SIGNS, splitEnglish, splitWord, type Sign, type Split } from "./letters";
import type { Tensor } from "./network";
import { settings } from "./settings";

export interface Alphabet {
  id: "ar" | "en";
  /** In a sentence: "the Arabic sign alphabet". */
  name: string;
  dir: "rtl" | "ltr";
  signs: readonly Sign[];
  /** Order in which people learn the letters. */
  order: readonly number[];
  split: (text: string) => Split;
  words: string[];
  placeholder: string;
  network: { file: string; tensors: Tensor[] };
  examples: () => Promise<Record<string, number[][]>>;
  guide: (sign: number) => number[];
  confusedWith: (sign: number) => { sign: number; share: number }[];
}

type Guides = Record<string, number[][]>;
type Confusions = Record<string, { seen_as: string; share: number }[]>;

function build(a: Omit<Alphabet, "guide" | "confusedWith">, guides: Guides, confusions: Confusions): Alphabet {
  const flat = a.signs.map((s) => guides[s.id]!.flat());
  return {
    ...a,
    guide: (sign) => flat[sign]!,
    confusedWith: (sign) => (confusions[a.signs[sign]!.id] ?? []).map((c) => ({ sign: a.signs.findIndex((s) => s.id === c.seen_as), share: c.share })),
  };
}

const ARABIC_ORDER = ["ا", "ب", "ت", "ث", "ج", "ح", "خ", "د", "ذ", "ر", "ز", "س", "ش", "ص", "ض", "ط", "ظ", "ع", "غ", "ف", "ق", "ك", "ل", "م", "ن", "ه", "و", "ي", "ة", "ئ", "ال", "لا"];

const ALL: Record<Alphabet["id"], Alphabet> = {
  ar: build(
    {
      id: "ar", name: "Arabic", dir: "rtl", signs: SIGNS, split: splitWord,
      order: ARABIC_ORDER.map((l) => SIGNS.findIndex((s) => s.letter === l)),
      words: ["سلام", "أمل", "بيروت", "قمر", "نور"], placeholder: "اكتب اسمك",
      network: { file: "ishara.bin", tensors: arNetwork.tensors },
      examples: async () => (await import("../../../results/examples.json")).default as Record<string, number[][]>,
    },
    arGuides as Guides, arConfusions as Confusions,
  ),
  en: build(
    {
      id: "en", name: "English", dir: "ltr", signs: ENGLISH, split: splitEnglish,
      order: ENGLISH.map((_, i) => i),
      words: ["hello", "Beirut", "moon", "light", "friend"], placeholder: "Type your name",
      network: { file: "english.bin", tensors: enNetwork.tensors },
      examples: async () => (await import("../../../results/english/examples.json")).default as Record<string, number[][]>,
    },
    enGuides as Guides, enConfusions as Confusions,
  ),
};

/** The alphabet in use now. */
export const alphabet = (): Alphabet => ALL[settings.alphabet];

/** The spoken name of a letter, or nothing where it is the letter itself, as in English. */
export const named = (sign: number): string => {
  const { name, letter } = alphabet().signs[sign]!;
  return name === letter ? "" : name;
};
