import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { DoorOpen, Flashlight, Mail, RotateCcw, Sparkles, UtensilsCrossed } from "lucide-react";
import { api, ApiError } from "../api";
import { SoundToggle } from "../components/SoundToggle";
import type { PublicFinalData } from "../types";
import { playChime } from "../utils/sound";

type SceneStage = "outside" | "entering" | "menu" | "table" | "countdown" | "torch";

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
  const [countdown, setCountdown] = useState<number>(5);

  // Motion-only torchlight state for the pitch-black finale
  const [torchPos, setTorchPos] = useState<{ x: number; y: number } | null>(null);
  const [torchActive, setTorchActive] = useState(false);
  const [stepsState, setStepsState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [stepsError, setStepsError] = useState("");
  const torchTimerRef = useRef<number | null>(null);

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

  // Countdown effect: 5 -> 4 -> 3 -> 2 -> 1 -> 0 -> pitch-black torchlight
  useEffect(() => {
    if (stage !== "countdown") return;

    if (countdown <= 0) {
      const doneTimer = window.setTimeout(() => {
        playChime(soundEnabled, "fanfare");
        setTorchActive(false);
        setTorchPos(null);
        setStage("torch");
      }, 650);
      return () => window.clearTimeout(doneTimer);
    }

    const tickTimer = window.setTimeout(() => {
      playChime(soundEnabled, "step");
      setCountdown((c) => c - 1);
    }, 950);
    return () => window.clearTimeout(tickTimer);
  }, [stage, countdown, soundEnabled]);

  // Clean up torch idle timer on unmount
  useEffect(() => {
    return () => {
      if (torchTimerRef.current !== null) {
        window.clearTimeout(torchTimerRef.current);
      }
    };
  }, []);

  const dodgeNonVeg = useCallback((pointerX?: number, pointerY?: number) => {
    const arena = arenaRef.current;
    const btn = nonVegRef.current;
    if (!arena || !btn) {
      setDodgeCount((c) => c + 1);
      return;
    }

    const arenaRect = arena.getBoundingClientRect();
    const btnW = btn.offsetWidth || 160;
    const btnH = btn.offsetHeight || 56;
    const pad = 18;
    const maxX = Math.max(pad, arenaRect.width - btnW - pad);
    const maxY = Math.max(pad, arenaRect.height - btnH - pad);

    let bestX = pad;
    let bestY = pad;
    let bestDist = -1;

    for (let i = 0; i < 14; i++) {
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
    if (distance < 110) {
      dodgeNonVeg(e.clientX, e.clientY);
    }
  };

  const handleOpenDoor = () => {
    if (stage !== "outside") return;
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
    playChime(soundEnabled, "step");

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    setTimeout(
      () => {
        setCountdown(5);
        setStage("countdown");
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

  const handleTorchMove = (clientX: number, clientY: number) => {
    setTorchPos({ x: clientX, y: clientY });
    setTorchActive(true);
    if (torchTimerRef.current !== null) {
      window.clearTimeout(torchTimerRef.current);
    }
    // Torchlight turns off as soon as cursor stops moving
    torchTimerRef.current = window.setTimeout(() => {
      setTorchActive(false);
    }, 340);
  };

  const replayExperience = () => {
    if (torchTimerRef.current !== null) {
      window.clearTimeout(torchTimerRef.current);
    }
    setStage("outside");
    setClocheLifted(false);
    setCountdown(5);
    setTorchActive(false);
    setTorchPos(null);
    setNonVegPos(null);
    setDodgeCount(0);
  };

  if (loading) {
    return (
      <main className="mystery-container" style={{ maxWidth: 1220, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div className="mystery-card" style={{ width: "100%", maxWidth: 720, textAlign: "center", padding: 48 }}>
          <p style={{ color: "var(--muted)", fontSize: "1.1rem" }}>Arriving at your 7-star holiday reservation...</p>
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="mystery-container" style={{ maxWidth: 1220, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div className="mystery-card" style={{ width: "100%", maxWidth: 680, textAlign: "center", padding: 44 }}>
          <h1 className="font-display" style={{ color: "var(--gold-bright)", marginTop: 0 }}>
            Reservation Unavailable
          </h1>
          <p style={{ color: "var(--muted)", fontSize: "1.05rem" }}>
            {error || "This final link is invalid, expired, or has been revoked."}
          </p>
        </div>
      </main>
    );
  }

  // STAGE 5: Pitch-Black Full-Screen Torchlight Mode (lights up ONLY while cursor moves)
  if (stage === "torch") {
    const darknessBackground =
      torchActive && torchPos
        ? `radial-gradient(circle 185px at ${torchPos.x}px ${torchPos.y}px, rgba(255, 240, 190, 0.06) 0%, rgba(0, 0, 0, 0.45) 52%, rgba(0, 0, 0, 0.985) 86%, #000000 100%)`
        : "#000000";

    return (
      <div
        data-testid="torch-stage"
        data-torch-active={torchActive ? "true" : "false"}
        onPointerMove={(e) => handleTorchMove(e.clientX, e.clientY)}
        onTouchMove={(e) => {
          const touch = e.touches[0];
          if (touch) handleTorchMove(touch.clientX, touch.clientY);
        }}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 60,
          background: "#000000",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "clamp(110px, 16vh, 150px) 20px clamp(150px, 22vh, 190px)",
          overflow: "hidden",
          cursor: "crosshair",
          userSelect: "none",
        }}
      >
        {/* Hidden Surprise Letter underneath darkness */}
        <div
          style={{
            width: "100%",
            maxWidth: 680,
            padding: "clamp(18px, 3vw, 36px)",
            borderRadius: 20,
            background: "linear-gradient(180deg, #fbf4e2 0%, #efe0be 100%)",
            color: "#221810",
            border: "3px solid #c9a13b",
            textAlign: "center",
          }}
        >
          <div
            style={{
              width: 40,
              height: 40,
              margin: "0 auto 10px",
              borderRadius: "50%",
              background: "radial-gradient(circle at 30% 30%, #b92b34, #6e1219)",
              border: "2px solid #d4af37",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#f5df96",
              fontFamily: "var(--font-display)",
              fontSize: "1.35rem",
              fontWeight: 800,
            }}
          >
            ★
          </div>

          <h1
            className="font-display"
            style={{
              margin: "0 0 10px",
              fontSize: "clamp(1.35rem, 3.2vw, 1.9rem)",
              color: "#7e1922",
            }}
          >
            {data.title}
          </h1>

          <div
            style={{
              fontSize: "clamp(1rem, 1.9vw, 1.2rem)",
              lineHeight: 1.55,
              whiteSpace: "pre-wrap",
              color: "#2b2117",
              fontWeight: 500,
            }}
          >
            {data.message}
          </div>
          <div
            style={{
              marginTop: 14,
              padding: "10px 14px",
              borderRadius: 14,
              background: "rgba(126, 25, 34, 0.08)",
              border: "1px dashed #c9a13b",
              fontSize: "clamp(0.92rem, 1.7vw, 1.05rem)",
              lineHeight: 1.55,
              color: "#3a2a1a",
            }}
          >
            {data.gift_hidden ? (
              <>
                The code and PIN were shown <b>only once</b> and are now hidden. Use the ones you saved. You can still
                get the steps by email with the button below.
              </>
            ) : (
              <>
                Shine your torch around the edges of this screen. You will find a <b>16-digit code</b> and a{" "}
                <b>6-digit PIN</b> - that is your surprise!
                <div
                  role="alert"
                  style={{
                    margin: "10px 0",
                    padding: "8px 12px",
                    borderRadius: 10,
                    background: "#7e1922",
                    color: "#fff4d6",
                    fontWeight: 700,
                  }}
                >
                  ⚠ ONE-TIME VIEW ONLY. Write both down carefully in your phone and double-check every digit. After you tap
                  the button below, the code and PIN disappear forever - don't miss it!
                </div>
                When both are saved, tap the button at the bottom to get the steps by email.
              </>
            )}
          </div>
        </div>

        {/* Hidden gift card code and PIN in opposite corners - visible only under the torch */}
        {data.gift_code && (
          <div
            data-testid="gift-code"
            style={{
              position: "fixed",
              left: "clamp(14px, 3vw, 40px)",
              top: "clamp(62px, 8vh, 80px)",
              zIndex: 61,
              color: "#ffe9a8",
              fontFamily: "ui-monospace, Consolas, monospace",
              textAlign: "left",
              textShadow: "0 0 12px rgba(255, 215, 90, 0.9)",
            }}
          >
            <div style={{ fontSize: "0.8rem", letterSpacing: "0.2em" }}>CODE</div>
            <div style={{ fontSize: "clamp(1.05rem, 2.6vw, 1.6rem)", fontWeight: 800, letterSpacing: "0.08em" }}>
              {data.gift_code}
            </div>
          </div>
        )}
        {data.gift_pin && (
          <div
            data-testid="gift-pin"
            style={{
              position: "fixed",
              right: "clamp(14px, 3vw, 40px)",
              bottom: "clamp(84px, 11vh, 110px)",
              zIndex: 61,
              color: "#ffe9a8",
              fontFamily: "ui-monospace, Consolas, monospace",
              textAlign: "right",
              textShadow: "0 0 12px rgba(255, 215, 90, 0.9)",
            }}
          >
            <div style={{ fontSize: "0.8rem", letterSpacing: "0.2em" }}>PIN</div>
            <div style={{ fontSize: "clamp(1.05rem, 2.6vw, 1.6rem)", fontWeight: 800, letterSpacing: "0.12em" }}>
              {data.gift_pin}
            </div>
          </div>
        )}

        {/* Bottom button: mails the District steps (above the darkness, always visible) */}
        <div
          style={{
            position: "fixed",
            left: 16,
            right: 16,
            bottom: 18,
            zIndex: 65,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 6,
          }}
        >
          <button
            type="button"
            className="btn btn-gold"
            disabled={stepsState === "sending"}
            onClick={async () => {
              if (
                !data.gift_hidden &&
                (data.gift_code || data.gift_pin) &&
                !window.confirm(
                  "Did you save the 16-digit code AND the 6-digit PIN in your phone?\n\nAfter this they will be hidden forever."
                )
              )
                return;
              setStepsState("sending");
              setStepsError("");
              try {
                await api.sendFinalSteps(token);
                setStepsState("sent");
                setData((d) => (d ? { ...d, gift_code: null, gift_pin: null, gift_hidden: true } : d));
              } catch (err) {
                setStepsState("error");
                setStepsError(err instanceof ApiError ? err.message : "Could not send. Try again.");
              }
            }}
          >
            <Mail size={16} />
            {stepsState === "sending" ? "Sending..." : stepsState === "sent" ? "Send the steps again" : data.gift_hidden ? "Email me the steps" : "I saved them - email me the steps"}
          </button>
          {stepsState === "sent" && (
            <span role="status" style={{ color: "#bff0c8", fontSize: "0.88rem", background: "rgba(0,0,0,0.6)", padding: "4px 10px", borderRadius: 8 }}>
              Sent as a new mail! Check your Inbox (and Junk / Spam).
            </span>
          )}
          {stepsState === "error" && (
            <span role="alert" style={{ color: "#ffb4b4", fontSize: "0.88rem", background: "rgba(0,0,0,0.6)", padding: "4px 10px", borderRadius: 8 }}>
              {stepsError}
            </span>
          )}
        </div>

        {/* Pitch-Black Darkness Overlay with Moving Torch Spotlight */}
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            inset: 0,
            pointerEvents: "none",
            background: darknessBackground,
            transition: torchActive ? "none" : "background 0.28s ease",
            zIndex: 62,
          }}
        />

        {/* Visible Hint Banner & Subtle Replay Control above Darkness */}
        <div
          style={{
            position: "fixed",
            top: 16,
            left: 16,
            right: 16,
            zIndex: 65,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
            pointerEvents: "none",
          }}
        >
          <div
            role="status"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "8px 14px",
              borderRadius: 999,
              background: "rgba(18, 22, 34, 0.78)",
              border: "1px solid rgba(245, 223, 150, 0.38)",
              color: "#f5df96",
              fontSize: "0.86rem",
            }}
          >
            <Flashlight size={16} />
            <span>
              Hint: The lights went out! Keep moving your mouse (or finger) to shine your torchlight — stop moving and it turns black.
            </span>
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ pointerEvents: "auto", opacity: 0.75 }}
            onClick={replayExperience}
          >
            <RotateCcw size={14} />
            Replay
          </button>
        </div>
      </div>
    );
  }

  return (
    <main
      className="mystery-container"
      style={{
        maxWidth: 1240,
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        padding: "16px 16px 28px",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <span className="badge badge-gold" style={{ fontSize: "0.84rem", padding: "5px 12px" }}>
          <UtensilsCrossed size={15} />
          ★★★★★★★ The Taj Mahal Palace
        </span>
        <SoundToggle enabled={soundEnabled} onToggle={() => setSoundEnabled((v) => !v)} />
      </div>

      <section
        className="mystery-card"
        style={{
          flex: 1,
          width: "100%",
          minHeight: "calc(100vh - 96px)",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "clamp(20px, 3.2vw, 44px)",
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
            letterSpacing: "0.2em",
            textTransform: "uppercase",
            fontSize: "0.86rem",
            margin: "0 0 8px",
          }}
        >
          VIP Reservation for Sathish Kumar
        </p>

        {/* STAGE 1: Outside 7-Star Restaurant Entrance + Grand Doors */}
        {(stage === "outside" || stage === "entering") && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "100%" }}>
            <h1
              className="font-display"
              style={{ fontSize: "clamp(1.8rem, 4.2vw, 2.85rem)", color: "var(--gold-bright)", margin: "0 0 10px" }}
            >
              {stage === "entering" ? "Stepping Inside The Taj Mahal Palace..." : "Welcome to The Taj Mahal Palace"}
            </h1>
            <p style={{ color: "var(--muted)", maxWidth: 580, margin: "0 auto 22px", lineHeight: 1.6, fontSize: "1.05rem" }}>
              {stage === "entering"
                ? "The grand golden doors swing wide as candlelight greets you inside..."
                : "You arrive along the glowing red carpet before a grand 7-star Christmas restaurant."}
            </p>

            {/* Grand Full-Scale Palace Doors */}
            <div
              onClick={handleOpenDoor}
              style={{
                width: "min(760px, 100%)",
                height: "clamp(300px, 52vh, 490px)",
                margin: "0 auto 24px",
                borderRadius: "240px 240px 18px 18px",
                border: "4px solid var(--gold)",
                background:
                  "radial-gradient(circle at 50% 42%, #fef08a 0%, #92400e 44%, #1a1010 100%)",
                position: "relative",
                overflow: "hidden",
                boxShadow: "0 0 65px rgba(245, 223, 150, 0.34)",
                transform: stage === "entering" ? "scale(1.05)" : "scale(1)",
                transition: "transform 1s ease-in-out",
                cursor: stage === "outside" ? "pointer" : "default",
              }}
            >
              {/* 7 stars arch */}
              <div
                aria-hidden="true"
                style={{
                  position: "absolute",
                  top: 22,
                  left: 0,
                  right: 0,
                  color: "#fde68a",
                  fontSize: "clamp(1rem, 2vw, 1.35rem)",
                  letterSpacing: 10,
                  zIndex: 4,
                  textShadow: "0 2px 10px rgba(0,0,0,0.85)",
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
                  fontSize: "clamp(1.3rem, 2.6vw, 1.85rem)",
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
                  width: "min(200px, 34%)",
                  height: "20%",
                  background: "linear-gradient(180deg, #991b1b, #450a0a)",
                  clipPath: "polygon(22% 0, 78% 0, 100% 100%, 0 100%)",
                  borderTop: "2px solid var(--gold)",
                  zIndex: 3,
                }}
              />

              {/* Left Door */}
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
              >
                <div
                  style={{
                    position: "absolute",
                    right: 16,
                    top: "52%",
                    transform: "translateY(-50%)",
                    width: 14,
                    height: 54,
                    borderRadius: 999,
                    background: "linear-gradient(180deg, #fef08a, #b78c24)",
                    boxShadow: "0 0 12px rgba(245, 223, 150, 0.5)",
                  }}
                />
              </div>

              {/* Right Door */}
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
              >
                <div
                  style={{
                    position: "absolute",
                    left: 16,
                    top: "52%",
                    transform: "translateY(-50%)",
                    width: 14,
                    height: 54,
                    borderRadius: 999,
                    background: "linear-gradient(180deg, #fef08a, #b78c24)",
                    boxShadow: "0 0 12px rgba(245, 223, 150, 0.5)",
                  }}
                />
              </div>
            </div>

            <button
              type="button"
              className="btn btn-gold"
              style={{ padding: "16px 36px", fontSize: "1.12rem" }}
              onClick={handleOpenDoor}
              disabled={stage === "entering"}
            >
              <DoorOpen size={20} />
              {stage === "entering" ? "Opening the Door..." : "Open the Door"}
            </button>
          </div>
        )}

        {/* STAGE 2: Inside Restaurant — Full-Size Veg or Non-Veg Arena */}
        {stage === "menu" && (
          <div style={{ width: "100%" }}>
            <h1
              className="font-display"
              style={{ fontSize: "clamp(1.8rem, 4.2vw, 2.7rem)", color: "var(--gold-bright)", margin: "0 0 10px" }}
            >
              Good Evening — Veg or Non-Veg?
            </h1>
            <p style={{ color: "var(--muted)", maxWidth: 560, margin: "0 auto 14px", lineHeight: 1.6, fontSize: "1.05rem" }}>
              Before our chef serves your private table, select tonight&apos;s dining preference:
            </p>

            {/* Only appears after the user actually chases Non-Veg */}
            <div
              aria-live="polite"
              style={{
                minHeight: 28,
                marginBottom: 14,
                color: "#fde68a",
                fontWeight: 500,
                fontSize: "1rem",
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
                width: "100%",
                minHeight: "clamp(300px, 50vh, 470px)",
                borderRadius: 20,
                border: "1px solid rgba(212, 175, 55, 0.35)",
                background: "rgba(8, 12, 22, 0.65)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "clamp(20px, 5vw, 56px)",
                padding: 24,
                overflow: "hidden",
              }}
            >
              <button
                type="button"
                className="btn btn-evergreen"
                style={{
                  padding: "18px 44px",
                  fontSize: "1.22rem",
                  border: "2px solid var(--gold)",
                  boxShadow: "0 0 28px rgba(30, 98, 70, 0.6)",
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
                        padding: "18px 40px",
                        fontSize: "1.2rem",
                        transition: "left 0.15s ease-out, top 0.15s ease-out",
                        zIndex: 3,
                      }
                    : {
                        padding: "18px 40px",
                        fontSize: "1.2rem",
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

        {/* STAGE 3: Chose Veg -> Funny note + Large Covered Food Dish */}
        {stage === "table" && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "100%" }}>
            <h1
              className="font-display"
              style={{ fontSize: "clamp(1.75rem, 4vw, 2.6rem)", color: "var(--gold-bright)", margin: "0 0 10px" }}
            >
              Sorry for That — You Have Chosen Veg!
            </h1>
            <p style={{ color: "var(--muted)", margin: "0 auto 24px", maxWidth: 560, lineHeight: 1.6, fontSize: "1.05rem" }}>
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
                width: "min(720px, 100%)",
                height: "clamp(300px, 48vh, 440px)",
                margin: "0 auto 24px",
                borderRadius: 22,
                background: "radial-gradient(circle at 50% 35%, #2b1a16 0%, #120b0d 100%)",
                border: "2px solid var(--border-gold)",
                position: "relative",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "flex-end",
                paddingBottom: 44,
                cursor: "pointer",
                overflow: "hidden",
                boxShadow: "0 24px 60px rgba(0, 0, 0, 0.55)",
              }}
            >
              {/* Candlelight */}
              <div
                aria-hidden="true"
                style={{
                  position: "absolute",
                  top: 34,
                  left: "12%",
                  width: 16,
                  height: 24,
                  borderRadius: "50%",
                  background: "radial-gradient(circle, #fef08a, #f59e0b 65%, transparent)",
                  boxShadow: "0 0 32px #f59e0b",
                }}
              />
              <div
                aria-hidden="true"
                style={{
                  position: "absolute",
                  top: 34,
                  right: "12%",
                  width: 16,
                  height: 24,
                  borderRadius: "50%",
                  background: "radial-gradient(circle, #fef08a, #f59e0b 65%, transparent)",
                  boxShadow: "0 0 32px #f59e0b",
                }}
              />

              {/* Small letter resting on the plate */}
              <div
                style={{
                  width: 170,
                  height: 98,
                  borderRadius: 8,
                  background: "linear-gradient(180deg, #faf3e0, #e6d3a7)",
                  border: "2px solid #b78c24",
                  position: "absolute",
                  bottom: 62,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#7e1922",
                  fontFamily: "var(--font-display)",
                  fontSize: "0.95rem",
                  fontWeight: 700,
                  boxShadow: "0 8px 20px rgba(0,0,0,0.45)",
                }}
              >
                ★ LETTER ★
              </div>

              {/* Silver Dome Cover */}
              <div
                style={{
                  width: "min(300px, 68%)",
                  height: "clamp(130px, 22vh, 175px)",
                  borderRadius: "150px 150px 12px 12px",
                  background:
                    "linear-gradient(135deg, #f8fafc 0%, #cbd5e1 35%, #64748b 78%, #94a3b8 100%)",
                  border: "2px solid #e2e8f0",
                  position: "relative",
                  zIndex: 2,
                  transform: clocheLifted ? "translateY(-140px) scale(0.92)" : "translateY(0)",
                  opacity: clocheLifted ? 0 : 1,
                  transition: "transform 0.6s ease, opacity 0.45s ease",
                  boxShadow: "0 18px 36px rgba(0,0,0,0.6)",
                }}
              >
                <div
                  style={{
                    width: 30,
                    height: 18,
                    borderRadius: "50%",
                    background: "linear-gradient(135deg, #f5df96, #b78c24)",
                    border: "1px solid #fffbeb",
                    position: "absolute",
                    top: -15,
                    left: "50%",
                    transform: "translateX(-50%)",
                  }}
                />
              </div>

              {/* Porcelain Plate */}
              <div
                style={{
                  width: "min(360px, 82%)",
                  height: 30,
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
              style={{ padding: "16px 34px", fontSize: "1.1rem" }}
              onClick={handleLiftCover}
              disabled={clocheLifted}
            >
              <Sparkles size={19} />
              {clocheLifted ? "Opening Covered Food..." : "Open Covered Food"}
            </button>
          </div>
        )}

        {/* STAGE 4: Countdown 5 -> 4 -> 3 -> 2 -> 1 -> 0 */}
        {stage === "countdown" && (
          <div style={{ padding: "24px 12px" }}>
            <p style={{ color: "var(--muted)", fontSize: "1.15rem", margin: "0 0 18px" }}>
              Get ready... unveiling your final surprise in
            </p>
            <div
              data-testid="countdown-number"
              className="letter-medallion"
              style={{
                width: "clamp(160px, 24vw, 220px)",
                height: "clamp(160px, 24vw, 220px)",
                fontSize: "clamp(4.5rem, 9vw, 6.5rem)",
              }}
            >
              {countdown}
            </div>
            <p style={{ color: "var(--gold-bright)", marginTop: 24, fontSize: "1.05rem" }}>
              Keep your eyes on the screen...
            </p>
          </div>
        )}
      </section>
    </main>
  );
};
