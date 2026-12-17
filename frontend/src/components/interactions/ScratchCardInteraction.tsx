import React, { useEffect, useRef, useState } from "react";
import { playChime } from "../../utils/sound";

export interface InteractionProps {
  letter: string;
  soundEnabled: boolean;
  onComplete: () => void;
}

export const ScratchCardInteraction: React.FC<InteractionProps> = ({
  letter,
  soundEnabled,
  onComplete,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const letterRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const completedRef = useRef(false);
  const [progress, setProgress] = useState(0);
  const [revealed, setRevealed] = useState(false);

  // The hidden letter is painted on a canvas (not DOM text) so it can't be read
  // with Inspect Element or a screen reader before the frost is scratched off.
  useEffect(() => {
    const ctx = letterRef.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 340, 200);
    ctx.fillStyle = "#f5df96";
    ctx.font = "800 78px Cinzel, Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(212, 175, 55, 0.7)";
    ctx.shadowBlur = 24;
    ctx.fillText(letter, 170, 104);
  }, [letter]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, "#b8902a");
    grad.addColorStop(0.5, "#f0d37a");
    grad.addColorStop(1, "#9a741b");
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = "rgba(22, 16, 6, 0.72)";
    ctx.font = "bold 18px Cinzel, Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText("SCRATCH GOLD FROST", canvas.width / 2, canvas.height / 2 - 6);
    ctx.font = "13px Inter, sans-serif";
    ctx.fillText("Drag your finger or mouse to scratch", canvas.width / 2, canvas.height / 2 + 20);
  }, []);

  const triggerReveal = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    setRevealed(true);
    setProgress(100);
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    playChime(soundEnabled, "reveal");
    onComplete();
  };

  const scratchAt = (clientX: number, clientY: number) => {
    if (completedRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (clientX - rect.left) * scaleX;
    const y = (clientY - rect.top) * scaleY;

    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(x, y, 26, 0, Math.PI * 2);
    ctx.fill();

    // Sample pixel alpha to estimate cleared percentage
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let cleared = 0;
    const step = 16;
    let sampled = 0;
    for (let i = 3; i < data.length; i += 4 * step) {
      sampled++;
      if (data[i] < 40) cleared++;
    }
    const pct = Math.min(100, Math.round((cleared / Math.max(1, sampled)) * 100));
    setProgress(pct);
    if (pct >= 45) {
      triggerReveal();
    }
  };

  return (
    <div style={{ textAlign: "center" }}>
      <p style={{ color: "var(--muted)", marginBottom: 16 }}>
        Brush away the golden frost on your Christmas card to reveal your clue.
      </p>

      <div
        style={{
          position: "relative",
          width: "min(340px, 100%)",
          height: 200,
          margin: "0 auto 18px",
          borderRadius: 16,
          border: "2px solid var(--gold)",
          background: "radial-gradient(circle at center, #1e2f59 0%, #0b1326 100%)",
          overflow: "hidden",
          boxShadow: "0 16px 36px rgba(0,0,0,0.45)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {revealed ? (
          <div
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "4.8rem",
              fontWeight: 800,
              color: "var(--gold-bright)",
              textShadow: "0 0 24px rgba(212, 175, 55, 0.7)",
              userSelect: "none",
            }}
          >
            {letter}
          </div>
        ) : (
          <canvas
            ref={letterRef}
            width={340}
            height={200}
            aria-hidden="true"
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
          />
        )}

        {!revealed && (
          <canvas
            ref={canvasRef}
            width={340}
            height={200}
            aria-label="Scratchable gold foil surface"
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              cursor: "crosshair",
              touchAction: "none",
            }}
            onPointerDown={(e) => {
              drawingRef.current = true;
              scratchAt(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (drawingRef.current) scratchAt(e.clientX, e.clientY);
            }}
            onPointerUp={() => {
              drawingRef.current = false;
            }}
            onPointerLeave={() => {
              drawingRef.current = false;
            }}
          />
        )}
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 12, flexWrap: "wrap" }}>
        <span className={`badge ${revealed ? "badge-success" : "badge-gold"}`}>
          {revealed ? "Card Scratched!" : `Cleared: ${progress}% (need 45%)`}
        </span>
      </div>
    </div>
  );
};
