export interface Sign {
  id: string;
  letter: string;
  name: string;
}

/** The 32 signs in the order the network was trained on (`ml/ishara_ml/labels.py`), each with its Arabic letter. */
export const SIGNS = [
  { id: "ain", letter: "ع", name: "Ayn" },
  { id: "al", letter: "ال", name: "Al" },
  { id: "aleff", letter: "ا", name: "Alif" },
  { id: "bb", letter: "ب", name: "Ba" },
  { id: "dal", letter: "د", name: "Dal" },
  { id: "dha", letter: "ظ", name: "Zah" },
  { id: "dhad", letter: "ض", name: "Dad" },
  { id: "fa", letter: "ف", name: "Fa" },
  { id: "gaaf", letter: "ق", name: "Qaf" },
  { id: "ghain", letter: "غ", name: "Ghayn" },
  { id: "ha", letter: "ه", name: "Ha" },
  { id: "haa", letter: "ح", name: "Hha" },
  { id: "jeem", letter: "ج", name: "Jeem" },
  { id: "kaaf", letter: "ك", name: "Kaf" },
  { id: "khaa", letter: "خ", name: "Kha" },
  { id: "la", letter: "لا", name: "Lam-alif" },
  { id: "laam", letter: "ل", name: "Lam" },
  { id: "meem", letter: "م", name: "Meem" },
  { id: "nun", letter: "ن", name: "Noon" },
  { id: "ra", letter: "ر", name: "Ra" },
  { id: "saad", letter: "ص", name: "Sad" },
  { id: "seen", letter: "س", name: "Seen" },
  { id: "sheen", letter: "ش", name: "Sheen" },
  { id: "ta", letter: "ت", name: "Ta" },
  { id: "taa", letter: "ط", name: "Tah" },
  { id: "thaa", letter: "ث", name: "Tha" },
  { id: "thal", letter: "ذ", name: "Thal" },
  { id: "toot", letter: "ة", name: "Ta marbuta" },
  { id: "waw", letter: "و", name: "Waw" },
  { id: "ya", letter: "ئ", name: "Ya with hamza" },
  { id: "yaa", letter: "ي", name: "Ya" },
  { id: "zay", letter: "ز", name: "Zay" },
] as const satisfies readonly Sign[];

const BY_LETTER = new Map<string, number>(SIGNS.map((s, i) => [s.letter, i]));

/** Letters with no sign of their own in the data, and the sign people use for their shape. */
const SAME_SHAPE: Record<string, string> = { أ: "ا", إ: "ا", آ: "ا", ٱ: "ا", ؤ: "و", ى: "ي", ک: "ك", ی: "ي" };

/** Vowel marks and the stretching line: written, never signed. */
const MARKS = /[\u064B-\u065F\u0670\u0640\u200C-\u200F]/g;

export const MAX_SIGNS = 12;

export interface Step {
  /** Index in SIGNS. */
  sign: number;
  /** The letter as the person typed it. */
  written: string;
  /** True when a new word starts here. */
  gap: boolean;
}

export interface Split {
  steps: Step[];
  /** Characters that have no sign here, each listed once. */
  skipped: string[];
  /** Letters whose sign is a movement, which a single picture cannot show. */
  moving: string[];
  tooLong: boolean;
}

/** Turn typed text into the signs to make, one by one. */
export function splitWord(text: string): Split {
  const chars = [...text.normalize("NFC").replace(MARKS, "")];
  const steps: Step[] = [];
  const skipped = new Set<string>();
  let gap = false;
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i]!;
    if (/\s/.test(c)) {
      gap = steps.length > 0;
      continue;
    }
    const next = chars[i + 1] ?? "";
    let written = c;
    let sign = BY_LETTER.get(SAME_SHAPE[c] ?? c);
    if (c === "ل" && (SAME_SHAPE[next] ?? next) === "ا") {
      written = c + next;
      sign = BY_LETTER.get("لا");
      i++;
    }
    if (sign === undefined) {
      skipped.add(c);
      continue;
    }
    steps.push({ sign, written, gap });
    gap = false;
  }
  return { steps: steps.slice(0, MAX_SIGNS), skipped: [...skipped], moving: [], tooLong: steps.length > MAX_SIGNS };
}

/** The 24 English signs that stand still, in the order of `ml/ishara_ml/english.py`. J and Z are drawn in the air. */
export const ENGLISH: readonly Sign[] = [..."ABCDEFGHIKLMNOPQRSTUVWXY"].map((c) => ({ id: c, letter: c, name: c }));

export function splitEnglish(text: string): Split {
  const steps: Step[] = [];
  const [skipped, moving] = [new Set<string>(), new Set<string>()];
  let gap = false;
  // é is e with a mark: the mark is dropped, the letter stays.
  for (const c of text.normalize("NFD").replace(/[\u0300-\u036F]/g, "").toUpperCase()) {
    if (/\s/.test(c)) {
      gap = steps.length > 0;
      continue;
    }
    const sign = ENGLISH.findIndex((s) => s.letter === c);
    if (sign < 0) {
      (c === "J" || c === "Z" ? moving : skipped).add(c);
      continue;
    }
    steps.push({ sign, written: c, gap });
    gap = false;
  }
  return { steps: steps.slice(0, MAX_SIGNS), skipped: [...skipped], moving: [...moving], tooLong: steps.length > MAX_SIGNS };
}
