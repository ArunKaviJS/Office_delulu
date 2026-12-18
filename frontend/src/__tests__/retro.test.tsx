import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { RetroTerminalInteraction } from "../components/interactions/RetroTerminalInteraction";
import { listenForKonami, KONAMI } from "../utils/retroMode";
import { glyphAscii, glyphCells } from "../utils/pixelFont";

describe("Retro terminal", () => {
  it("decrypts the clue when the player finds the password", () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();
    render(<RetroTerminalInteraction letter="Q" soundEnabled={false} onComplete={onComplete} />);
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    const type = (cmd: string) => {
      const input = screen.getByLabelText(/Terminal command input/i);
      fireEvent.change(input, { target: { value: cmd } });
      fireEvent.keyDown(input, { key: "Enter" });
    };
    type("cat readme.txt");
    expect(screen.getByText(/three times/i)).toBeInTheDocument();
    type("decrypt clue.enc");
    type("wrong");
    expect(onComplete).not.toHaveBeenCalled();
    type("decrypt clue.enc");
    type("hohoho");
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/YOUR CLUE LETTER IS: Q/)).toBeInTheDocument();
    vi.useRealTimers();
  });
});

describe("Konami code", () => {
  it("fires only on the exact sequence", () => {
    const unlock = vi.fn();
    const stop = listenForKonami(unlock);
    ["ArrowUp", "x", ...KONAMI].forEach((key) => fireEvent.keyDown(window, { key }));
    expect(unlock).toHaveBeenCalledTimes(1);
    stop();
  });
});

describe("Pixel font", () => {
  it("has glyphs for every production letter", () => {
    for (const l of "SENIORQA") {
      expect(glyphCells(l).length).toBeGreaterThan(8);
      expect(glyphAscii(l).split("\n")).toHaveLength(7);
    }
  });
});
