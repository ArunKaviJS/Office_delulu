import React, { useCallback, useEffect, useRef, useState } from "react";
import { Snowflake } from "lucide-react";
import { playChip } from "../../utils/sound";
import { glyphCells } from "../../utils/pixelFont";
import { haptic, HAPTIC } from "../../utils/haptics";
import { RetroCabinet } from "./retro/RetroCabinet";
import type { InteractionProps } from "./ScratchCardInteraction";

/**
 * "Ice Wall Breaker" — a paddle-and-ball brick breaker. A golden letter is
 * frozen behind a wall of ice bricks; clear every brick covering it.
 * Falling gift boxes widen the paddle. Missed balls just respawn.
 */

const COLS = 9;
const ROWS = 9;
const BW = 36;
const BH = 16;
const TOP = 28;
const W = COLS * BW;
const H = 300;
const PADDLE_Y = H - 24;
const R = 5;
const GX = 2;
const GY = 1;

interface Gift {
  x: number;
  y: number;
}

export const IceBreakerInteraction: React.FC<InteractionProps> = ({ letter, soundEnabled, onComplete }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [launched, setLaunched] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [misses, setMisses] = useState(0);
  const [done, setDone] = useState(false);
  const doneRef = useRef(false);

  const golden = useRef(new Set(glyphCells(letter).map(([x, y]) => `${x + GX},${y + GY}`)));
  const s = useRef({
    bricks: Array.from({ length: ROWS }, () => Array<boolean>(COLS).fill(true)),
    px: W / 2,
    pw: 64,
    wideUntil: 0,
    bx: W / 2,
    by: PADDLE_Y - R - 1,
    vx: 2.6,
    vy: -3.6,
    stuck: true,
    gifts: [] as Gift[],
    keys: { left: false, right: false },
  });

  const goldenLeft = useCallback(() => {
    let n = 0;
    golden.current.forEach((k) => {
      const [x, y] = k.split(",").map(Number);
      if (s.current.bricks[y][x]) n++;
    });
    return n;
  }, []);

  useEffect(() => setRemaining(goldenLeft()), [goldenLeft]);

  const draw = useCallback(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx || typeof ctx.fillRect !== "function") return;
    const st = s.current;
    ctx.fillStyle = "#050b1c";
    ctx.fillRect(0, 0, W, H);

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const bx = x * BW;
        const by = TOP + y * BH;
        if (golden.current.has(`${x},${y}`) && !st.bricks[y][x]) {
          ctx.fillStyle = "#f5df96";
          ctx.fillRect(bx + 1, by + 1, BW - 2, BH - 2);
        }
        if (st.bricks[y][x] && !doneRef.current) {
          ctx.fillStyle = `hsl(${195 + y * 3}, 80%, ${78 - y * 3}%)`;
          ctx.fillRect(bx + 1, by + 1, BW - 2, BH - 2);
          ctx.fillStyle = "rgba(255,255,255,0.55)";
          ctx.fillRect(bx + 2, by + 2, BW - 6, 2);
        }
      }
    }

    if (!doneRef.current) {
      for (const g of st.gifts) {
        ctx.fillStyle = "#c52d38";
        ctx.fillRect(g.x - 7, g.y - 7, 14, 14);
        ctx.fillStyle = "#f5df96";
        ctx.fillRect(g.x - 1, g.y - 7, 2, 14);
        ctx.fillRect(g.x - 7, g.y - 1, 14, 2);
      }
      ctx.fillStyle = st.wideUntil > performance.now() ? "#f5df96" : "#d4af37";
      ctx.fillRect(st.px - st.pw / 2, PADDLE_Y, st.pw, 8);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(st.bx - R, st.by - R, R * 2, R * 2);
    }
  }, []);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    setDone(true);
    setRemaining(0);
    draw();
    playChip(soundEnabled, "win");
    haptic(HAPTIC.success);
    onComplete();
  }, [draw, onComplete, soundEnabled]);

  // game loop
  useEffect(() => {
    if (!launched || done || typeof requestAnimationFrame !== "function") return;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(2.5, (now - last) / 16.67);
      last = now;
      const st = s.current;
      st.pw = st.wideUntil > now ? 100 : 64;
      if (st.keys.left) st.px -= 6 * dt;
      if (st.keys.right) st.px += 6 * dt;
      st.px = Math.max(st.pw / 2, Math.min(W - st.pw / 2, st.px));

      if (st.stuck) {
        st.bx = st.px;
        st.by = PADDLE_Y - R - 1;
      } else {
        st.bx += st.vx * dt;
        st.by += st.vy * dt;
        if (st.bx < R || st.bx > W - R) {
          st.vx *= -1;
          st.bx = Math.max(R, Math.min(W - R, st.bx));
          playChip(soundEnabled, "bounce");
        }
        if (st.by < R) {
          st.vy = Math.abs(st.vy);
          playChip(soundEnabled, "bounce");
        }
        // paddle: angle depends on hit position (classic "english")
        if (st.vy > 0 && st.by + R >= PADDLE_Y && st.by + R <= PADDLE_Y + 10 && Math.abs(st.bx - st.px) <= st.pw / 2 + R) {
          const hit = (st.bx - st.px) / (st.pw / 2);
          const speed = Math.min(6.5, Math.hypot(st.vx, st.vy) * 1.02);
          const angle = hit * (Math.PI / 3);
          st.vx = speed * Math.sin(angle);
          st.vy = -speed * Math.cos(angle);
          playChip(soundEnabled, "bounce");
          haptic(HAPTIC.tap);
        }
        // bricks
        const cx = Math.floor(st.bx / BW);
        const cy = Math.floor((st.by - TOP) / BH);
        if (cy >= 0 && cy < ROWS && cx >= 0 && cx < COLS && st.bricks[cy][cx]) {
          st.bricks[cy][cx] = false;
          const prevY = st.by - st.vy * dt;
          const prevRow = Math.floor((prevY - TOP) / BH);
          if (prevRow !== cy) st.vy *= -1;
          else st.vx *= -1;
          playChip(soundEnabled, "break");
          if (Math.random() < 0.12) st.gifts.push({ x: cx * BW + BW / 2, y: TOP + cy * BH });
          const left = goldenLeft();
          setRemaining(left);
          if (left === 0) {
            finish();
            return;
          }
        }
        if (st.by > H + R) {
          st.stuck = true;
          setMisses((m) => m + 1);
          playChip(soundEnabled, "hurt");
          haptic(HAPTIC.fail);
        }
      }
      // falling gifts
      st.gifts = st.gifts.filter((g) => {
        g.y += 2 * dt;
        if (g.y >= PADDLE_Y && g.y <= PADDLE_Y + 10 && Math.abs(g.x - st.px) < st.pw / 2 + 7) {
          st.wideUntil = now + 10000;
          playChip(soundEnabled, "powerup");
          return false;
        }
        return g.y < H;
      });
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [launched, done, draw, finish, goldenLeft, soundEnabled]);

  useEffect(() => {
    draw();
  }, [draw]);

  const serve = () => {
    if (doneRef.current) return;
    setLaunched(true);
    if (s.current.stuck) {
      s.current.stuck = false;
      s.current.vx = (Math.random() < 0.5 ? -1 : 1) * 2.4;
      s.current.vy = -3.8;
      playChip(soundEnabled, "blip");
    }
  };

  useEffect(() => {
    if (done) return;
    const down = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || !launched) return;
      if (e.key === "ArrowLeft" || e.key === "a") (s.current.keys.left = true), e.preventDefault();
      if (e.key === "ArrowRight" || e.key === "d") (s.current.keys.right = true), e.preventDefault();
      if (e.key === " ") (e.preventDefault(), serve());
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key === "a") s.current.keys.left = false;
      if (e.key === "ArrowRight" || e.key === "d") s.current.keys.right = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, launched]);

  const movePointer = (clientX: number) => {
    const c = canvasRef.current;
    if (!c) return;
    const rect = c.getBoundingClientRect();
    s.current.px = ((clientX - rect.left) / rect.width) * W;
  };

  return (
    <div style={{ textAlign: "center" }}>
      <p style={{ color: "var(--muted)", marginBottom: 14 }}>
        Something golden is frozen inside the ice wall. Bounce the snowball to break it free.
      </p>
      <RetroCabinet
        marquee="ICE WALL BREAKER"
        tone="ice"
        hud={
          <>
            <span>GOLD LEFT {remaining}</span>
            <span>MISSES {misses}</span>
          </>
        }
      >
        <div style={{ position: "relative" }}>
          <canvas
            ref={canvasRef}
            width={W}
            height={H}
            className="pixel-canvas"
            aria-label="Ice wall brick breaker board"
            style={{ touchAction: "none", cursor: "none" }}
            onPointerMove={(e) => movePointer(e.clientX)}
            onPointerDown={(e) => {
              movePointer(e.clientX);
              serve();
            }}
          />
          {!launched && !done && (
            <button type="button" className="press-start" onClick={serve}>
              PRESS START
            </button>
          )}
          {done && <div className="stage-clear">★ CLUE: {letter} ★</div>}
        </div>
      </RetroCabinet>
      <div style={{ marginTop: 14, display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <span className="badge badge-gold">Mouse / touch / ← → · Space to serve</span>
        {done && (
          <span className="badge badge-success">
            <Snowflake size={13} /> Ice Wall Shattered
          </span>
        )}
      </div>
    </div>
  );
};
