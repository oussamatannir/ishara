/** Tiny helpers. Text always goes in as text, never as HTML, so typed words cannot become code. */
type Child = Node | string | null | false;
type Props = Record<string, string | number | boolean | ((e: Event) => void) | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (typeof v === "function") e.addEventListener(k.slice(2), v);
    // Set through the style object: the site's security rules refuse style text in the page.
    else if (k === "style") e.style.cssText = String(v);
    else e.setAttribute(k, v === true ? "" : String(v));
  }
  e.append(...children.filter((c): c is Node | string => c !== null && c !== false));
  return e;
}

export function icon(name: string, cls = ""): SVGSVGElement {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("aria-hidden", "true");
  if (cls) s.setAttribute("class", cls);
  const u = document.createElementNS("http://www.w3.org/2000/svg", "use");
  u.setAttribute("href", `#i-${name}`);
  s.append(u);
  return s;
}

interface Look {
  /** The one main action of a screen. */
  go?: boolean;
  icon?: string;
  cls?: string;
  /** Shown as an icon only. The label is still read out. */
  bare?: boolean;
  /** The keyboard key that does the same. */
  key?: string;
}

export function button(label: string, onclick: () => void, opts: Look = {}): HTMLButtonElement {
  const { go, cls = "", bare, key } = opts;
  return h(
    "button",
    { type: "button", class: `btn${go ? " go" : ""}${bare ? " bare" : ""} ${cls}`.trim(), onclick, "aria-label": bare ? label : undefined, title: bare || key ? label + (key ? ` (${key})` : "") : undefined },
    opts.icon ? icon(opts.icon) : null,
    bare ? null : h("span", {}, label),
  );
}

/** A row of choices where exactly one is on. */
export function choice<T extends string | number>(label: string, options: { value: T; text: string; lang?: string }[], now: T, pick: (v: T) => void): HTMLElement {
  const buttons = options.map((o) =>
    h("button", { type: "button", lang: o.lang, "aria-pressed": String(o.value === now), onclick: () => {
      buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(options[i]!.value === o.value)));
      pick(o.value);
    } }, o.text),
  );
  return h("div", { class: "choice", role: "group", "aria-label": label }, ...buttons);
}

let toastTimer = 0;

/** A short message at the bottom that goes away by itself, with at most one action. */
export function toast(text: Child, action?: { label: string; run: () => void }): void {
  const box = document.querySelector<HTMLElement>("#toast")!;
  const hide = () => box.classList.remove("on");
  box.replaceChildren(h("span", {}, text), ...(action ? [h("button", { type: "button", onclick: () => { hide(); action.run(); } }, action.label)] : []));
  box.classList.remove("on");
  void box.offsetWidth;
  box.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(hide, action ? 7000 : 3200); // a button needs time to be reached
}
