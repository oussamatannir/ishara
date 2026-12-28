/** Keyboard shortcuts. Only the screen in front listens, and typing in a field is left alone. */
type Handler = (e: KeyboardEvent) => boolean | void;

let handler: Handler | null = null;

/** The screen's own keys. Return true when a key was used. Call the result to stop listening. */
export function listen(h: Handler): () => void {
  handler = h;
  return () => {
    if (handler === h) handler = null;
  };
}

addEventListener("keydown", (e) => {
  const t = e.target;
  if (e.defaultPrevented || e.altKey || e.isComposing) return;
  if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) return;
  // Space and Enter press the button that has the focus.
  if ((e.key === " " || e.key === "Enter") && t instanceof Element && t.closest("button, a, summary")) return;
  if (handler?.(e)) e.preventDefault();
});

/** Where the Arabic letters sit on a standard Arabic keyboard, so they can be typed without changing the keyboard first. */
const ARABIC_KEYS: Record<string, string> = {
  KeyQ: "ض", KeyW: "ص", KeyE: "ث", KeyR: "ق", KeyT: "ف", KeyY: "غ", KeyU: "ع", KeyI: "ه", KeyO: "خ", KeyP: "ح", BracketLeft: "ج", BracketRight: "د",
  KeyA: "ش", KeyS: "س", KeyD: "ي", KeyF: "ب", KeyG: "ل", KeyH: "ا", KeyJ: "ت", KeyK: "ن", KeyL: "م", Semicolon: "ك", Quote: "ط",
  Backquote: "ذ", KeyZ: "ئ", KeyC: "و", KeyV: "ر", KeyB: "لا", KeyM: "ة", Comma: "و", Period: "ز", Slash: "ظ",
};

/** The letter a key stands for in the chosen alphabet, as text, or null. */
export function typed(e: KeyboardEvent, arabic: boolean): string | null {
  if (e.ctrlKey || e.metaKey || e.key.length > 2) return null;
  if (!arabic) return /^[a-z]$/i.test(e.key) ? e.key : null;
  return /[\u0621-\u064A]/.test(e.key) ? e.key : (ARABIC_KEYS[e.code] ?? null);
}
