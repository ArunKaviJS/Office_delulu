import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { playChime, playChip } from "../../utils/sound";
import { haptic, HAPTIC } from "../../utils/haptics";
import type { InteractionProps } from "./ScratchCardInteraction";

const CELL = 28; // scratch-tracking grid size (css px)
const BRUSH = 34; // brush radius (css px)
const FOUND_RATIO = 0.55; // share of the letter area that must be cleared

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Pick a random spot for the letter, away from the edges and the top HUD. */
function pickLetterBox(width: number, height: number): Box {
  const size = Math.round(Math.max(90, Math.min(170, Math.min(width, height) * 0.26)));
  const marginX = 24;
  const top = 90;
  const bottom = 40;
  const x = marginX + Math.random() * Math.max(1, width - size - marginX * 2);
  const y = top + Math.random() * Math.max(1, height - size - top - bottom);
  return { x, y, w: size, h: size };
}

/**
 * The whole screen is frosted over. The letter is painted on a canvas (never DOM text)
 * at a random place. Once most of the letter's area is scratched, it is "found":
 * the frost falls away and a glittering letter flies to the front.
 */
export const FullscreenScratchInteraction: React.FC<InteractionProps> = ({
  letter,
  soundEnabled,
  onComplete,
}) => {
  const [started, setStarted] = useState(false);
  const [found, setFound] = useState(false);
  const [progress, setProgress] = useState(0);
  const frostRef = useRef<HTMLCanvasElement | null>(null);
  const letterRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef({ w: 0, h: 0 });
  const boxRef = useRef<Box | null>(null);
  const gridRef = useRef<Uint8Array | null>(null);
  const colsRef = useRef(0);
  const drawingRef = useRef(false);
  const lastRef = useRef<{ x: number; y: number } | null>(null);
  const doneRef = useRef(false);
  const completedRef = useRef(false);
  const tickRef = useRef(0);

  const finish = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  }, [onComplete]);

  // Lock page scroll while the frost covers the screen.
  useEffect(() => {
    if (!started || found) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [started, found]);

  // Paint the hidden letter + the frost when the game starts.
  useEffect(() => {
    if (!started) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    sizeRef.current = { w, h };
    const box = pickLetterBox(w, h);
    boxRef.current = box;
    const cols = Math.ceil(w / CELL);
    const rows = Math.ceil(h / CELL);
    colsRef.current = cols;
    gridRef.current = new Uint8Array(cols * rows);

    const lc = letterRef.current;
    const lctx = lc?.getContext("2d");
    if (lc && lctx) {
      lc.width = w;
      lc.height = h;
      const bg = lctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, Math.max(w, h));
      bg.addColorStop(0, "#17264a");
      bg.addColorStop(1, "#060b18");
      lctx.fillStyle = bg;
      lctx.fillRect(0, 0, w, h);
      // decoy stars so the letter's spot isn't obvious from the background
      for (let i = 0; i < 160; i++) {
        lctx.fillStyle = `rgba(245, 223, 150, ${0.15 + Math.random() * 0.5})`;
        lctx.beginPath();
        lctx.arc(Math.random() * w, Math.random() * h, Math.random() * 1.8 + 0.4, 0, Math.PI * 2);
        lctx.fill();
      }
      lctx.fillStyle = "#ffe9a8";
      lctx.font = `800 ${Math.round(box.h * 0.95)}px Cinzel, Georgia, serif`;
      lctx.textAlign = "center";
      lctx.textBaseline = "middle";
      lctx.shadowColor = "rgba(255, 215, 90, 0.95)";
      lctx.shadowBlur = 30;
      lctx.fillText(letter, box.x + box.w / 2, box.y + box.h / 2 + box.h * 0.04);
    }

    const fc = frostRef.current;
    const fctx = fc?.getContext("2d");
    if (fc && fctx) {
      fc.width = w;
      fc.height = h;
      const grad = fctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, "#8f6c1c");
      grad.addColorStop(0.35, "#e9cd76");
      grad.addColorStop(0.6, "#b48a2a");
      grad.addColorStop(1, "#f3dc92");
      fctx.fillStyle = grad;
      fctx.fillRect(0, 0, w, h);
      // glitter speckles
      for (let i = 0; i < Math.round((w * h) / 900); i++) {
        fctx.fillStyle = Math.random() > 0.5 ? "rgba(255,255,255,0.55)" : "rgba(90,60,10,0.35)";
        fctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
      fctx.fillStyle = "rgba(40, 26, 4, 0.22)";
      fctx.font = "bold 15px Cinzel, Georgia, serif";
      fctx.textAlign = "center";
      for (let yy = 70; yy < h; yy += 120) {
        for (let xx = (yy / 120) % 2 ? 60 : 160; xx < w + 100; xx += 220) {
          fctx.fillText("✦ SCRATCH ✦", xx, yy);
        }
      }
    }
  }, [started, letter]);

  const markGrid = (x: number, y: number) => {
    const grid = gridRef.current;
    if (!grid) return;
    const cols = colsRef.current;
    const r = Math.ceil(BRUSH / CELL);
    const cx = Math.floor(x / CELL);
    const cy = Math.floor(y / CELL);
    for (let gy = cy - r; gy <= cy + r; gy++) {
      for (let gx = cx - r; gx <= cx + r; gx++) {
        if (gx < 0 || gy < 0 || gx >= cols) continue;
        const idx = gy * cols + gx;
        if (idx >= grid.length) continue;
        const px = gx * CELL + CELL / 2;
        const py = gy * CELL + CELL / 2;
        if ((px - x) ** 2 + (py - y) ** 2 <= BRUSH * BRUSH) grid[idx] = 1;
      }
    }
  };

  const evaluate = () => {
    const grid = gridRef.current;
    const box = boxRef.current;
    if (!grid || !box) return;
    const cols = colsRef.current;
    let total = 0;
    let cleared = 0;
    for (let i = 0; i < grid.length; i++) cleared += grid[i];
    setProgress(Math.min(100, Math.round((cleared / grid.length) * 100)));
    // letter area coverage
    cleared = 0;
    const x0 = Math.floor((box.x + box.w * 0.15) / CELL);
    const x1 = Math.floor((box.x + box.w * 0.85) / CELL);
    const y0 = Math.floor((box.y + box.h * 0.15) / CELL);
    const y1 = Math.floor((box.y + box.h * 0.85) / CELL);
    for (let gy = y0; gy <= y1; gy++) {
      for (let gx = x0; gx <= x1; gx++) {
        total++;
        cleared += grid[gy * cols + gx] ?? 0;
      }
    }
    if (!doneRef.current && total > 0 && cleared / total >= FOUND_RATIO) {
      doneRef.current = true;
      setFound(true);
      playChime(soundEnabled, "reveal");
      haptic(HAPTIC.success);
      window.setTimeout(finish, 6500);
    }
  };

  const scratchTo = (clientX: number, clientY: number) => {
    if (doneRef.current) return;
    const fc = frostRef.current;
    const ctx = fc?.getContext("2d");
    if (!fc || !ctx) return;
    const rect = fc.getBoundingClientRect();
    const sx = sizeRef.current.w / (rect.width || sizeRef.current.w || 1);
    const sy = sizeRef.current.h / (rect.height || sizeRef.current.h || 1);
    const x = (clientX - rect.left) * sx;
    const y = (clientY - rect.top) * sy;
    const last = lastRef.current ?? { x, y };
    ctx.globalCompositeOperation = "destination-out";
    ctx.lineCap = "round";
    ctx.lineWidth = BRUSH * 2;
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, BRUSH, 0, Math.PI * 2);
    ctx.fill();
    // mark grid along the stroke
    const dist = Math.hypot(x - last.x, y - last.y);
    const steps = Math.max(1, Math.ceil(dist / (CELL / 2)));
    for (let i = 0; i <= steps; i++) {
      markGrid(last.x + ((x - last.x) * i) / steps, last.y + ((y - last.y) * i) / steps);
    }
    lastRef.current = { x, y };
    tickRef.current++;
    if (tickRef.current % 6 === 0) playChip(soundEnabled, "type");
    evaluate();
  };

  const sparkles = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => ({
        id: i,
        left: Math.random() * 100,
        top: Math.random() * 100,
        delay: Math.random() * 2,
        size: 4 + Math.random() * 10,
      })),
    []
  );

  if (!started) {
    return (
      <div style={{ textAlign: "center" }}>
        <p style={{ color: "var(--muted)", margin: "0 0 10px", lineHeight: 1.6 }}>
          When you press start, your <b>whole screen</b> will be covered in golden frost.
          Your letter is hidden <b>somewhere</b> under it. Scratch everywhere until you find it.
        </p>
        <button type="button" className="btn btn-primary" onClick={() => setStarted(true)}>
          Start Scratching
        </button>
      </div>
    );
  }

  return (
    <>
      <div style={{ textAlign: "center", color: "var(--muted)" }}>
        {found ? "You found your letter!" : "Scratch the whole screen..."}
      </div>
      {!found && createPortal(
        <div className="fs-scratch" role="application" aria-label="Scratch the whole screen to find your letter">
          <canvas ref={letterRef} className="fs-scratch-layer" aria-hidden="true" />
          <canvas
            ref={frostRef}
            className="fs-scratch-layer fs-scratch-frost"
            data-testid="fs-frost"
            onPointerDown={(e) => {
              drawingRef.current = true;
              lastRef.current = null;
              scratchTo(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (drawingRef.current) scratchTo(e.clientX, e.clientY);
            }}
            onPointerUp={() => {
              drawingRef.current = false;
              lastRef.current = null;
            }}
            onPointerLeave={() => {
              drawingRef.current = false;
              lastRef.current = null;
            }}
          />
          <div className="fs-scratch-hud">✦ Your letter is hidden somewhere. Keep scratching ✦ {progress}%</div>
        </div>,
        document.body
      )}
      {found && createPortal(
        <div className="fs-found" role="dialog" aria-label="Letter found">
          {sparkles.map((s) => (
            <span
              key={s.id}
              className="fs-sparkle"
              style={{
                left: `${s.left}%`,
                top: `${s.top}%`,
                width: s.size,
                height: s.size,
                animationDelay: `${s.delay}s`,
              }}
            />
          ))}
          <div className="fs-found-inner">
            <p className="fs-found-kicker">✦ You found your letter ✦</p>
            <div className="fs-found-letter">{letter}</div>
            <p className="fs-found-note">
              Now combine all the letters with your colleagues and find <b>the one</b>.
              <br />
              If anyone is missing, call them.
            </p>
            <button type="button" className="btn btn-primary" onClick={finish}>
              Got it
            </button>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
