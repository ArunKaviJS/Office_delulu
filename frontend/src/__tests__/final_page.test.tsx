import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { FinalPage } from "../pages/FinalPage";
import { api } from "../api";

describe("Restaurant-themed FinalPage", () => {
  it("mocks on Non-Veg hover/click and opens doors -> food cover -> zoomed editable letter on Veg", async () => {
    vi.useFakeTimers();

    vi.spyOn(api, "getFinal").mockResolvedValue({
      recipient_name: "Senior QA",
      title: "Chef's Special Note",
      message: "Your custom editable team message appears right here!",
      revealed: false,
      revealed_at: null,
    });
    vi.spyOn(api, "revealFinal").mockResolvedValue({
      recipient_name: "Senior QA",
      title: "Chef's Special Note",
      message: "Your custom editable team message appears right here!",
      revealed: true,
      revealed_at: "2026-12-11T10:00:00Z",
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

    // Entrance screen shows Veg and Non-Veg buttons
    const vegBtn = screen.getByRole("button", { name: /^🌿 Veg$/i });
    const nonVegBtn = screen.getByRole("button", { name: /^🍖 Non-Veg$/i });

    // Trying to click/hover Non-Veg mocks the user and does NOT enter the restaurant
    fireEvent.pointerEnter(nonVegBtn);
    fireEvent.click(nonVegBtn);
    expect(screen.getByText(/Welcome to the Christmas Bistro/i)).toBeInTheDocument();
    expect(screen.queryByText(/Your Festive Table Awaits/i)).not.toBeInTheDocument();

    // Clicking Veg opens the restaurant doors -> table with silver food cover
    fireEvent.click(vegBtn);
    act(() => {
      vi.advanceTimersByTime(1200);
    });

    expect(screen.getByText(/Your Festive Table Awaits/i)).toBeInTheDocument();

    // Clicking Open Food Cover lifts the cloche and zooms the editable letter
    fireEvent.click(screen.getByRole("button", { name: /Open Food Cover/i }));
    await act(async () => {
      vi.advanceTimersByTime(800);
      await Promise.resolve();
    });

    expect(screen.getByText("Chef's Special Note")).toBeInTheDocument();
    expect(screen.getByText("Your custom editable team message appears right here!")).toBeInTheDocument();

    vi.useRealTimers();
    vi.restoreAllMocks();
  });
});
