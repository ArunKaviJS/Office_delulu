import React, { useEffect, useRef } from "react";
import { prefersReducedMotion } from "../utils/haptics";

/**
 * One-shot physics confetti (gravity + drag + spin) on a full-screen canvas.
 * Mount it with a changing `fireKey` to trigger a new burst.
 */
interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  w: number;
  h: number;
  color: string;
  life: number;
}

const COLORS = ["#f5df96", "#d4af37", "#a8242e", "#1e6246", "#f6f1e4", "#7dd3fc"];

export const ConfettiBurst: React.FC<{ fireKey: number }> = ({ fireKey }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!fireKey || prefersReducedMotion()) return;
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || typeof ctx.clearRect !== "function" || typeof requestAnimationFrame !== "function") return;

    const w = (canvas.width = window.innerWidth);
    const h = (canvas.height = window.innerHeight);
    const retro = document.documentElement.classList.contains("retro-mode");
    const pieces: Piece[] = [];
    for (let i = 0; i < 160; i++) {
      const fromLeft = i % 2 === 0;
      const angle = (fromLeft ? -60 : -120) * (Math.PI / 180) + (Math.random() - 0.5) * 0.7;
      const speed = 9 + Math.random() * 9;
      pieces.push({
        x: fromLeft ? 0 : w,
        y: h * 0.75,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.4,
        w: 6 + Math.random() * 6,
        h: retro ? 6 : 3 + Math.random() * 4,
        color: COLORS[i % COLORS.length],
        life: 1,
      });
    }

    let raf = 0;
    const tick = () => {
      ctx.clearRect(0, 0, w, h);
      let alive = 0;
      for (const p of pieces) {
        if (p.life <= 0) continue;
        p.vy += 0.28;
        p.vx *= 0.985;
        p.vy *= 0.985;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        if (p.y > h * 0.6) p.life -= 0.012;
        if (p.y > h + 20) p.life = 0;
        if (p.life <= 0) continue;
        alive++;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.translate(p.x, p.y);
        if (!retro) ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, retro ? p.w : p.h * Math.abs(Math.cos(p.rot * 2)) + 1);
        ctx.restore();
      }
      if (alive > 0) raf = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, w, h);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [fireKey]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      style={{ position: "fixed", inset: 0, width: "100vw", height: "100vh", pointerEvents: "none", zIndex: 50 }}
    />
  );
};
