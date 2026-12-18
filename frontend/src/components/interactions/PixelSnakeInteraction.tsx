import React, { useCallback, useEffect, useRef, useState } from "react";
import { Gamepad2, Wand2 } from "lucide-react";
import { playChip } from "../../utils/sound";
import { glyphCells } from "../../utils/pixelFont";
import { haptic, HAPTIC } from "../../utils/haptics";
import { DPad, RetroCabinet } from "./retro/RetroCabinet";
import type { InteractionProps } from "./ScratchCardInteraction";

/**
 * "Reindeer Sleigh Run" — a grid-chase game in the classic snake genre.
 * Each ornament the sleigh collects lights up more pixels of a hidden letter
 * painted into the snowfield. Walls wrap; crashing into your own team just
 * shortens it (no game over — it's Christmas).
 */

const GRID = 16;
const CELL = 20;
const SIZE = GRID * CELL;
const GOAL = 5;
const SCALE = 2;
const OFFSET: [number, number] = [3, 1];

type Dir = "up" | "down" | "left" | "right";
type P = { x: number; y: number };
const VEC: Record<Dir, P> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
const OPPOSITE: Record<Dir, Dir> = { up: "down", down: "up", left: "right", right: "left" };

function letterGrid(letter: string): P[] {
  const out: P[] = [];
  for (const [cx, cy] of glyphCells(letter)) {
    for (let dx = 0; dx < SCALE; dx++)
      for (let dy = 0; dy < SCALE; dy++) out.push({ x: OFFSET[0] + cx * SCALE + dx, y: OFFSET[1] + cy * SCALE + dy });
  }
  // Fisher–Yates shuffle so the letter emerges as scattered "sparkles"
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const PixelSnakeInteraction: React.FC<InteractionProps> = ({ letter, soundEnabled, onComplete }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [running, setRunning] = useState(false);
  const [collected, setCollected] = useState(0);
  const [done, setDone] = useState(false);
  const doneRef = useRef(false);

  const game = useRef({
    snake: [
      { x: 2, y: 13 },
      { x: 1, y: 13 },
      { x: 0, y: 13 },
    ] as P[],
    dir: "right" as Dir,
    queue: [] as Dir[],
    food: { x: 10, y: 13 } as P,
    collected: 0,
    letterCells: letterGrid(letter),
    tick: 0,
  });

  const draw = useCallback(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx || typeof ctx.fillRect !== "function") return;
    const g = game.current;
    ctx.fillStyle = "#04120a";
    ctx.fillRect(0, 0, SIZE, SIZE);

    // faint grid
    ctx.fillStyle = "rgba(120, 255, 170, 0.05)";
    for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) if ((i + j) % 2 === 0) ctx.fillRect(i * CELL, j * CELL, CELL, CELL);

    // the hidden letter: lit proportionally to ornaments collected
    const litCount = doneRef.current ? g.letterCells.length : Math.floor((g.collected / GOAL) * g.letterCells.length);
    g.letterCells.forEach((c, i) => {
      if (i >= litCount) return;
      ctx.fillStyle = "rgba(245, 223, 150, 0.85)";
      ctx.fillRect(c.x * CELL + 2, c.y * CELL + 2, CELL - 4, CELL - 4);
    });

    if (!doneRef.current) {
      // ornament (bauble with cap)
      const f = g.food;
      const pulse = 1 + Math.sin(g.tick / 2) * 0.12;
      ctx.fillStyle = "#e23b3b";
      ctx.beginPath?.();
      ctx.arc?.(f.x * CELL + CELL / 2, f.y * CELL + CELL / 2 + 1, (CELL / 2 - 3) * pulse, 0, Math.PI * 2);
      ctx.fill?.();
      ctx.fillStyle = "#f5df96";
      ctx.fillRect(f.x * CELL + CELL / 2 - 3, f.y * CELL + 2, 6, 4);

      // sleigh team
      g.snake.forEach((s, i) => {
        if (i === 0) {
          ctx.fillStyle = "#c52d38"; // sleigh
          ctx.fillRect(s.x * CELL + 1, s.y * CELL + 4, CELL - 2, CELL - 8);
          ctx.fillStyle = "#f5df96";
          ctx.fillRect(s.x * CELL + 1, s.y * CELL + CELL - 5, CELL - 2, 3);
        } else {
          ctx.fillStyle = i % 2 ? "#8b5a2b" : "#a0693a"; // reindeer
          ctx.fillRect(s.x * CELL + 3, s.y * CELL + 3, CELL - 6, CELL - 6);
          if (i === 1) {
            ctx.fillStyle = "#ff4040"; // the famous nose
            ctx.fillRect(s.x * CELL + CELL / 2 - 2, s.y * CELL + CELL / 2 - 2, 4, 4);
          }
        }
      });
    }
  }, []);

  const placeFood = () => {
    const g = game.current;
    for (let tries = 0; tries < 200; tries++) {
      const p = { x: Math.floor(Math.random() * GRID), y: Math.floor(Math.random() * GRID) };
      if (!g.snake.some((s) => s.x === p.x && s.y === p.y)) {
        g.food = p;
        return;
      }
    }
  };

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    game.current.collected = GOAL;
    setCollected(GOAL);
    setRunning(false);
    setDone(true);
    draw();
    playChip(soundEnabled, "win");
    haptic(HAPTIC.success);
    onComplete();
  }, [draw, onComplete, soundEnabled]);

  const step = useCallback(() => {
    const g = game.current;
    g.tick++;
    const next = g.queue.shift();
    if (next && next !== OPPOSITE[g.dir]) g.dir = next;
    const v = VEC[g.dir];
    const head = { x: (g.snake[0].x + v.x + GRID) % GRID, y: (g.snake[0].y + v.y + GRID) % GRID };

    if (g.snake.some((s) => s.x === head.x && s.y === head.y)) {
      g.snake = g.snake.slice(0, 3);
      playChip(soundEnabled, "hurt");
      haptic(HAPTIC.fail);
    }
    g.snake.unshift(head);
    if (head.x === g.food.x && head.y === g.food.y) {
      g.collected++;
      setCollected(g.collected);
      playChip(soundEnabled, "eat");
      haptic(HAPTIC.tap);
      if (g.collected >= GOAL) {
        finish();
        return;
      }
      placeFood();
    } else {
      g.snake.pop();
    }
    draw();
  }, [draw, finish, soundEnabled]);

  useEffect(() => {
    draw();
  }, [draw]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(step, 150);
    return () => clearInterval(id);
  }, [running, step]);

  const steer = useCallback(
    (d: Dir) => {
      if (doneRef.current) return;
      if (!running) setRunning(true);
      const q = game.current.queue;
      if (q.length < 3) q.push(d);
    },
    [running]
  );

  // keyboard: arrows + WASD
  useEffect(() => {
    if (done) return;
    const map: Record<string, Dir> = {
      ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
      w: "up", s: "down", a: "left", d: "right",
    };
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const d = map[e.key];
      if (d && running) {
        e.preventDefault();
        steer(d);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [done, running, steer]);

  // swipe
  const swipe = useRef<P | null>(null);

  return (
    <div style={{ textAlign: "center" }}>
      <p style={{ color: "var(--muted)", marginBottom: 14 }}>
        Steer the sleigh team to grab {GOAL} ornaments. Each one lights up part of a hidden letter in the snow.
      </p>
      <RetroCabinet
        marquee="REINDEER SLEIGH RUN"
        tone="green"
        hud={
          <>
            <span>ORNAMENTS {collected}/{GOAL}</span>
            <span>{done ? "STAGE CLEAR" : running ? "GO!" : "READY"}</span>
          </>
        }
      >
        <div style={{ position: "relative" }}>
          <canvas
            ref={canvasRef}
            width={SIZE}
            height={SIZE}
            className="pixel-canvas"
            aria-label="Reindeer sleigh game board"
            style={{ touchAction: "none" }}
            onPointerDown={(e) => (swipe.current = { x: e.clientX, y: e.clientY })}
            onPointerUp={(e) => {
              const s = swipe.current;
              swipe.current = null;
              if (!s) return;
              const dx = e.clientX - s.x;
              const dy = e.clientY - s.y;
              if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) {
                if (!running && !done) setRunning(true);
                return;
              }
              steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
            }}
          />
          {!running && !done && (
            <button type="button" className="press-start" onClick={() => setRunning(true)}>
              PRESS START
            </button>
          )}
          {done && <div className="stage-clear">★ CLUE: {letter} ★</div>}
        </div>
      </RetroCabinet>
      <div style={{ marginTop: 14, display: "flex", justifyContent: "center", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
        <DPad onDir={steer} disabled={done} />
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <span className="badge badge-gold">
            <Gamepad2 size={13} /> Arrows / WASD / swipe
          </span>
          {done && (
            <span className="badge badge-success">
              <Wand2 size={13} /> Sleigh Delivered
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
