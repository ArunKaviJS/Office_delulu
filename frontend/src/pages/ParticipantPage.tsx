import React, { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { RotateCcw, Sparkles } from "lucide-react";
import { api, ApiError } from "../api";
import { InteractionStage } from "../components/interactions/InteractionStage";
import { SoundToggle } from "../components/SoundToggle";
import { ConfettiBurst } from "../components/ConfettiBurst";
import { toggleRetro } from "../utils/retroMode";
import type { PublicParticipantData } from "../types";

export const ParticipantPage: React.FC = () => {
  const { token = "" } = useParams<{ token: string }>();
  const [data, setData] = useState<PublicParticipantData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [replaying, setReplaying] = useState(false);
  const [confetti, setConfetti] = useState(0);
  const badgeTaps = useRef<number[]>([]);

  // Touch-friendly secret: tap the badge 7 times within 3 seconds for 8-bit mode
  const onBadgeTap = () => {
    const now = Date.now();
    badgeTaps.current = [...badgeTaps.current.filter((t) => now - t < 3000), now];
    if (badgeTaps.current.length >= 7) {
      badgeTaps.current = [];
      toggleRetro();
    }
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getParticipant(token)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Unable to open this Christmas clue right now."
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

  const handleComplete = async () => {
    setReplaying(false);
    setConfetti((n) => n + 1);
    try {
      const updated = await api.completeParticipant(token);
      setData(updated);
    } catch {
      // Keep local completed UI if backend persistence hits a temporary hiccup
      setData((prev) => (prev ? { ...prev, completed: true } : prev));
    }
  };

  if (loading) {
    return (
      <main className="mystery-container">
        <div className="mystery-card" style={{ maxWidth: 640, margin: "40px auto", textAlign: "center" }}>
          <p style={{ color: "var(--muted)" }}>Unsealing your Christmas clue...</p>
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="mystery-container">
        <div className="mystery-card" style={{ maxWidth: 600, margin: "40px auto", textAlign: "center" }}>
          <h1 className="font-display" style={{ color: "var(--gold-bright)", marginTop: 0 }}>
            Link Unavailable
          </h1>
          <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
            {error || "This invitation link is invalid, expired, or has been revoked."}
          </p>
        </div>
      </main>
    );
  }

  const showCompletedView = data.completed && !replaying;

  return (
    <main className="mystery-container">
      <ConfettiBurst fireKey={confetti} />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, gap: 12, flexWrap: "wrap" }}>
        <span className="badge badge-gold" onClick={onBadgeTap} style={{ userSelect: "none" }}>
          <Sparkles size={14} />
          Private Festive Clue
        </span>
        <SoundToggle enabled={soundEnabled} onToggle={() => setSoundEnabled((v) => !v)} />
      </div>

      <section className="mystery-card" style={{ maxWidth: 700, margin: "0 auto" }}>
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <p style={{ color: "var(--gold)", letterSpacing: "0.14em", textTransform: "uppercase", fontSize: "0.78rem", margin: "0 0 8px" }}>
            Season's Greetings, {data.participant_name}
          </p>
          <h1 className="font-display" style={{ margin: "0 0 8px", fontSize: "clamp(1.45rem, 3.5vw, 2.1rem)", color: "var(--ivory)" }}>
            {data.interaction_label}
          </h1>
          <p style={{ margin: 0, color: "var(--muted)", fontSize: "0.96rem" }}>
            {data.interaction_description}
          </p>
        </div>

        {showCompletedView ? (
          <div style={{ textAlign: "center", padding: "12px 0 8px" }}>
            <div className="letter-medallion" aria-label={`Your assigned letter is ${data.letter}`}>
              {data.letter}
            </div>
            <h2 className="font-display" style={{ color: "var(--gold-bright)", margin: "22px 0 10px", fontSize: "1.45rem" }}>
              Your Assigned Letter
            </h2>
            <p
              style={{
                maxWidth: 440,
                margin: "0 auto 22px",
                padding: "12px 16px",
                borderRadius: 12,
                background: "rgba(212, 175, 55, 0.1)",
                border: "1px solid var(--border-gold)",
                color: "var(--ivory)",
                lineHeight: 1.55,
              }}
            >
              {data.instruction}
            </p>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setReplaying(true)}
            >
              <RotateCcw size={14} />
              Replay Festive Challenge
            </button>
          </div>
        ) : (
          <InteractionStage
            interactionType={data.interaction_type}
            letter={data.letter}
            soundEnabled={soundEnabled}
            onComplete={handleComplete}
          />
        )}
      </section>
    </main>
  );
};
