import React, { useEffect, useRef } from "react";

/**
 * GPU-friendly canvas particle snowfall.
 *
 * - 3 depth layers with parallax (far flakes fall slower, smaller, dimmer)
 * - Pointer "wind": moving the mouse / finger pushes nearby flakes away
 * - Devtools-friendly: DPR-aware, pauses when the tab is hidden, honours
 *   prefers-reduced-motion (renders one still frame)
 * - In 8-bit mode (`html.retro-mode`) flakes are drawn as square pixels
 */

interface Flake {
  x: number;
  y: number;
  r: number;
  z: number; // depth 0.3 .. 1
  vx: number;
  vy: number;
  phase: number;
}

export const SnowBackdrop: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === "undefined") return;
    const ctx = canvas.getContext("2d");
    if (!ctx || typeof ctx.clearRect !== "function") return;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let dpr = 1;
    let flakes: Flake[] = [];
    const pointer = { x: -9999, y: -9999, vx: 0, vy: 0, t: 0 };

    const spawn = (anywhere: boolean): Flake => {
      const z = 0.3 + Math.random() * 0.7;
      return {
        x: Math.random() * w,
        y: anywhere ? Math.random() * h : -10,
        r: 0.8 + z * 2.4,
        z,
        vx: 0,
        vy: 0.25 + z * 0.9,
        phase: Math.random() * Math.PI * 2,
      };
    };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform?.(dpr, 0, 0, dpr, 0, 0);
      const target = Math.round(Math.min(180, (w * h) / 9000));
      flakes = Array.from({ length: target }, () => spawn(true));
    };

    const onMove = (e: PointerEvent) => {
      const now = performance.now();
      const dt = Math.max(16, now - pointer.t);
      pointer.vx = ((e.clientX - pointer.x) / dt) * 16;
      pointer.vy = ((e.clientY - pointer.y) / dt) * 16;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.t = now;
    };

    let raf = 0;
    let last = performance.now();

    const draw = () => {
      const retro = document.documentElement.classList.contains("retro-mode");
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        const alpha = 0.25 + f.z * 0.55;
        ctx.fillStyle = retro ? `rgba(180, 255, 200, ${alpha})` : `rgba(255, 250, 235, ${alpha})`;
        if (retro) {
          const s = Math.max(2, Math.round(f.r * 1.4));
          ctx.fillRect(Math.round(f.x / s) * s, Math.round(f.y / s) * s, s, s);
        } else {
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(3, (now - last) / 16.67);
      last = now;
      // decay pointer velocity so the gust fades
      pointer.vx *= 0.9;
      pointer.vy *= 0.9;

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.phase += 0.012 * dt;
        const dx = f.x - pointer.x;
        const dy = f.y - pointer.y;
        const dist2 = dx * dx + dy * dy;
        if (dist2 < 140 * 140) {
          const force = (1 - Math.sqrt(dist2) / 140) * f.z;
          f.vx += (pointer.vx * 0.06 + (dx / 140) * 0.6) * force;
          f.vy += pointer.vy * 0.03 * force;
        }
        f.vx *= 0.96;
        f.x += (Math.sin(f.phase) * 0.35 * f.z + f.vx) * dt;
        f.y += (f.vy + 0) * dt;
        f.vy += ((0.25 + f.z * 0.9) - f.vy) * 0.05; // return to terminal velocity
        if (f.y > h + 10 || f.x < -30 || f.x > w + 30) flakes[i] = spawn(false);
      }
      draw();
      raf = requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !reduced) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };

    resize();
    draw();
    window.addEventListener("resize", resize);
    if (!reduced && typeof requestAnimationFrame === "function") {
      window.addEventListener("pointermove", onMove, { passive: true });
      document.addEventListener("visibilitychange", onVisibility);
      raf = requestAnimationFrame(tick);
    }

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return <canvas ref={canvasRef} className="snow-layer" aria-hidden="true" />;
};
