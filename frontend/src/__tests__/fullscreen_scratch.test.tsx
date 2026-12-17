import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { FullscreenScratchInteraction } from "../components/interactions/FullscreenScratchInteraction";

// jsdom has no PointerEvent, so clientX/clientY would be dropped without this.
if (typeof window.PointerEvent === "undefined") {
  (window as unknown as { PointerEvent: typeof MouseEvent }).PointerEvent = class extends MouseEvent {} as typeof MouseEvent;
}

describe("FullscreenScratchInteraction", () => {
  it("hides the letter until its area is scratched, then shows the glitter note", () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();
    render(<FullscreenScratchInteraction letter="Q" soundEnabled={false} onComplete={onComplete} />);
    expect(screen.queryByText("Q")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /start scratching/i }));
    const frost = screen.getByTestId("fs-frost");
    expect(screen.queryByText("Q")).toBeNull();

    // One small scratch in a corner shouldn't find it.
    fireEvent.pointerDown(frost, { clientX: 2, clientY: 2 });
    fireEvent.pointerUp(frost);
    expect(screen.queryByText("Q")).toBeNull();

    // Sweep the whole screen.
    fireEvent.pointerDown(frost, { clientX: 0, clientY: 0 });
    for (let y = 0; y <= window.innerHeight; y += 40) {
      fireEvent.pointerMove(frost, { clientX: 0, clientY: y });
      fireEvent.pointerMove(frost, { clientX: window.innerWidth, clientY: y });
    }
    expect(screen.getByText("Q")).toBeTruthy();
    expect(screen.getByText(/combine all the letters/i)).toBeTruthy();
    expect(onComplete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /got it/i }));
    expect(onComplete).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(7000));
    expect(onComplete).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
