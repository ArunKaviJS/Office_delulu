/**
 * Vibration API wrapper (Android Chrome & friends). Silently no-ops on iOS /
 * desktop and when the user prefers reduced motion.
 */
export function haptic(pattern: number | readonly number[] = 12) {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  // Browsers block vibrate() until the user has interacted with the page
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  if (ua && !ua.hasBeenActive) return;
  try {
    navigator.vibrate(pattern as number | number[]);
  } catch {
    /* noop */
  }
}

export const HAPTIC = {
  tap: 10,
  bump: [18],
  success: [30, 40, 30, 40, 90],
  fail: [60, 30, 60],
} as const;

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}
