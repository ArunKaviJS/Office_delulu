import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { RotateCcw, Sparkles, UtensilsCrossed } from "lucide-react";
import { api, ApiError } from "../api";
import { SoundToggle } from "../components/SoundToggle";
import type { PublicFinalData } from "../types";
import { playChime } from "../utils/sound";

type SceneStage = "entrance" | "doors_opening" | "table" | "letter_zoomed";

const MOCK_QUIPS = [
  "Nice try! Chef strictly forbids Non-Veg tonight!",
  "Too slow! Cursor cannot catch the Non-Veg button!",
  "Nope! Only green vibes behind this door!",
  "Error 404: Non-Veg ran away from the menu!",
  "Quit chasing me and click Veg already!",
  "QA warning: Non-Veg button failed clickability check!",
];

export const FinalPage: React.FC = () => {
  const { token = "" } = useParams<{ token: string }>();
  const [data, setData] = useState<PublicFinalData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(false);

  const [stage, setStage] = useState<SceneStage>("entrance");
  const [clocheLifted, setClocheLifted] = useState(false);
  const [letterCloser, setLetterCloser] = useState(false);

  // Runaway Non-Veg button state
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const nonVegRef = useRef<HTMLButtonElement | null>(null);
  const [nonVegPos, setNonVegPos] = useState<{ x: number; y: number } | null>(null);
  const [mockIndex, setMockIndex] = useState(-1);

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
      setMockIndex((prev) => (prev + 1) % MOCK_QUIPS.length);
      return;
    }

    const arenaRect = arena.getBoundingClientRect();
    const btnW = btn.offsetWidth || 130;
    const btnH = btn.offsetHeight || 46;
    const pad = 12;
    const maxX = Math.max(pad, arenaRect.width - btnW - pad);
    const maxY = Math.max(pad, arenaRect.height - btnH - pad);

    let bestX = pad;
    let bestY = pad;
    let bestDist = -1;

    // Pick a candidate spot far from the current pointer
    for (let i = 0; i < 10; i++) {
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
    setMockIndex((prev) => (prev + 1) % MOCK_QUIPS.length);
  }, []);

  const handleArenaPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stage !== "entrance") return;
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

  const handleChooseVeg = () => {
    playChime(soundEnabled, "step");
    setStage("doors_opening");
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    setTimeout(
      () => {
        setStage("table");
      },
      prefersReduced ? 100 : 1050
    );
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
    setStage("entrance");
    setClocheLifted(false);
    setLetterCloser(false);
    setNonVegPos(null);
    setMockIndex(-1);
  };

  if (loading) {
    return (
      <main className="mystery-container">
        <div className="mystery-card" style={{ maxWidth: 680, margin: "48px auto", textAlign: "center" }}>
          <p style={{ color: "var(--muted)" }}>Setting your private holiday table...</p>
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
          Le Mystère Noël Bistro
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
            "radial-gradient(circle at top center, rgba(64, 34, 24, 0.92) 0%, rgba(12, 16, 30, 0.97) 75%)",
          borderColor: "rgba(212, 175, 55, 0.5)",
          boxShadow: "0 28px 80px rgba(0, 0, 0, 0.7), 0 0 60px rgba(212, 175, 55, 0.14)",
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
          Reserved Table for {data.recipient_name} &amp; Team
        </p>

        {/* STAGE 1: Restaurant Entrance — Veg vs Runaway Non-Veg */}
        {stage === "entrance" && (
          <div>
            <h1
              className="font-display"
              style={{ fontSize: "clamp(1.6rem, 4vw, 2.35rem)", color: "var(--gold-bright)", margin: "0 0 10px" }}
            >
              Welcome to the Christmas Bistro
            </h1>
            <p style={{ color: "var(--muted)", maxWidth: 500, margin: "0 auto 18px", lineHeight: 1.6 }}>
              Before our maître d&apos; opens the dining room doors, please select tonight&apos;s
              course preference:
            </p>

            {/* Funny mocking message */}
            <div
              aria-live="polite"
              style={{
                minHeight: 28,
                marginBottom: 12,
                color: mockIndex >= 0 ? "#fde68a" : "var(--muted)",
                fontWeight: mockIndex >= 0 ? 600 : 400,
                fontSize: "0.95rem",
              }}
            >
              {mockIndex >= 0
                ? MOCK_QUIPS[mockIndex]
                : "Choose wisely — the chef is watching!"}
            </div>

            {/* Interactive Arena for Veg & Runaway Non-Veg */}
            <div
              ref={arenaRef}
              onPointerMove={handleArenaPointerMove}
              style={{
                position: "relative",
                minHeight: 210,
                borderRadius: 16,
                border: "1px dashed rgba(212, 175, 55, 0.35)",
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
                  boxShadow: "0 0 24px rgba(30, 98, 70, 0.6)",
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
                aria-disabled="true"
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
                        transition: "left 0.16s ease-out, top 0.16s ease-out",
                        zIndex: 3,
                        cursor: "not-allowed",
                      }
                    : {
                        padding: "14px 28px",
                        fontSize: "1.05rem",
                        transition: "left 0.16s ease-out, top 0.16s ease-out",
                        zIndex: 3,
                        cursor: "not-allowed",
                      }
                }
              >
                🍖 Non-Veg
              </button>
            </div>
          </div>
        )}

        {/* STAGE 2: Restaurant Doors Swinging Open */}
        {stage === "doors_opening" && (
          <div>
            <h1 className="font-display" style={{ color: "var(--gold-bright)", margin: "0 0 18px" }}>
              Excellent Choice — Stepping Inside...
            </h1>
            <div
              style={{
                width: "min(360px, 100%)",
                height: 240,
                margin: "0 auto",
                borderRadius: "140px 140px 10px 10px",
                border: "3px solid var(--gold)",
                background: "radial-gradient(circle, #fde68a 0%, #92400e 45%, #1f120b 100%)",
                position: "relative",
                overflow: "hidden",
                boxShadow: "0 0 50px rgba(245, 223, 150, 0.35)",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: 0,
                  width: "50%",
                  background: "linear-gradient(135deg, #4b1d1d, #240d0d)",
                  borderRight: "2px solid var(--gold)",
                  transform: "translateX(-90%)",
                  transition: "transform 0.9s ease-in-out",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  right: 0,
                  width: "50%",
                  background: "linear-gradient(225deg, #4b1d1d, #240d0d)",
                  borderLeft: "2px solid var(--gold)",
                  transform: "translateX(90%)",
                  transition: "transform 0.9s ease-in-out",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#fffbeb",
                  fontFamily: "var(--font-display)",
                  fontSize: "1.25rem",
                  fontWeight: 700,
                }}
              >
                Welcome to Your Table ★
              </div>
            </div>
          </div>
        )}

        {/* STAGE 3: Inside the Restaurant — Silver Food Cover (Cloche) */}
        {stage === "table" && (
          <div>
            <h1 className="font-display" style={{ color: "var(--gold-bright)", margin: "0 0 10px" }}>
              Your Festive Table Awaits
            </h1>
            <p style={{ color: "var(--muted)", margin: "0 auto 24px", maxWidth: 480 }}>
              Candlelight flickers across the dining room. Lift the silver food cover on your plate
              to reveal what sits underneath.
            </p>

            {/* Dining table + Silver Cloche */}
            <div
              role="button"
              tabIndex={0}
              aria-label="Lift silver food cover"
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
              {/* Candle glow dots */}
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

              {/* Small letter resting on plate */}
              <div
                style={{
                  width: 110,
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

              {/* Silver Dome Cloche */}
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
                {/* Handle knob */}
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
              {clocheLifted ? "Revealing Letter..." : "Open Food Cover"}
            </button>
          </div>
        )}

        {/* STAGE 4: Letter Zooms Closer with Admin-Editable Text */}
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
              <span className="badge badge-success">Mystery Unlocked</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={replayExperience}>
                <RotateCcw size={14} />
                Replay Bistro Surprise
              </button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
};
