import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { InteractionStage } from "../components/interactions/InteractionStage";
import type { InteractionType } from "../types";

const ALL: InteractionType[] = [
  "scratch_card",
  "envelope",
  "hidden_scene",
  "constellation",
  "wheel",
  "decrypt_doc",
  "gift_box",
  "golden_door",
  "retro_terminal",
  "pixel_snake",
  "ice_breaker",
  "jingle_memory",
];

// A distinctive marker so we can tell if the letter leaks into the DOM early
const LETTER = "Q";

function mount(type: InteractionType) {
  const onComplete = vi.fn();
  const utils = render(
    <InteractionStage interactionType={type} letter={LETTER} soundEnabled={false} onComplete={onComplete} />
  );
  return { onComplete, ...utils };
}

/** True if the letter is shown as its own text (not just inside a word). */
function letterVisible(container: HTMLElement) {
  return Array.from(container.querySelectorAll("*")).some(
    (el) => el.children.length === 0 && /(^|[\s:★])Q($|[\s★])/.test(el.textContent || "")
  );
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("No interaction reveals the letter before its task is done", () => {
  it.each(ALL)("%s: letter hidden, no spoilers, on first render", (type) => {
    vi.useFakeTimers();
    const { container, onComplete } = mount(type);
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    const text = (container.textContent || "").toLowerCase();
    expect(text).not.toContain("seniorqa");
    expect(text).not.toContain("biryani");
    expect(text).not.toContain("voucher");
    expect(letterVisible(container)).toBe(false);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it.each(["scratch_card", "retro_terminal", "pixel_snake", "ice_breaker", "jingle_memory"] as InteractionType[])(
    "%s: no skip button — clicking every button does not complete it",
    (type) => {
      vi.useFakeTimers();
      const { onComplete } = mount(type);
      act(() => {
        vi.advanceTimersByTime(3000);
      });
      for (const b of screen.queryAllByRole("button")) fireEvent.click(b);
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(onComplete).not.toHaveBeenCalled();
    }
  );

  it("decrypt_doc: decrypt is locked until all three keys are engaged", () => {
    vi.useFakeTimers();
    const { onComplete } = mount("decrypt_doc");
    const decrypt = screen.getByRole("button", { name: /Engage All Keys First/i });
    expect(decrypt).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Frost Key" }));
    fireEvent.click(screen.getByRole("button", { name: "Pine Lock" }));
    expect(screen.getByRole("button", { name: /Engage All Keys First \(2\/3\)/i })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Star Seal" }));
    fireEvent.click(screen.getByRole("button", { name: /^Decrypt Classified File$/i }));
    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("golden_door: door is locked until all three tumblers are turned", () => {
    const { onComplete } = mount("golden_door");
    expect(screen.getByRole("button", { name: /Turn All 3 Locks First/i })).toBeDisabled();
    for (let i = 1; i <= 3; i++) fireEvent.click(screen.getByRole("button", { name: `Turn golden tumbler ${i}` }));
    fireEvent.click(screen.getByRole("button", { name: /^Open Golden Door$/i }));
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

describe("Each interaction completes when the real task is done", () => {
  it("scratch_card: scratching the foil", () => {
    // jsdom canvas stub reports the foil as fully cleared after one scratch
    const { onComplete, container } = mount("scratch_card");
    const foil = screen.getByLabelText(/Scratchable gold foil surface/i);
    fireEvent.pointerDown(foil, { clientX: 50, clientY: 50 });
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(letterVisible(container)).toBe(true);
  });

  it("envelope: break seal, pull letter", () => {
    const { onComplete } = mount("envelope");
    fireEvent.click(screen.getByRole("button", { name: /^Break Wax Seal$/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Pull Out Letter$/i }));
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("hidden_scene: wrong spots don't count, the lantern does", () => {
    const { onComplete } = mount("hidden_scene");
    fireEvent.click(screen.getByRole("button", { name: /Pine Tree Topper/i }));
    expect(onComplete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Glowing Brass Lantern/i }));
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("constellation: all six stars in order", () => {
    const { onComplete } = mount("constellation");
    for (let i = 1; i <= 6; i++) {
      expect(onComplete).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: new RegExp(`Connect Star #${i}`, "i") }));
    }
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("wheel: spin and wait for it to land", () => {
    vi.useFakeTimers();
    const { onComplete } = mount("wheel");
    fireEvent.click(screen.getByRole("button", { name: /^Spin the Mystery Wheel$/i }));
    expect(onComplete).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(2300);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("gift_box: untie, lift", () => {
    const { onComplete } = mount("gift_box");
    fireEvent.click(screen.getByRole("button", { name: /^Untie Golden Ribbon$/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Lift the Gift Lid$/i }));
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("jingle_memory: repeat all three melodies", () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0); // every note = bell 1
    const { onComplete, container } = mount("jingle_memory");
    fireEvent.click(screen.getByRole("button", { name: /PRESS START/i }));
    for (const len of [3, 4, 5]) {
      act(() => {
        vi.advanceTimersByTime(4000);
      });
      for (let i = 0; i < len; i++) fireEvent.click(screen.getByRole("button", { name: /Bell 1/i }));
    }
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(letterVisible(container)).toBe(true);
  });
  // retro_terminal: played for real in retro.test.tsx
  // pixel_snake / ice_breaker: real-time canvas games, verified in the browser
});
