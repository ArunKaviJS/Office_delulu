import React, { useState } from "react";
import { Sparkles } from "lucide-react";
import { playChime } from "../../utils/sound";
import type { InteractionProps } from "./ScratchCardInteraction";

const STARS = [
  { id: 1, x: 56, y: 158 },
  { id: 2, x: 108, y: 92 },
  { id: 3, x: 175, y: 44 },
  { id: 4, x: 244, y: 96 },
  { id: 5, x: 292, y: 158 },
  { id: 6, x: 175, y: 138 },
];

export const ConstellationInteraction: React.FC<InteractionProps> = ({
  letter,
  soundEnabled,
  onComplete,
}) => {
  const [connectedCount, setConnectedCount] = useState(0);
  const completed = connectedCount >= STARS.length;

  const handleStarClick = (starId: number) => {
    if (completed) return;
    if (starId === connectedCount + 1) {
      const next = connectedCount + 1;
      setConnectedCount(next);
      if (next >= STARS.length) {
        playChime(soundEnabled, "reveal");
        onComplete();
      } else {
        playChime(soundEnabled, "step");
      }
    }
  };

  const connectNext = () => {
    if (!completed) {
      handleStarClick(connectedCount + 1);
    }
  };

  return (
    <div style={{ textAlign: "center" }}>
      <p style={{ color: "var(--muted)", marginBottom: 14 }}>
        Connect the glowing North Star constellation in order from 1 to {STARS.length}.
      </p>

      <div
        style={{
          width: "min(380px, 100%)",
          margin: "0 auto 16px",
          borderRadius: 16,
          border: "1px solid var(--border-gold)",
          background: "radial-gradient(circle at 50% 35%, #182b57 0%, #070d1c 100%)",
          overflow: "hidden",
        }}
      >
        <svg viewBox="0 0 350 200" width="100%" role="img" aria-label="Christmas star constellation">
          {/* Constellation lines */}
          {STARS.slice(0, Math.max(0, connectedCount - 1)).map((star, idx) => {
            const nextStar = STARS[idx + 1];
            return (
              <line
                key={`${star.id}-${nextStar.id}`}
                x1={star.x}
                y1={star.y}
                x2={nextStar.x}
                y2={nextStar.y}
                stroke="#f5df96"
                strokeWidth="3"
                strokeLinecap="round"
              />
            );
          })}
          {completed && (
            <line
              x1={STARS[STARS.length - 1].x}
              y1={STARS[STARS.length - 1].y}
              x2={STARS[0].x}
              y2={STARS[0].y}
              stroke="#f5df96"
              strokeWidth="2"
              strokeDasharray="4 4"
            />
          )}

          {STARS.map((star) => {
            const active = star.id <= connectedCount;
            const isNext = star.id === connectedCount + 1;
            return (
              <g
                key={star.id}
                onClick={() => handleStarClick(star.id)}
                style={{ cursor: isNext ? "pointer" : "default" }}
              >
                <circle
                  cx={star.x}
                  cy={star.y}
                  r={isNext ? 17 : 14}
                  fill={active ? "#f3d98b" : isNext ? "rgba(243,217,139,0.28)" : "rgba(255,255,255,0.08)"}
                  stroke={isNext ? "#ffffff" : "#d4af37"}
                  strokeWidth={isNext ? 2.5 : 1.5}
                />
                <text
                  x={star.x}
                  y={star.y + 5}
                  textAnchor="middle"
                  fill={active ? "#0b1326" : "#f6f1e4"}
                  fontSize="12"
                  fontWeight="bold"
                >
                  {star.id}
                </text>
              </g>
            );
          })}

          {completed && (
            <text
              x="175"
              y="102"
              textAnchor="middle"
              fill="#f5df96"
              fontSize="38"
              fontWeight="bold"
              fontFamily="Cinzel, serif"
            >
              {letter}
            </text>
          )}
        </svg>
      </div>

      <div style={{ display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
        <span className="badge badge-gold">
          Stars linked: {connectedCount} / {STARS.length}
        </span>
        <button type="button" className="btn btn-gold" onClick={connectNext} disabled={completed}>
          <Sparkles size={16} />
          {completed ? "Constellation Illuminated" : `Connect Star #${connectedCount + 1}`}
        </button>
      </div>
    </div>
  );
};
