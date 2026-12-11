import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { FinalPage } from "../pages/FinalPage";
import { api } from "../api";

describe("7-Star Restaurant FinalPage", () => {
  it("runs door -> Veg/Non-Veg prank -> covered food -> 5..0 countdown -> movement-only torchlight finale", async () => {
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

    // Stage 1: Outside 7-star restaurant -> Open the Door
    expect(screen.getByText(/VIP Reservation for Sathish Kumar/i)).toBeInTheDocument();
    expect(screen.getByText(/Welcome to The Taj Mahal Palace/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Open the Door$/i }));
    act(() => {
      vi.advanceTimersByTime(1200);
    });

    // Stage 2: Inside restaurant — Veg vs Non-Veg without upfront 404/spoiler hint
    expect(screen.getByText(/Good Evening — Veg or Non-Veg\?/i)).toBeInTheDocument();
    expect(screen.queryByText(/404/i)).not.toBeInTheDocument();

    const vegBtn = screen.getByRole("button", { name: /^🌿 Veg$/i });
    const nonVegBtn = screen.getByRole("button", { name: /^🍖 Non-Veg$/i });

    fireEvent.pointerEnter(nonVegBtn);
    fireEvent.click(nonVegBtn);
    expect(screen.queryByText(/Sorry for That/i)).not.toBeInTheDocument();

    // Stage 3: Click Veg -> "Sorry for That — You Have Chosen Veg!" + covered food
    fireEvent.click(vegBtn);
    expect(screen.getByText(/Sorry for That — You Have Chosen Veg!/i)).toBeInTheDocument();

    // Stage 4: Open Covered Food -> Countdown 5..0
    fireEvent.click(screen.getByRole("button", { name: /^Open Covered Food$/i }));
    await act(async () => {
      vi.advanceTimersByTime(700);
      await Promise.resolve();
    });

    expect(screen.getByTestId("countdown-number")).toHaveTextContent("5");
    for (const expected of ["4", "3", "2", "1", "0"]) {
      act(() => {
        vi.advanceTimersByTime(950);
      });
      expect(screen.getByTestId("countdown-number")).toHaveTextContent(expected);
    }

    // After 0 -> Full-screen pitch-black torchlight stage with hint
    act(() => {
      vi.advanceTimersByTime(700);
    });
    const torchStage = screen.getByTestId("torch-stage");
    expect(torchStage).toHaveAttribute("data-torch-active", "false");
    expect(screen.getByText(/Keep moving your mouse/i)).toBeInTheDocument();
    expect(screen.getByText("Chef's Final Surprise")).toBeInTheDocument();
    expect(
      screen.getByText("Your custom editable final surprise message appears right here!")
    ).toBeInTheDocument();

    // Moving cursor activates torchlight, stopping turns it back off
    fireEvent.pointerMove(torchStage, { clientX: 250, clientY: 300 });
    expect(torchStage).toHaveAttribute("data-torch-active", "true");

    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(torchStage).toHaveAttribute("data-torch-active", "false");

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
