import type { Step } from "../core/letters";

/** One screen can hand a letter to the practice screen. */
export const asked: { steps: Step[] | null } = { steps: null };

export interface Screen {
  el: HTMLElement;
  leave: () => void;
}
