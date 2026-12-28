/** The few choices a person can make. They are kept on this device only. */
export interface Settings {
  /** How long a sign must be held, in milliseconds. */
  hold: number;
  alphabet: "ar" | "en";
  /** Index in SKINS. */
  skin: number;
  /** Swiping the hand sideways deletes. */
  swipe: boolean;
}

export const HOLD = { least: 300, most: 3000, step: 100 };
export const SKINS = ["#f0c3a0", "#d79a72", "#b0714a", "#7b4a30", "#4c2d1f"];
const START: Settings = { hold: 700, alphabet: "ar", skin: 1, swipe: true };
const KEY = "ishara";

/** Whatever is stored may be old or broken, so every value is checked. */
export function read(text: string | null): Settings {
  let v: Partial<Settings> = {};
  try {
    v = (JSON.parse(text ?? "{}") ?? {}) as Partial<Settings>;
  } catch {
    // Not ours or damaged: start fresh.
  }
  return {
    hold: typeof v.hold === "number" && v.hold >= HOLD.least && v.hold <= HOLD.most ? v.hold : START.hold,
    alphabet: v.alphabet === "en" ? "en" : START.alphabet,
    skin: Number.isInteger(v.skin) && SKINS[v.skin!] ? v.skin! : START.skin,
    swipe: typeof v.swipe === "boolean" ? v.swipe : START.swipe,
  };
}

function stored(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export const settings: Settings = read(stored());
const listeners = new Set<(changed: keyof Settings) => void>();

export function choose<K extends keyof Settings>(key: K, value: Settings[K]): void {
  if (settings[key] === value) return;
  settings[key] = value;
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private windows may refuse. The choice still holds until the page closes.
  }
  for (const l of listeners) l(key);
}

/** Returns a function that stops listening. */
export function onChoice(listener: (changed: keyof Settings) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
