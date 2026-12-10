import React, { useState } from "react";
import { MailOpen } from "lucide-react";
import { playChime } from "../../utils/sound";
import type { InteractionProps } from "./ScratchCardInteraction";

export const EnvelopeInteraction: React.FC<InteractionProps> = ({
  letter,
  soundEnabled,
  onComplete,
}) => {
  const [step, setStep] = useState<0 | 1 | 2>(0);

  const advance = () => {
    if (step === 0) {
      setStep(1);
      playChime(soundEnabled, "step");
    } else if (step === 1) {
      setStep(2);
      playChime(soundEnabled, "reveal");
      onComplete();
    }
  };

  return (
    <div style={{ textAlign: "center" }}>
      <p style={{ color: "var(--muted)", marginBottom: 18 }}>
        {step === 0 && "Break the crimson wax seal on your North Pole envelope."}
        {step === 1 && "The seal is broken! Slide out the parchment dispatch."}
        {step === 2 && "Your envelope has been opened."}
      </p>

      <div
        role="button"
        tabIndex={0}
        aria-label={
          step === 0
            ? "Break wax seal on Christmas envelope"
            : step === 1
              ? "Pull out letter from envelope"
              : `Revealed letter ${letter}`
        }
        onClick={advance}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            advance();
          }
        }}
        style={{
          width: "min(340px, 100%)",
          height: 220,
          margin: "0 auto 20px",
          position: "relative",
          borderRadius: 14,
          background: "linear-gradient(160deg, #7e1922 0%, #4d0d14 100%)",
          border: "2px solid var(--gold)",
          boxShadow: "0 20px 44px rgba(0,0,0,0.5)",
          cursor: step < 2 ? "pointer" : "default",
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {/* Top flap */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 110,
            background: "linear-gradient(180deg, #98212b 0%, #68131b 100%)",
            clipPath: "polygon(0 0, 100% 0, 50% 95%)",
            transformOrigin: "top center",
            transform: step >= 1 ? "rotateX(160deg)" : "rotateX(0deg)",
            opacity: step >= 1 ? 0.35 : 1,
            transition: "transform 0.55s ease, opacity 0.45s ease",
            borderBottom: "1px solid rgba(212,175,55,0.4)",
          }}
        />

        {/* Wax seal */}
        {step === 0 && (
          <div
            style={{
              zIndex: 3,
              width: 66,
              height: 66,
              borderRadius: "50%",
              background: "radial-gradient(circle at 30% 30%, #f3d98b, #b6881f)",
              border: "2px solid #fff3c4",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#3d1014",
              fontFamily: "var(--font-display)",
              fontWeight: 800,
              fontSize: "1.35rem",
              boxShadow: "0 8px 20px rgba(0,0,0,0.5)",
            }}
          >
            ★
          </div>
        )}

        {/* Inner parchment */}
        <div
          style={{
            width: "84%",
            height: step === 2 ? "80%" : "58%",
            borderRadius: 10,
            background: "linear-gradient(180deg, #faf3e0 0%, #ebdcb9 100%)",
            color: "#1f1810",
            border: "1px solid #c9a13b",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            transform: step === 0 ? "translateY(80px)" : step === 1 ? "translateY(20px)" : "translateY(0)",
            opacity: step === 0 ? 0 : 1,
            transition: "transform 0.5s ease, opacity 0.4s ease, height 0.4s ease",
            zIndex: 2,
          }}
        >
          <span style={{ fontSize: "0.75rem", letterSpacing: "0.14em", textTransform: "uppercase", color: "#6b4f1d" }}>
            North Pole Dispatch
          </span>
          {step === 2 ? (
            <span style={{ fontFamily: "var(--font-display)", fontSize: "3.4rem", fontWeight: 800, color: "#7e1922" }}>
              {letter}
            </span>
          ) : (
            <span style={{ fontWeight: 600, marginTop: 6 }}>Tap to unfold parchment...</span>
          )}
        </div>
      </div>

      <button type="button" className="btn btn-crimson" onClick={advance} disabled={step === 2}>
        <MailOpen size={17} />
        {step === 0 ? "Break Wax Seal" : step === 1 ? "Pull Out Letter" : "Envelope Opened"}
      </button>
    </div>
  );
};
