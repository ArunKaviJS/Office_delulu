/**
 * 8-BIT MODE — a hidden global theme unlocked by the Konami code
 * (↑ ↑ ↓ ↓ ← → ← → B A) or, on touch devices, by tapping the
 * "Private Festive Clue" badge 7 times. Persisted in localStorage.
 */
const KEY = "office-delulu:retro-mode";
export const RETRO_EVENT = "retro-mode-change";

export const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];

export function isRetro(): boolean {
  return typeof document !== "undefined" && document.documentElement.classList.contains("retro-mode");
}

export function setRetro(on: boolean) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("retro-mode", on);
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new CustomEvent(RETRO_EVENT, { detail: on }));
}

export function toggleRetro() {
  setRetro(!isRetro());
}

export function restoreRetro() {
  try {
    if (localStorage.getItem(KEY) === "1") document.documentElement.classList.add("retro-mode");
  } catch {
    /* noop */
  }
}

/** Streams keys through the Konami matcher; returns a cleanup fn. */
export function listenForKonami(onUnlock: () => void): () => void {
  let idx = 0;
  const handler = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    idx = k === KONAMI[idx] ? idx + 1 : k === KONAMI[0] ? 1 : 0;
    if (idx === KONAMI.length) {
      idx = 0;
      onUnlock();
    }
  };
  window.addEventListener("keydown", handler);
  return () => window.removeEventListener("keydown", handler);
}
