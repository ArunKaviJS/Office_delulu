import React, { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Music } from "lucide-react";
import { playChip, playTone } from "../../utils/sound";
import { haptic, HAPTIC, prefersReducedMotion } from "../../utils/haptics";
import { RetroCabinet } from "./retro/RetroCabinet";
import type { InteractionProps } from "./ScratchCardInteraction";

/**
 * "Jingle Bell Memory" — a watch-and-repeat memory game (the classic
 * light-and-tone genre). Four bells, three rounds of growing melodies.
 * A wrong bell just replays the round. Keys 1–4 also ring the bells.
 */

const BELLS = [
  { name: "Crimson", color: "#c52d38", glow: "#ff6b74", freq: 523.25 },
  { name: "Evergreen", color: "#1e6246", glow: "#4ade80", freq: 659.25 },
  { name: "Gold", color: "#b78c24", glow: "#f5df96", freq: 783.99 },
  { name: "Frost", color: "#1d5f8a", glow: "#7dd3fc", freq: 1046.5 },
];
const ROUNDS = [3, 4, 5];

type Phase = "idle" | "showing" | "input" | "won";

export const JingleMemoryInteraction: React.FC<InteractionProps> = ({ letter, soundEnabled, onComplete }) => {
  const [phase, setPhase] = useState<Phase>("idle");
  const [round, setRound] = useState(0);
  const [lit, setLit] = useState<number | null>(null);
  const [message, setMessage] = useState("Watch the bells, then ring them back in order.");
  const seq = useRef<number[]>(Array.from({ length: ROUNDS[ROUNDS.length - 1] }, () => Math.floor(Math.random() * 4)));
  const pos = useRef(0);
  const timers = useRef<number[]>([]);
  const doneRef = useRef(false);

  const clearTimers = () => {
    timers.current.forEach((t) => clearTimeout(t));
    timers.current = [];
  };
  useEffect(() => clearTimers, []);

  const flash = useCallback(
    (i: number, ms = 320) => {
      setLit(i);
      playTone(soundEnabled, BELLS[i].freq, ms / 1000);
      timers.current.push(window.setTimeout(() => setLit(null), ms));
    },
    [soundEnabled]
  );

  const showRound = useCallback(
    (r: number) => {
      clearTimers();
      setPhase("showing");
      setMessage(`Round ${r + 1} of ${ROUNDS.length} — listen...`);
      pos.current = 0;
      const gap = prefersReducedMotion() ? 700 : 560 - r * 60;
      const notes = seq.current.slice(0, ROUNDS[r]);
      notes.forEach((b, i) => {
        timers.current.push(window.setTimeout(() => flash(b, gap * 0.6), 500 + i * gap));
      });
      timers.current.push(
        window.setTimeout(() => {
          setPhase("input");
          setMessage("Your turn — ring them back!");
        }, 500 + notes.length * gap)
      );
    },
    [flash]
  );

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    clearTimers();
    setPhase("won");
    setLit(null);
    setMessage("Perfect harmony! The bells chime your clue.");
    playChip(soundEnabled, "win");
    haptic(HAPTIC.success);
    onComplete();
  }, [onComplete, soundEnabled]);

  const ring = useCallback(
    (i: number) => {
      if (phase !== "input") return;
      flash(i, 220);
      haptic(HAPTIC.tap);
      if (seq.current[pos.current] !== i) {
        setPhase("showing");
        setMessage("Off-key! Listen once more...");
        playChip(soundEnabled, "hurt");
        haptic(HAPTIC.fail);
        timers.current.push(window.setTimeout(() => showRound(round), 900));
        return;
      }
      pos.current++;
      if (pos.current >= ROUNDS[round]) {
        if (round + 1 >= ROUNDS.length) {
          timers.current.push(window.setTimeout(finish, 350));
        } else {
          playChip(soundEnabled, "coin");
          const next = round + 1;
          setRound(next);
          setPhase("showing");
          setMessage("Nice! Next melody...");
          timers.current.push(window.setTimeout(() => showRound(next), 900));
        }
      }
    },
    [finish, flash, phase, round, showRound, soundEnabled]
  );

  useEffect(() => {
    if (phase !== "input") return;
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= 4) ring(n - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, ring]);

  const won = phase === "won";

  return (
    <div style={{ textAlign: "center" }}>
      <p style={{ color: "var(--muted)", marginBottom: 14 }}>
        The carillon remembers a tune. Repeat three melodies to make it ring out your clue.
        {!soundEnabled && " (Turn sound on for the full experience.)"}
      </p>
      <RetroCabinet
        marquee="JINGLE BELL MEMORY"
        tone="amber"
        hud={
          <>
            <span>ROUND {Math.min(round + 1, ROUNDS.length)}/{ROUNDS.length}</span>
            <span>{won ? "CLEAR" : phase === "input" ? "YOUR TURN" : phase === "showing" ? "LISTEN" : "READY"}</span>
          </>
        }
      >
        <div className="bell-board">
          <div className="bell-grid">
            {BELLS.map((b, i) => (
              <button
                key={b.name}
                type="button"
                className={`bell-pad ${lit === i ? "bell-lit" : ""}`}
                style={{ "--bell": b.color, "--bell-glow": b.glow } as React.CSSProperties}
                aria-label={`Bell ${i + 1} (${b.name})`}
                disabled={phase !== "input"}
                onClick={() => ring(i)}
              >
                <Bell size={28} />
                <span>{i + 1}</span>
              </button>
            ))}
          </div>
          <div className={`bell-core ${won ? "bell-core-won" : ""}`} aria-live="polite">
            {won ? letter : "♪"}
          </div>
        </div>
        <p className="retro-msg">{message}</p>
        {phase === "idle" && (
          <button
            type="button"
            className="press-start press-start-inline"
            onClick={() => {
              playChip(soundEnabled, "coin");
              showRound(0);
            }}
          >
            PRESS START
          </button>
        )}
      </RetroCabinet>
      {won && (
        <div style={{ marginTop: 14 }}>
          <span className="badge badge-success">
            <Music size={13} /> Bells Harmonized
          </span>
        </div>
      )}
    </div>
  );
};
