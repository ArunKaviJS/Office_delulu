import "@testing-library/jest-dom/vitest";

// jsdom has no canvas. Provide a 2D context stub where every method is a no-op
// and the few return-value APIs (gradients, image data) return usable shapes.
const ctxStub = new Proxy(
  {
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
    getImageData: () => ({ data: new Uint8ClampedArray(64) }),
  } as Record<string | symbol, unknown>,
  {
    get(target, prop) {
      if (prop in target) return target[prop];
      return () => {};
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  }
);
HTMLCanvasElement.prototype.getContext = (() => ctxStub) as unknown as typeof HTMLCanvasElement.prototype.getContext;
