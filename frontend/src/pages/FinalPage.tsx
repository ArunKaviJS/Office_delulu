import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { DoorOpen, RotateCcw, Sparkles, UtensilsCrossed } from "lucide-react";
import { api, ApiError } from "../api";
import { SoundToggle } from "../components/SoundToggle";
import type { PublicFinalData } from "../types";
import { playChime } from "../utils/sound";

type SceneStage = "outside" | "entering" | "menu" | "table" | "letter_zoomed";

const CHEEKY_REACTIONS = [
  "Wait... did that menu option just slide away?",
  "Hmm, Non-Veg seems strangely elusive tonight...",
  "The chef insists you take another look at the left button!",
  "Almost had it! Looks like destiny is pointing left...",
];

export const FinalPage: React.FC = () => {
  const { token = "" } = useParams<{ token: string }>();
  const [data, setData] = useState<PublicFinalData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(false);

  const [stage, setStage] = useState<SceneStage>("outside");
  const [clocheLifted, setClocheLifted] = useState(false);
  const [letterCloser, setLetterCloser] = useState(false);

  // Runaway Non-Veg button state (looks completely normal until cursor nears it)
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const nonVegRef = useRef<HTMLButtonElement | null>(null);
  const [nonVegPos, setNonVegPos] = useState<{ x: number; y: number } | null>(null);
  const [dodgeCount, setDodgeCount] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getFinal(token)
      .then((res) => {
        if (!active) return;
        setData(res);
        if (res.revealed) {
          setStage("letter_zoomed");
          setClocheLifted(true);
          setLetterCloser(true);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof ApiError
              ? err.message
              : "This final dispatch cannot be opened right now."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const dodgeNonVeg = useCallback((pointerX?: number, pointerY?: number) => {
    const arena = arenaRef.current;
    const btn = nonVegRef.current;
    if (!arena || !btn) {
      setDodgeCount((c) => c + 1);
      return;
    }

    const arenaRect = arena.getBoundingClientRect();
    const btnW = btn.offsetWidth || 138;
    const btnH = btn.offsetHeight || 48;
    const pad = 12;
    const maxX = Math.max(pad, arenaRect.width - btnW - pad);
    const maxY = Math.max(pad, arenaRect.height - btnH - pad);

    let bestX = pad;
    let bestY = pad;
    let bestDist = -1;

    for (let i = 0; i < 12; i++) {
      const cx = pad + Math.random() * Math.max(1, maxX - pad);
      const cy = pad + Math.random() * Math.max(1, maxY - pad);
      if (pointerX !== undefined && pointerY !== undefined) {
        const relX = pointerX - arenaRect.left;
        const relY = pointerY - arenaRect.top;
        const dx = cx + btnW / 2 - relX;
        const dy = cy + btnH / 2 - relY;
        const dist = Math.hypot(dx, dy);
        if (dist > bestDist) {
          bestDist = dist;
          bestX = cx;
          bestY = cy;
        }
      } else {
        bestX = cx;
        bestY = cy;
        break;
      }
    }

    setNonVegPos({ x: Math.round(bestX), y: Math.round(bestY) });
    setDodgeCount((c) => c + 1);
  }, []);

  const handleArenaPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stage !== "menu") return;
    const btn = nonVegRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const distance = Math.hypot(e.clientX - cx, e.clientY - cy);
    if (distance < 95) {
      dodgeNonVeg(e.clientX, e.clientY);
    }
  };

  const handleEnterRestaurant = () => {
    playChime(soundEnabled, "step");
    setStage("entering");
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    setTimeout(
      () => {
        setStage("menu");
      },
      prefersReduced ? 100 : 1100
    );
  };

  const handleChooseVeg = () => {
    playChime(soundEnabled, "step");
    setStage("table");
  };

  const handleLiftCover = async () => {
    if (clocheLifted) return;
    setClocheLifted(true);
    playChime(soundEnabled, "fanfare");

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    setTimeout(
      () => {
        setStage("letter_zoomed");
        setTimeout(() => setLetterCloser(true), 40);
      },
      prefersReduced ? 80 : 650
    );

    try {
      const updated = await api.revealFinal(token);
      setData(updated);
    } catch {
      setData((prev) => (prev ? { ...prev, revealed: true } : prev));
    }
  };

  const replayExperience = () => {
    setStage("outside");
    setClocheLifted(false);
    setLetterCloser(false);
    setNonVegPos(null);
    setDodgeCount(0);
  };

  if (loading) {
    return (
      <main className="mystery-container">
        <div className="mystery-card" style={{ maxWidth: 680, margin: "48px auto", textAlign: "center" }}>
          <p style={{ color: "var(--muted)" }}>Arriving at your 7-star holiday reservation...</p>
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="mystery-container">
        <div className="mystery-card" style={{ maxWidth: 600, margin: "48px auto", textAlign: "center" }}>
          <h1 className="font-display" style={{ color: "var(--gold-bright)", marginTop: 0 }}>
            Reservation Unavailable
          </h1>
          <p style={{ color: "var(--muted)" }}>
            {error || "This final link is invalid, expired, or has been revoked."}
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="mystery-container">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <span className="badge badge-gold">
          <UtensilsCrossed size={14} />
          ★★★★★★★ Le Palais Noël
        </span>
        <SoundToggle enabled={soundEnabled} onToggle={() => setSoundEnabled((v) => !v)} />
      </div>

      <section
        className="mystery-card"
        style={{
          maxWidth: 780,
          margin: "12px auto",
          padding: "34px 24px",
          textAlign: "center",
          background:
            "radial-gradient(circle at top center, rgba(68, 36, 22, 0.94) 0%, rgba(11, 15, 29, 0.98) 76%)",
          borderColor: "rgba(212, 175, 55, 0.55)",
          boxShadow: "0 28px 80px rgba(0, 0, 0, 0.72), 0 0 60px rgba(212, 175, 55, 0.16)",
        }}
      >
        <p
          style={{
            color: "var(--gold)",
            letterSpacing: "0.18em",
            textTransform: "uppercase",
            fontSize: "0.78rem",
            margin: "0 0 8px",
          }}
        >
          VIP Reservation for {data.recipient_name} &amp; Team
        </p>

        {/* STAGE 1: Outside 7-Star Restaurant Entrance + Road */}
        {(stage === "outside" || stage === "entering") && (
          <div>
            <h1
              className="font-display"
              style={{ fontSize: "clamp(1.6rem, 4vw, 2.4rem)", color: "var(--gold-bright)", margin: "0 0 10px" }}
            >
              {stage === "entering" ? "Stepping Inside Le Palais Noël..." : "Welcome to Le Palais Noël"}
            </h1>
            <p style={{ color: "var(--muted)", maxWidth: 500, margin: "0 auto 22px", lineHeight: 1.6 }}>
              {stage === "entering"
                ? "The grand golden doors swing wide as candlelight greets you inside..."
                : "You arrive along the glowing red carpet before a grand 7-star Christmas restaurant."}
            </p>

            {/* 7-Star Restaurant Facade + Red Carpet Road + Opening Doors */}
            <div
              style={{
                width: "min(390px, 100%)",
                height: 255,
                margin: "0 auto 24px",
                borderRadius: "150px 150px 14px 14px",
                border: "3px solid var(--gold)",
                background:
                  "radial-gradient(circle at 50% 42%, #fef08a 0%, #92400e 42%, #1a1010 100%)",
                position: "relative",
                overflow: "hidden",
                boxShadow: "0 0 55px rgba(245, 223, 150, 0.3)",
                transform: stage === "entering" ? "scale(1.06)" : "scale(1)",
                transition: "transform 1s ease-in-out",
              }}
            >
              {/* 7 stars arch */}
              <div
                aria-hidden="true"
                style={{
                  position: "absolute",
                  top: 16,
                  left: 0,
                  right: 0,
                  color: "#fde68a",
                  fontSize: "0.85rem",
                  letterSpacing: 6,
                  zIndex: 4,
                  textShadow: "0 2px 8px rgba(0,0,0,0.8)",
                }}
              >
                ★ ★ ★ ★ ★ ★ ★
              </div>

              {/* Warm interior chandelier glow */}
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#fffbeb",
                  fontFamily: "var(--font-display)",
                  fontSize: "1.15rem",
                  fontWeight: 700,
                }}
              >
                <span>7-Star Christmas Dining</span>
              </div>

              {/* Red carpet road at bottom */}
              <div
                aria-hidden="true"
                style={{
                  position: "absolute",
                  bottom: 0,
                  left: "50%",
                  transform: "translateX(-50%)",
                  width: 110,
                  height: 44,
                  background: "linear-gradient(180deg, #991b1b, #450a0a)",
                  clipPath: "polygon(22% 0, 78% 0, 100% 100%, 0 100%)",
                  borderTop: "1px solid var(--gold)",
                  zIndex: 3,
                }}
              />

              {/* Left & Right glass/gold doors */}
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: 0,
                  width: "50%",
                  background: "linear-gradient(135deg, #4b1d1d 0%, #1c0c10 100%)",
                  borderRight: "2px solid var(--gold)",
                  transform: stage === "entering" ? "translateX(-92%)" : "translateX(0)",
                  transition: "transform 0.95s ease-in-out",
                  zIndex: 2,
                }}
              />
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  right: 0,
                  width: "50%",
                  background: "linear-gradient(225deg, #4b1d1d 0%, #1c0c10 100%)",
                  borderLeft: "2px solid var(--gold)",
                  transform: stage === "entering" ? "translateX(92%)" : "translateX(0)",
                  transition: "transform 0.95s ease-in-out",
                  zIndex: 2,
                }}
              />
            </div>

            <button
              type="button"
              className="btn btn-gold"
              style={{ padding: "14px 28px", fontSize: "1.04rem" }}
              onClick={handleEnterRestaurant}
              disabled={stage === "entering"}
            >
              <DoorOpen size={19} />
              {stage === "entering" ? "Opening Doors..." : "Enter the 7-Star Restaurant"}
            </button>
          </div>
        )}

        {/* STAGE 2: Inside Restaurant — Veg or Non-Veg (no spoiler hint!) */}
        {stage === "menu" && (
          <div>
            <h1
              className="font-display"
              style={{ fontSize: "clamp(1.6rem, 4vw, 2.35rem)", color: "var(--gold-bright)", margin: "0 0 10px" }}
            >
              Good Evening — Veg or Non-Veg?
            </h1>
            <p style={{ color: "var(--muted)", maxWidth: 500, margin: "0 auto 14px", lineHeight: 1.6 }}>
              Before our chef serves your private table, select tonight&apos;s dining preference:
            </p>

            {/* Only appears after the user actually chases Non-Veg */}
            <div
              aria-live="polite"
              style={{
                minHeight: 26,
                marginBottom: 12,
                color: "#fde68a",
                fontWeight: 500,
                fontSize: "0.94rem",
              }}
            >
              {dodgeCount > 0
                ? CHEEKY_REACTIONS[(dodgeCount - 1) % CHEEKY_REACTIONS.length]
                : ""}
            </div>

            <div
              ref={arenaRef}
              onPointerMove={handleArenaPointerMove}
              style={{
                position: "relative",
                minHeight: 210,
                borderRadius: 16,
                border: "1px solid rgba(212, 175, 55, 0.3)",
                background: "rgba(8, 12, 22, 0.62)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 28,
                padding: 20,
                overflow: "hidden",
              }}
            >
              <button
                type="button"
                className="btn btn-evergreen"
                style={{
                  padding: "14px 32px",
                  fontSize: "1.08rem",
                  border: "2px solid var(--gold)",
                  boxShadow: "0 0 24px rgba(30, 98, 70, 0.55)",
                  zIndex: 2,
                }}
                onClick={handleChooseVeg}
              >
                🌿 Veg
              </button>

              <button
                ref={nonVegRef}
                type="button"
                tabIndex={-1}
                className="btn btn-crimson"
                onPointerEnter={(e) => dodgeNonVeg(e.clientX, e.clientY)}
                onPointerDown={(e) => {
                  e.preventDefault();
                  dodgeNonVeg(e.clientX, e.clientY);
                }}
                onFocus={() => dodgeNonVeg()}
                onClick={(e) => {
                  e.preventDefault();
                  dodgeNonVeg();
                }}
                style={
                  nonVegPos
                    ? {
                        position: "absolute",
                        left: nonVegPos.x,
                        top: nonVegPos.y,
                        padding: "14px 28px",
                        fontSize: "1.05rem",
                        transition: "left 0.15s ease-out, top 0.15s ease-out",
                        zIndex: 3,
                      }
                    : {
                        padding: "14px 28px",
                        fontSize: "1.05rem",
                        transition: "left 0.15s ease-out, top 0.15s ease-out",
                        zIndex: 3,
                      }
                }
              >
                🍖 Non-Veg
              </button>
            </div>
          </div>
        )}

        {/* STAGE 3: Chose Veg -> Funny note + Covered Food (Silver Cloche) */}
        {stage === "table" && (
          <div>
            <h1 className="font-display" style={{ color: "var(--gold-bright)", margin: "0 0 10px" }}>
              Sorry for That — You Have Chosen Veg!
            </h1>
            <p style={{ color: "var(--muted)", margin: "0 auto 24px", maxWidth: 490, lineHeight: 1.6 }}>
              Your candlelit 7-star table is served. Now open the covered food dish to see what
              waits underneath!
            </p>

            <div
              role="button"
              tabIndex={0}
              aria-label="Lift silver cloche dish"
              onClick={handleLiftCover}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  handleLiftCover();
                }
              }}
              style={{
                width: "min(340px, 100%)",
                height: 230,
                margin: "0 auto 22px",
                borderRadius: 18,
                background: "radial-gradient(circle at 50% 35%, #2b1a16 0%, #120b0d 100%)",
                border: "1px solid var(--border-gold)",
                position: "relative",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "flex-end",
                paddingBottom: 28,
                cursor: "pointer",
                overflow: "hidden",
              }}
            >
              {/* Candlelight */}
              <div
                aria-hidden="true"
                style={{
                  position: "absolute",
                  top: 22,
                  left: 34,
                  width: 12,
                  height: 18,
                  borderRadius: "50%",
                  background: "radial-gradient(circle, #fef08a, #f59e0b 65%, transparent)",
                  boxShadow: "0 0 24px #f59e0b",
                }}
              />
              <div
                aria-hidden="true"
                style={{
                  position: "absolute",
                  top: 22,
                  right: 34,
                  width: 12,
                  height: 18,
                  borderRadius: "50%",
                  background: "radial-gradient(circle, #fef08a, #f59e0b 65%, transparent)",
                  boxShadow: "0 0 24px #f59e0b",
                }}
              />

              {/* Small letter resting on the plate */}
              <div
                style={{
                  width: 112,
                  height: 66,
                  borderRadius: 6,
                  background: "linear-gradient(180deg, #faf3e0, #e6d3a7)",
                  border: "1px solid #b78c24",
                  position: "absolute",
                  bottom: 42,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#7e1922",
                  fontFamily: "var(--font-display)",
                  fontSize: "0.72rem",
                  fontWeight: 700,
                  boxShadow: "0 6px 16px rgba(0,0,0,0.4)",
                }}
              >
                ★ LETTER ★
              </div>

              {/* Silver Dome Cover */}
              <div
                style={{
                  width: 196,
                  height: 108,
                  borderRadius: "100px 100px 10px 10px",
                  background:
                    "linear-gradient(135deg, #f8fafc 0%, #cbd5e1 35%, #64748b 78%, #94a3b8 100%)",
                  border: "2px solid #e2e8f0",
                  position: "relative",
                  zIndex: 2,
                  transform: clocheLifted ? "translateY(-95px) scale(0.92)" : "translateY(0)",
                  opacity: clocheLifted ? 0 : 1,
                  transition: "transform 0.6s ease, opacity 0.45s ease",
                  boxShadow: "0 14px 28px rgba(0,0,0,0.55)",
                }}
              >
                <div
                  style={{
                    width: 22,
                    height: 14,
                    borderRadius: "50%",
                    background: "linear-gradient(135deg, #f5df96, #b78c24)",
                    border: "1px solid #fffbeb",
                    position: "absolute",
                    top: -12,
                    left: "50%",
                    transform: "translateX(-50%)",
                  }}
                />
              </div>

              {/* Porcelain Plate */}
              <div
                style={{
                  width: 236,
                  height: 22,
                  borderRadius: "50%",
                  background: "linear-gradient(180deg, #f8fafc, #cbd5e1)",
                  border: "2px solid var(--gold)",
                  zIndex: 1,
                }}
              />
            </div>

            <button
              type="button"
              className="btn btn-gold"
              style={{ padding: "13px 26px", fontSize: "1.02rem" }}
              onClick={handleLiftCover}
              disabled={clocheLifted}
            >
              <Sparkles size={18} />
              {clocheLifted ? "Opening Covered Food..." : "Open Covered Food"}
            </button>
          </div>
        )}

        {/* STAGE 4: Letter Zooms Closer with Final Surprise Text */}
        {stage === "letter_zoomed" && (
          <div>
            <div
              style={{
                maxWidth: 590,
                margin: "8px auto 24px",
                padding: "32px 26px",
                borderRadius: 16,
                background: "linear-gradient(180deg, #fbf4e2 0%, #efe0be 100%)",
                color: "#221810",
                border: "2px solid #c9a13b",
                boxShadow: "0 24px 64px rgba(0, 0, 0, 0.65), 0 0 42px rgba(245, 223, 150, 0.25)",
                transform: letterCloser ? "scale(1)" : "scale(0.55)",
                opacity: letterCloser ? 1 : 0.25,
                transition: "transform 0.65s cubic-bezier(0.2, 0.85, 0.25, 1), opacity 0.45s ease",
              }}
            >
              <div
                style={{
                  width: 48,
                  height: 48,
                  margin: "0 auto 14px",
                  borderRadius: "50%",
                  background: "radial-gradient(circle at 30% 30%, #b92b34, #6e1219)",
                  border: "2px solid #d4af37",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#f5df96",
                  fontFamily: "var(--font-display)",
                  fontWeight: 800,
                }}
              >
                ★
              </div>

              <h1
                className="font-display"
                style={{
                  margin: "0 0 16px",
                  fontSize: "clamp(1.4rem, 3.5vw, 1.95rem)",
                  color: "#7e1922",
                }}
              >
                {data.title}
              </h1>

              <div
                style={{
                  fontSize: "1.12rem",
                  lineHeight: 1.75,
                  whiteSpace: "pre-wrap",
                  color: "#2b2117",
                  fontWeight: 500,
                }}
              >
                {data.message}
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "center", gap: 12, flexWrap: "wrap" }}>
              <span className="badge badge-success">Final Surprise Revealed</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={replayExperience}>
                <RotateCcw size={14} />
                Replay 7-Star Entrance
              </button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
};
