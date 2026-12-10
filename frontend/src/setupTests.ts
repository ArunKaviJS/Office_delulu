import "@testing-library/jest-dom/vitest";

// Provide stub for canvas getContext in jsdom for ScratchCardInteraction
HTMLCanvasElement.prototype.getContext = (() => ({
  createLinearGradient: () => ({ addColorStop: () => {} }),
  fillRect: () => {},
  clearRect: () => {},
  fillText: () => {},
  beginPath: () => {},
  arc: () => {},
  fill: () => {},
  getImageData: () => ({ data: new Uint8ClampedArray(64) }),
  fillStyle: "",
  font: "",
  textAlign: "center",
  globalCompositeOperation: "source-over",
})) as unknown as typeof HTMLCanvasElement.prototype.getContext;
