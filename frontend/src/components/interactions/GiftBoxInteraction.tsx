import React, { useState } from "react";
import { Gift } from "lucide-react";
import { playChime } from "../../utils/sound";
import type { InteractionProps } from "./ScratchCardInteraction";

export const GiftBoxInteraction: React.FC<InteractionProps> = ({
  letter,
  soundEnabled,
  onComplete,
}) => {
  const [stage, setStage] = useState<0 | 1 | 2>(0);

  const nextStage = () => {
    if (stage === 0) {
      setStage(1);
      playChime(soundEnabled, "step");
    } else if (stage === 1) {
      setStage(2);
      playChime(soundEnabled, "reveal");
      onComplete();
    }
  };

  return (
    <div style={{ textAlign: "center" }}>
      <p style={{ color: "var(--muted)", marginBottom: 18 }}>
        {stage === 0 && "Untie the golden satin bow around the festive gift box."}
        {stage === 1 && "Now lift the lid to reveal what glows inside!"}
        {stage === 2 && "The magical parcel is open!"}
      </p>

      <div
        role="button"
        tabIndex={0}
        aria-label={
          stage === 0
            ? "Untie gift box ribbon"
            : stage === 1
              ? "Open gift box lid"
              : `Revealed letter ${letter}`
        }
        onClick={nextStage}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            nextStage();
          }
        }}
        style={{
          width: 220,
          height: 210,
          margin: "0 auto 20px",
          position: "relative",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "flex-end",
          cursor: stage < 2 ? "pointer" : "default",
        }}
      >
        {/* Floating revealed letter */}
        <div
          style={{
            position: "absolute",
            top: stage === 2 ? 12 : 68,
            opacity: stage === 2 ? 1 : 0,
            transition: "all 0.55s ease",
            fontFamily: "var(--font-display)",
            fontSize: "3.8rem",
            fontWeight: 800,
            color: "var(--gold-bright)",
            textShadow: "0 0 28px rgba(245, 223, 150, 0.85)",
            zIndex: 3,
            animation: stage === 2 ? "giftRise 0.55s ease" : undefined,
          }}
        >
          {stage === 2 ? letter : ""}
        </div>

        {/* Lid */}
        <div
          style={{
            width: 196,
            height: 38,
            borderRadius: 8,
            background: "linear-gradient(135deg, #b92b34, #7c161e)",
            border: "2px solid var(--gold)",
            transform:
              stage === 0
                ? "translateY(0)"
                : stage === 1
                  ? "translateY(-10px) rotate(-3deg)"
                  : "translateY(-56px) rotate(-14deg)",
            opacity: stage === 2 ? 0.35 : 1,
            transition: "transform 0.5s ease, opacity 0.4s ease",
            zIndex: 2,
            position: "relative",
          }}
        >
          {/* Bow */}
          {stage === 0 && (
            <div
              style={{
                position: "absolute",
                top: -16,
                left: "50%",
                transform: "translateX(-50%)",
                width: 44,
                height: 20,
                borderRadius: 999,
                border: "3px solid var(--gold-bright)",
                background: "rgba(212,175,55,0.28)",
              }}
            />
          )}
        </div>

        {/* Box base */}
        <div
          style={{
            width: 180,
            height: 112,
            borderRadius: "0 0 12px 12px",
            background: "linear-gradient(180deg, #982029 0%, #5c1016 100%)",
            border: "2px solid var(--gold)",
            borderTop: "none",
            position: "relative",
            boxShadow: "0 18px 40px rgba(0,0,0,0.5)",
          }}
        >
          {/* Vertical gold ribbon */}
          <div
            style={{
              position: "absolute",
              left: "50%",
              top: 0,
              bottom: 0,
              width: 24,
              transform: "translateX(-50%)",
              background: stage === 0 ? "linear-gradient(90deg, #b88b21, #f5df96, #b88b21)" : "rgba(212,175,55,0.25)",
              transition: "background 0.35s ease",
            }}
          />
        </div>
      </div>

      <button type="button" className="btn btn-crimson" onClick={nextStage} disabled={stage === 2}>
        <Gift size={17} />
        {stage === 0 ? "Untie Golden Ribbon" : stage === 1 ? "Lift the Gift Lid" : "Gift Box Opened"}
      </button>
    </div>
  );
};
