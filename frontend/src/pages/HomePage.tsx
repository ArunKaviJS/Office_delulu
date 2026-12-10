import React from "react";
import { Link } from "react-router-dom";
import { Lock, Mail, Sparkles } from "lucide-react";

export const HomePage: React.FC = () => {
  return (
    <main className="mystery-container" style={{ display: "flex", alignItems: "center", minHeight: "90vh" }}>
      <div className="mystery-card" style={{ width: "100%", maxWidth: 680, margin: "0 auto", textAlign: "center", padding: "40px 28px" }}>
        <div className="badge badge-gold" style={{ marginBottom: 18 }}>
          <Sparkles size={14} />
          Office Holiday Mystery
        </div>

        <h1 className="font-display" style={{ fontSize: "clamp(1.8rem, 4vw, 2.7rem)", margin: "0 0 14px", color: "var(--gold-bright)" }}>
          A Christmas Mystery Awaits
        </h1>

        <p style={{ color: "var(--muted)", fontSize: "1.03rem", lineHeight: 1.7, maxWidth: 520, margin: "0 auto 28px" }}>
          Each invited colleague receives a private invitation link by email. Open your personal link
          to complete your festive challenge, uncover your single clue, and bring it when everyone gathers
          in the office.
        </p>

        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
            padding: "12px 18px",
            borderRadius: 12,
            background: "rgba(255,255,255,0.04)",
            border: "1px solid rgba(212,175,55,0.25)",
            color: "var(--ivory)",
            marginBottom: 28,
            fontSize: "0.92rem",
          }}
        >
          <Mail size={18} color="#f5df96" />
          <span>Check your inbox for your unique Secret Santa link.</span>
        </div>

        <div style={{ borderTop: "1px solid rgba(255,255,255,0.08)", paddingTop: 20 }}>
          <Link to="/admin" className="btn btn-ghost btn-sm">
            <Lock size={14} />
            Organizer Admin Dashboard
          </Link>
        </div>
      </div>
    </main>
  );
};
