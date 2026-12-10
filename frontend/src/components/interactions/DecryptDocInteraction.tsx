import React, { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { playChime } from "../../utils/sound";
import type { InteractionProps } from "./ScratchCardInteraction";

const CIPHER_SWITCHES = ["Frost Key", "Pine Lock", "Star Seal"];

export const DecryptDocInteraction: React.FC<InteractionProps> = ({
  letter,
  soundEnabled,
  onComplete,
}) => {
  const [engaged, setEngaged] = useState<boolean[]>([false, false, false]);
  const [scanning, setScanning] = useState(false);
  const [decrypted, setDecrypted] = useState(false);

  const toggleSwitch = (index: number) => {
    if (decrypted) return;
    setEngaged((prev) => {
      const copy = [...prev];
      copy[index] = !copy[index];
      return copy;
    });
    playChime(soundEnabled, "step");
  };

  const allEngaged = engaged.every(Boolean);

  const runDecrypt = () => {
    if (decrypted) return;
    // Allow direct click even if user prefers one-click accessibility, or auto-engage switches
    setEngaged([true, true, true]);
    setScanning(true);
    playChime(soundEnabled, "step");
    setTimeout(() => {
      setScanning(false);
      setDecrypted(true);
      playChime(soundEnabled, "reveal");
      onComplete();
    }, 650);
  };

  return (
    <div style={{ textAlign: "center" }}>
      <p style={{ color: "var(--muted)", marginBottom: 16 }}>
        Engage the three North Pole cipher keys, then run the festive dossier scanner.
      </p>

      <div
        style={{
          width: "min(400px, 100%)",
          margin: "0 auto 18px",
          padding: 20,
          borderRadius: 14,
          border: "1px solid rgba(74, 222, 128, 0.35)",
          background: "linear-gradient(180deg, #09151d 0%, #060c14 100%)",
          textAlign: "left",
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12, fontSize: "0.78rem" }}>
          <span style={{ color: "#86efac" }}>FILE // HOLIDAY-ARCHIVE</span>
          <span className={`badge ${decrypted ? "badge-success" : "badge-warning"}`}>
            {decrypted ? "DECRYPTED" : scanning ? "SCANNING..." : "CLASSIFIED"}
          </span>
        </div>

        <div style={{ fontSize: "0.86rem", lineHeight: 1.7, color: "#cbd5e1" }}>
          <div>CLEARANCE: OFFICE MYSTERY UNIT</div>
          <div>
            CIPHER STATUS:{" "}
            {decrypted ? (
              <span style={{ color: "#f5df96", fontWeight: 700 }}>VERIFIED</span>
            ) : (
              <span style={{ background: "#334155", color: "#334155", borderRadius: 4, padding: "0 6px" }}>
                REDACTED
              </span>
            )}
          </div>
          <div style={{ marginTop: 10 }}>
            ASSIGNED TOKEN:{" "}
            {decrypted ? (
              <span
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: "1.9rem",
                  color: "#f5df96",
                  fontWeight: 800,
                  marginLeft: 6,
                }}
              >
                {letter}
              </span>
            ) : (
              <span style={{ color: "#f59e0b" }}>[ LOCKED — ENGAGE KEYS &amp; SCAN ]</span>
            )}
          </div>
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap", marginBottom: 14 }}>
        {CIPHER_SWITCHES.map((name, idx) => (
          <button
            key={name}
            type="button"
            className={`btn btn-sm ${engaged[idx] ? "btn-evergreen" : "btn-ghost"}`}
            aria-pressed={engaged[idx]}
            onClick={() => toggleSwitch(idx)}
            disabled={decrypted}
          >
            {engaged[idx] ? `✓ ${name}` : name}
          </button>
        ))}
      </div>

      <button type="button" className="btn btn-gold" onClick={runDecrypt} disabled={scanning || decrypted}>
        <ShieldCheck size={17} />
        {decrypted
          ? "Dossier Decrypted"
          : scanning
            ? "Decrypting..."
            : allEngaged
              ? "Decrypt Classified File"
              : "Auto-Engage & Decrypt File"}
      </button>
    </div>
  );
};
