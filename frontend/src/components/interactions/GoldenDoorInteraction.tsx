import React, { useState } from "react";
import { KeyRound } from "lucide-react";
import { playChime } from "../../utils/sound";
import type { InteractionProps } from "./ScratchCardInteraction";

export const GoldenDoorInteraction: React.FC<InteractionProps> = ({
  letter,
  soundEnabled,
  onComplete,
}) => {
  const [locksTurned, setLocksTurned] = useState<[boolean, boolean, boolean]>([false, false, false]);
  const [opened, setOpened] = useState(false);

  const turnLock = (index: 0 | 1 | 2) => {
    if (opened) return;
    setLocksTurned((prev) => {
      const next: [boolean, boolean, boolean] = [...prev] as [boolean, boolean, boolean];
      next[index] = true;
      return next;
    });
    playChime(soundEnabled, "step");
  };

  const allLocksReady = locksTurned.every(Boolean);

  const unlockDoor = () => {
    if (opened || !allLocksReady) return;
    setOpened(true);
    playChime(soundEnabled, "reveal");
    onComplete();
  };

  return (
    <div style={{ textAlign: "center" }}>
      <p style={{ color: "var(--muted)", marginBottom: 16 }}>
        Turn the three golden vault tumblers, then swing open the Christmas door.
      </p>

      <div
        style={{
          width: "min(280px, 100%)",
          height: 220,
          margin: "0 auto 18px",
          borderRadius: "120px 120px 10px 10px",
          border: "3px solid var(--gold)",
          background: "radial-gradient(circle at center, #382a10 0%, #0d1529 75%)",
          position: "relative",
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: opened ? "0 0 42px rgba(245, 223, 150, 0.45)" : "0 18px 36px rgba(0,0,0,0.5)",
        }}
      >
        {/* Glowing letter behind doors */}
        <div
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "4.2rem",
            fontWeight: 800,
            color: "var(--gold-bright)",
            textShadow: "0 0 28px rgba(245, 223, 150, 0.85)",
          }}
        >
          {opened ? letter : ""}
        </div>

        {/* Left & Right vault door panels */}
        <div
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            width: "50%",
            background: "linear-gradient(135deg, #27375e 0%, #101930 100%)",
            borderRight: "1px solid var(--gold)",
            transform: opened ? "translateX(-92%)" : "translateX(0)",
            transition: "transform 0.7s ease",
          }}
        />
        <div
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            right: 0,
            width: "50%",
            background: "linear-gradient(225deg, #27375e 0%, #101930 100%)",
            borderLeft: "1px solid var(--gold)",
            transform: opened ? "translateX(92%)" : "translateX(0)",
            transition: "transform 0.7s ease",
          }}
        />

        {!opened && (
          <div style={{ position: "relative", zIndex: 3, display: "flex", gap: 10 }}>
            {([0, 1, 2] as const).map((idx) => (
              <button
                key={idx}
                type="button"
                className={`btn btn-sm ${locksTurned[idx] ? "btn-gold" : "btn-ghost"}`}
                onClick={() => turnLock(idx)}
                aria-label={`Turn golden tumbler ${idx + 1}`}
                aria-pressed={locksTurned[idx]}
              >
                {locksTurned[idx] ? "Unlocked" : `Lock ${idx + 1}`}
              </button>
            ))}
          </div>
        )}
      </div>

      <button type="button" className="btn btn-gold" onClick={unlockDoor} disabled={opened || !allLocksReady}>
        <KeyRound size={17} />
        {opened
          ? "Door Unlocked"
          : allLocksReady
            ? "Open Golden Door"
            : `Turn All 3 Locks First (${locksTurned.filter(Boolean).length}/3)`}
      </button>
    </div>
  );
};
