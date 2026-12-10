import React, { useState } from "react";
import { RotateCw } from "lucide-react";
import { playChime } from "../../utils/sound";
import type { InteractionProps } from "./ScratchCardInteraction";

const SLICES = [
  { label: "★ MYSTERY", color: "#b78c24" },
  { label: "SNOW", color: "#152b4f" },
  { label: "PINE", color: "#14422f" },
  { label: "HOLLY", color: "#7e1922" },
  { label: "STAR", color: "#1a3561" },
  { label: "FROST", color: "#14422f" },
  { label: "BELLS", color: "#7e1922" },
  { label: "NOEL", color: "#152b4f" },
];

export const WheelInteraction: React.FC<InteractionProps> = ({
  letter,
  soundEnabled,
  onComplete,
}) => {
  const [spinning, setSpinning] = useState(false);
  const [done, setDone] = useState(false);
  const [rotation, setRotation] = useState(0);

  const spinWheel = () => {
    if (spinning || done) return;
    setSpinning(true);
    playChime(soundEnabled, "step");

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    // Slice 0 ("★ MYSTERY") sits centered around -22.5deg..+22.5deg at top when rotation % 360 == 0
    setRotation(prefersReduced ? 360 : 1440);

    setTimeout(
      () => {
        setSpinning(false);
        setDone(true);
        playChime(soundEnabled, "reveal");
        onComplete();
      },
      prefersReduced ? 120 : 2100
    );
  };

  return (
    <div style={{ textAlign: "center" }}>
      <p style={{ color: "var(--muted)", marginBottom: 14 }}>
        Spin the Solstice Mystery Wheel to land on the Golden Crest.
      </p>

      <div style={{ position: "relative", width: 250, height: 250, margin: "0 auto 20px" }}>
        {/* Pointer */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            top: -10,
            left: "50%",
            transform: "translateX(-50%)",
            width: 0,
            height: 0,
            borderLeft: "12px solid transparent",
            borderRight: "12px solid transparent",
            borderTop: "20px solid var(--gold-bright)",
            zIndex: 4,
            filter: "drop-shadow(0 2px 6px rgba(0,0,0,0.6))",
          }}
        />

        <svg
          viewBox="0 0 200 200"
          width="250"
          height="250"
          role="img"
          aria-label="Christmas mystery spinning wheel"
          style={{
            transform: `rotate(${rotation}deg)`,
            transition: "transform 2s cubic-bezier(0.15, 0.85, 0.25, 1)",
            borderRadius: "50%",
            border: "3px solid var(--gold)",
            boxShadow: "0 16px 38px rgba(0,0,0,0.55)",
          }}
        >
          {SLICES.map((slice, i) => {
            const startAngle = (i * 45 - 112.5) * (Math.PI / 180);
            const endAngle = ((i + 1) * 45 - 112.5) * (Math.PI / 180);
            const x1 = 100 + 98 * Math.cos(startAngle);
            const y1 = 100 + 98 * Math.sin(startAngle);
            const x2 = 100 + 98 * Math.cos(endAngle);
            const y2 = 100 + 98 * Math.sin(endAngle);
            const midAngle = (startAngle + endAngle) / 2;
            const tx = 100 + 64 * Math.cos(midAngle);
            const ty = 100 + 64 * Math.sin(midAngle);

            return (
              <g key={slice.label}>
                <path
                  d={`M100,100 L${x1},${y1} A98,98 0 0,1 ${x2},${y2} Z`}
                  fill={slice.color}
                  stroke="#d4af37"
                  strokeWidth="1"
                />
                <text
                  x={tx}
                  y={ty}
                  fill={i === 0 ? "#181206" : "#f6f1e4"}
                  fontSize="7.5"
                  fontWeight="bold"
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  {i === 0 && done ? letter : slice.label}
                </text>
              </g>
            );
          })}
          <circle cx="100" cy="100" r="24" fill="#0d172d" stroke="#f5df96" strokeWidth="2.5" />
          <text
            x="100"
            y="102"
            textAnchor="middle"
            dominantBaseline="middle"
            fill="#f5df96"
            fontSize="16"
            fontWeight="bold"
            fontFamily="Cinzel, serif"
          >
            {done ? letter : "★"}
          </text>
        </svg>
      </div>

      <button type="button" className="btn btn-gold" onClick={spinWheel} disabled={spinning || done}>
        <RotateCw size={17} />
        {done ? "Wheel Landed!" : spinning ? "Spinning..." : "Spin the Mystery Wheel"}
      </button>
    </div>
  );
};
