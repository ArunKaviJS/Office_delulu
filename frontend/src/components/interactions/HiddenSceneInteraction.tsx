import React, { useState } from "react";
import { Search } from "lucide-react";
import { playChime } from "../../utils/sound";
import type { InteractionProps } from "./ScratchCardInteraction";

interface Hotspot {
  id: string;
  label: string;
  x: number;
  y: number;
  clue: string;
  isTarget?: boolean;
}

const HOTSPOTS: Hotspot[] = [
  { id: "tree", label: "Inspect the Pine Tree Topper", x: 76, y: 60, clue: "Just twinkling pine needles and golden tinsel here." },
  { id: "window", label: "Peek Out the Frosted Window", x: 185, y: 58, clue: "Snow drifts silently outside the office midnight glass." },
  { id: "stocking", label: "Check the Fireplace Stocking", x: 288, y: 125, clue: "A candy cane note reads: 'Look closer at the warm glow!'" },
  { id: "cocoa", label: "Lift the Spiced Cocoa Mug", x: 118, y: 182, clue: "Warm cinnamon steam, no letter beneath the coaster." },
  { id: "star", label: "Examine the Glowing Brass Lantern", x: 224, y: 158, clue: "You found the hidden midnight emblem!", isTarget: true },
];

export const HiddenSceneInteraction: React.FC<InteractionProps> = ({
  letter,
  soundEnabled,
  onComplete,
}) => {
  const [checked, setChecked] = useState<string[]>([]);
  const [statusMsg, setStatusMsg] = useState("Search the festive parlor to find the hidden glowing emblem.");
  const [found, setFound] = useState(false);

  const inspectSpot = (spot: Hotspot) => {
    if (!checked.includes(spot.id)) {
      setChecked((prev) => [...prev, spot.id]);
    }
    setStatusMsg(spot.clue);
    if (spot.isTarget && !found) {
      setFound(true);
      playChime(soundEnabled, "reveal");
      onComplete();
    } else if (!found) {
      playChime(soundEnabled, "step");
    }
  };

  return (
    <div style={{ textAlign: "center" }}>
      <p style={{ color: "var(--gold-bright)", minHeight: 24, marginBottom: 14 }} aria-live="polite">
        {statusMsg}
      </p>

      <div
        style={{
          width: "min(440px, 100%)",
          margin: "0 auto 16px",
          borderRadius: 16,
          border: "1px solid var(--border-gold)",
          overflow: "hidden",
          background: "#091124",
        }}
      >
        <svg viewBox="0 0 360 220" width="100%" role="img" aria-label="Festive Christmas parlor scene">
          {/* Background room */}
          <rect width="360" height="220" fill="#0b152b" />
          <rect y="175" width="360" height="45" fill="#17121b" />
          {/* Window */}
          <rect x="148" y="25" width="74" height="72" rx="4" fill="#11294f" stroke="#d4af37" strokeWidth="2" />
          <line x1="185" y1="25" x2="185" y2="97" stroke="#d4af37" strokeWidth="1.5" />
          <line x1="148" y1="61" x2="222" y2="61" stroke="#d4af37" strokeWidth="1.5" />
          <circle cx="168" cy="44" r="2" fill="#fff" />
          <circle cx="204" cy="75" r="1.8" fill="#fff" />
          {/* Christmas Tree */}
          <polygon points="76,34 32,165 120,165" fill="#14452f" />
          <polygon points="76,56 42,140 110,140" fill="#1b593d" />
          <rect x="68" y="165" width="16" height="16" fill="#5c3a21" />
          <circle cx="76" cy="34" r="6" fill="#f3d98b" />
          {/* Fireplace & Stocking */}
          <rect x="255" y="96" width="84" height="80" rx="4" fill="#3a1f24" stroke="#9d7b38" strokeWidth="2" />
          <rect x="275" y="128" width="44" height="48" rx="18" fill="#160c0e" />
          <path d="M286 158 Q297 132 308 158 Z" fill="#f59e0b" opacity="0.85" />
          <path d="M282 106 L296 106 L296 132 C296 138 286 140 280 135 Z" fill="#b92b34" />
          {/* Table & Cocoa */}
          <rect x="92" y="170" width="54" height="8" fill="#5b3921" />
          <rect x="108" y="156" width="20" height="14" rx="3" fill="#e5dec9" />
          {/* Glowing Lantern (target) */}
          <rect x="212" y="142" width="24" height="32" rx="4" fill="#1b2a47" stroke="#f3d98b" strokeWidth="2" />
          <circle cx="224" cy="158" r="8" fill={found ? "#f3d98b" : "#eab308"} opacity="0.85" />
          {found && (
            <text
              x="224"
              y="163"
              textAnchor="middle"
              fill="#0b1326"
              fontSize="14"
              fontWeight="bold"
              fontFamily="Cinzel, serif"
            >
              {letter}
            </text>
          )}

          {/* Clickable markers */}
          {HOTSPOTS.map((spot) => {
            const isChecked = checked.includes(spot.id);
            return (
              <g
                key={spot.id}
                onClick={() => inspectSpot(spot)}
                style={{ cursor: "pointer" }}
              >
                <circle
                  cx={spot.x}
                  cy={spot.y}
                  r="15"
                  fill={isChecked ? "rgba(212,175,55,0.22)" : "rgba(255,255,255,0.08)"}
                  stroke={spot.isTarget && found ? "#4ade80" : "#f3d98b"}
                  strokeWidth="1.5"
                  strokeDasharray={isChecked ? "none" : "3 3"}
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Keyboard-accessible object buttons */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
        {HOTSPOTS.map((spot) => (
          <button
            key={spot.id}
            type="button"
            className={`btn btn-sm ${
              spot.isTarget && found ? "btn-gold" : checked.includes(spot.id) ? "btn-ghost" : "btn-evergreen"
            }`}
            onClick={() => inspectSpot(spot)}
          >
            <Search size={14} />
            {spot.label}
          </button>
        ))}
      </div>
    </div>
  );
};
