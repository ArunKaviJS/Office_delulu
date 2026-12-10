import React from "react";

const FLAKES = Array.from({ length: 28 }, (_, i) => ({
  id: i,
  left: `${(i * 37) % 100}%`,
  size: `${3 + (i % 4) * 1.5}px`,
  duration: `${9 + (i % 7) * 2.2}s`,
  delay: `${-(i % 9) * 1.3}s`,
  opacity: 0.25 + (i % 5) * 0.1,
}));

export const SnowBackdrop: React.FC = () => (
  <div className="snow-layer" aria-hidden="true">
    {FLAKES.map((flake) => (
      <span
        key={flake.id}
        className="snowflake"
        style={{
          left: flake.left,
          width: flake.size,
          height: flake.size,
          animationDuration: flake.duration,
          animationDelay: flake.delay,
          opacity: flake.opacity,
        }}
      />
    ))}
  </div>
);
