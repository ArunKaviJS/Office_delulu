import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { FinalPage } from "../pages/FinalPage";
import { api } from "../api";

describe("7-Star Restaurant FinalPage", () => {
  it("opens 7-star restaurant doors, dodges Non-Veg without upfront hint, shows Veg note, lifts food cover, and zooms editable letter", async () => {
    vi.useFakeTimers();

    vi.spyOn(api, "getFinal").mockResolvedValue({
      recipient_name: "Senior QA",
      title: "Chef's Final Surprise",
      message: "Your custom editable final surprise message appears right here!",
      revealed: false,
      revealed_at: null,
    });
    vi.spyOn(api, "revealFinal").mockResolvedValue({
      recipient_name: "Senior QA",
      title: "Chef's Final Surprise",
      message: "Your custom editable final surprise message appears right here!",
      revealed: true,
      revealed_at: "2026-12-11T12:00:00Z",
    });

    render(
      <MemoryRouter initialEntries={["/final/test-token-123"]}>
        <Routes>
          <Route path="/final/:token" element={<FinalPage />} />
        </Routes>
      </MemoryRouter>
    );

    await act(async () => {
      await Promise.resolve();
    });

    // Stage 1: Outside 7-star restaurant
    expect(screen.getByText(/VIP Reservation for Sathish Kumar/i)).toBeInTheDocument();
    expect(screen.getByText(/Welcome to The Taj Mahal Palace/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Enter the 7-Star Restaurant/i }));
    act(() => {
      vi.advanceTimersByTime(1200);
    });

    // Stage 2: Inside restaurant — Veg vs Non-Veg without upfront 404/spoiler hint
    expect(screen.getByText(/Good Evening — Veg or Non-Veg\?/i)).toBeInTheDocument();
    expect(screen.queryByText(/404/i)).not.toBeInTheDocument();

    const vegBtn = screen.getByRole("button", { name: /^🌿 Veg$/i });
    const nonVegBtn = screen.getByRole("button", { name: /^🍖 Non-Veg$/i });

    // Non-Veg dodges & does not open the table
    fireEvent.pointerEnter(nonVegBtn);
    fireEvent.click(nonVegBtn);
    expect(screen.queryByText(/Sorry for That/i)).not.toBeInTheDocument();

    // Stage 3: Click Veg -> "Sorry for That — You Have Chosen Veg!" + covered food
    fireEvent.click(vegBtn);
    expect(screen.getByText(/Sorry for That — You Have Chosen Veg!/i)).toBeInTheDocument();

    // Stage 4: Open Covered Food -> zoomed letter with editable text
    fireEvent.click(screen.getByRole("button", { name: /^Open Covered Food$/i }));
    await act(async () => {
      vi.advanceTimersByTime(800);
      await Promise.resolve();
    });

    expect(screen.getByText("Chef's Final Surprise")).toBeInTheDocument();
    expect(
      screen.getByText("Your custom editable final surprise message appears right here!")
    ).toBeInTheDocument();

    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("still starts at the 7-star restaurant entrance even if previously revealed", async () => {
    vi.spyOn(api, "getFinal").mockResolvedValue({
      recipient_name: "Senior QA",
      title: "Chef's Final Surprise",
      message: "Surprise text!",
      revealed: true,
      revealed_at: "2026-12-11T12:00:00Z",
    });

    render(
      <MemoryRouter initialEntries={["/final/test-token-123"]}>
        <Routes>
          <Route path="/final/:token" element={<FinalPage />} />
        </Routes>
      </MemoryRouter>
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByText(/Welcome to The Taj Mahal Palace/i)).toBeInTheDocument();
    expect(screen.queryByText("Surprise text!")).not.toBeInTheDocument();
    vi.restoreAllMocks();
  });
});
