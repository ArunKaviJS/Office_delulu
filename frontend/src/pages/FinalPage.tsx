import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Compass, Sparkles } from "lucide-react";
import { api, ApiError } from "../api";
import { SoundToggle } from "../components/SoundToggle";
import type { PublicFinalData } from "../types";
import { playChime } from "../utils/sound";

export const FinalPage: React.FC = () => {
  const { token = "" } = useParams<{ token: string }>();
  const [data, setData] = useState<PublicFinalData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getFinal(token)
      .then((res) => {
        if (active) setData(res);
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

  const startMission = async () => {
    setOpening(true);
    playChime(soundEnabled, "fanfare");
    try {
      const updated = await api.revealFinal(token);
      setData(updated);
    } catch {
      setData((prev) => (prev ? { ...prev, revealed: true } : prev));
    } finally {
      setOpening(false);
    }
  };

  if (loading) {
    return (
      <main className="mystery-container">
        <div className="mystery-card" style={{ maxWidth: 680, margin: "48px auto", textAlign: "center" }}>
          <p style={{ color: "var(--muted)" }}>Unlocking midnight chamber...</p>
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="mystery-container">
        <div className="mystery-card" style={{ maxWidth: 600, margin: "48px auto", textAlign: "center" }}>
          <h1 className="font-display" style={{ color: "var(--gold-bright)", marginTop: 0 }}>
            Final Dispatch Unavailable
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
          <Sparkles size={14} />
          Final Dispatch
        </span>
        <SoundToggle enabled={soundEnabled} onToggle={() => setSoundEnabled((v) => !v)} />
      </div>

      <section
        className="mystery-card"
        style={{
          maxWidth: 740,
          margin: "12px auto",
          padding: "40px 28px",
          textAlign: "center",
          background:
            "radial-gradient(circle at top center, rgba(35, 56, 107, 0.92) 0%, rgba(10, 16, 34, 0.96) 75%)",
          boxShadow: "0 28px 80px rgba(0, 0, 0, 0.65), 0 0 60px rgba(212, 175, 55, 0.16)",
        }}
      >
        <p style={{ color: "var(--gold)", letterSpacing: "0.18em", textTransform: "uppercase", fontSize: "0.8rem", margin: "0 0 10px" }}>
          For {data.recipient_name} &amp; The Team
        </p>

        <h1 className="font-display" style={{ fontSize: "clamp(1.7rem, 4vw, 2.6rem)", color: "var(--gold-bright)", margin: "0 0 22px" }}>
          {data.title}
        </h1>

        {!data.revealed ? (
          <div>
            {/* Glowing Christmas Portal */}
            <div
              aria-hidden="true"
              style={{
                width: 190,
                height: 230,
                margin: "0 auto 26px",
                borderRadius: "95px 95px 14px 14px",
                border: "3px solid var(--gold)",
                background:
                  "radial-gradient(circle at center, rgba(245, 223, 150, 0.35) 0%, rgba(16, 28, 56, 0.95) 68%)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "0 0 46px rgba(212, 175, 55, 0.35)",
              }}
            >
              <span className="font-display" style={{ fontSize: "3rem", color: "var(--gold-bright)" }}>
                ★
              </span>
            </div>

            <p style={{ color: "var(--muted)", maxWidth: 480, margin: "0 auto 26px", lineHeight: 1.65 }}>
              The team has gathered and pieced together the mystery. When everyone is ready, open the
              final Christmas portal below.
            </p>

            <button
              type="button"
              className="btn btn-gold"
              style={{ padding: "14px 28px", fontSize: "1.05rem" }}
              onClick={startMission}
              disabled={opening}
            >
              <Compass size={19} />
              {opening ? "Opening Portal..." : "Start the Final Mission"}
            </button>
          </div>
        ) : (
          <div>
            <div
              style={{
                width: 92,
                height: 92,
                margin: "0 auto 24px",
                borderRadius: "50%",
                border: "2px solid var(--gold)",
                background: "radial-gradient(circle, rgba(245,223,150,0.32), rgba(20,66,47,0.8))",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "0 0 40px rgba(245, 223, 150, 0.45)",
              }}
            >
              <Compass size={40} color="#f5df96" />
            </div>

            <blockquote
              style={{
                margin: "0 auto 24px",
                maxWidth: 580,
                padding: "24px",
                borderRadius: 16,
                background: "rgba(6, 12, 26, 0.72)",
                border: "1px solid var(--border-gold)",
                fontSize: "1.16rem",
                lineHeight: 1.75,
                color: "var(--ivory)",
              }}
            >
              {data.message}
            </blockquote>

            <div className="badge badge-success">
              Mission Active — Search the Office Together
            </div>
          </div>
        )}
      </section>
    </main>
  );
};
