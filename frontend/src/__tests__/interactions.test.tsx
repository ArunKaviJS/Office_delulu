import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { InteractionStage } from "../components/interactions/InteractionStage";
import type { InteractionType } from "../types";

const CASES: Array<{ type: InteractionType; letter: string }> = [
  { type: "scratch_card", letter: "S" },
  { type: "envelope", letter: "E" },
  { type: "hidden_scene", letter: "N" },
  { type: "constellation", letter: "I" },
  { type: "wheel", letter: "O" },
  { type: "decrypt_doc", letter: "R" },
  { type: "gift_box", letter: "Q" },
  { type: "golden_door", letter: "A" },
];

describe("Eight Christmas Mystery Interactions", () => {
  it("completes each interaction via accessible button/keyboard actions without revealing full word", async () => {
    vi.useFakeTimers();
    for (const { type, letter } of CASES) {
      const onComplete = vi.fn();
      const { container, unmount } = render(
        <InteractionStage
          interactionType={type}
          letter={letter}
          soundEnabled={false}
          onComplete={onComplete}
        />
      );

      // Verify zero gift/location spoilers or full secret word in DOM
      const text = (container.textContent || "").toLowerCase();
      expect(text).not.toContain("seniorqa");
      expect(text).not.toContain("biryani");
      expect(text).not.toContain("voucher");
      expect(text).not.toContain("599");

      if (type === "scratch_card") {
        fireEvent.click(screen.getByRole("button", { name: /^Scratch & Reveal Card$/i }));
      } else if (type === "envelope") {
        fireEvent.click(screen.getByRole("button", { name: /^Break Wax Seal$/i }));
        fireEvent.click(screen.getByRole("button", { name: /^Pull Out Letter$/i }));
      } else if (type === "hidden_scene") {
        fireEvent.click(screen.getByRole("button", { name: /Examine the Glowing Brass Lantern/i }));
      } else if (type === "constellation") {
        for (let i = 1; i <= 6; i++) {
          fireEvent.click(screen.getByRole("button", { name: new RegExp(`Connect Star #${i}`, "i") }));
        }
      } else if (type === "wheel") {
        fireEvent.click(screen.getByRole("button", { name: /^Spin the Mystery Wheel$/i }));
        act(() => {
          vi.advanceTimersByTime(2300);
        });
      } else if (type === "decrypt_doc") {
        fireEvent.click(screen.getByRole("button", { name: /Decrypt/i }));
        act(() => {
          vi.advanceTimersByTime(800);
        });
      } else if (type === "gift_box") {
        fireEvent.click(screen.getByRole("button", { name: /^Untie Golden Ribbon$/i }));
        fireEvent.click(screen.getByRole("button", { name: /^Lift the Gift Lid$/i }));
      } else if (type === "golden_door") {
        fireEvent.click(screen.getByRole("button", { name: /Open Door/i }));
      }

      expect(onComplete).toHaveBeenCalledTimes(1);
      unmount();
    }
    vi.useRealTimers();
  });
});
