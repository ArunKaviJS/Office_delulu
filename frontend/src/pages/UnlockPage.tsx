import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Eye, EyeOff, Lock, LockOpen, MailCheck } from "lucide-react";
import { api, ApiError } from "../api";
import { ConfettiBurst } from "../components/ConfettiBurst";
import { playChime } from "../utils/sound";
import { haptic, HAPTIC } from "../utils/haptics";
import type { PublicUnlockData } from "../types";

/** Password-style field: no box count, so the length of the answer is never shown. */
const SecretField: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
}> = ({ label, value, onChange, disabled, autoFocus }) => {
  const [show, setShow] = useState(false);
  return (
    <label style={{ display: "block", textAlign: "left" }}>
      <span style={{ display: "block", color: "var(--gold)", fontSize: "0.8rem", letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: 8 }}>
        {label}
      </span>
      <span style={{ position: "relative", display: "block" }}>
        <input
          className="input"
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          autoFocus={autoFocus}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          style={{ width: "100%", fontSize: "1.2rem", letterSpacing: "0.2em", padding: "14px 48px 14px 14px" }}
        />
        <button
          type="button"
          aria-label={show ? "Hide" : "Show"}
          onClick={() => setShow((v) => !v)}
          style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: 0, color: "var(--muted)", cursor: "pointer" }}
        >
          {show ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </span>
    </label>
  );
};

export const UnlockPage: React.FC = () => {
  const { token = "" } = useParams<{ token: string }>();
  const [state, setState] = useState<PublicUnlockData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [word, setWord] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [shake, setShake] = useState(0);
  const [confetti, setConfetti] = useState(0);

  useEffect(() => {
    api
      .getUnlock(token)
      .then(setState)
      .catch((err) => setError(err instanceof ApiError ? err.message : "This link can't be opened right now."));
  }, [token]);

  const fail = (text: string) => {
    setMsg({ text, ok: false });
    setShake((n) => n + 1);
    haptic(HAPTIC.fail);
  };

  const submitWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!word.trim() || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await api.unlockWord(token, word);
      if (!res.ok) fail(res.message);
      else {
        playChime(true, "reveal");
        setMsg({ text: "The word is correct. One more lock.", ok: true });
      }
      setState(res);
    } catch (err) {
      fail(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const submitName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await api.unlockName(token, word, name);
      if (!res.ok) fail(res.message);
      else {
        setConfetti((n) => n + 1);
        playChime(true, "reveal");
        haptic(HAPTIC.success);
      }
      setState(res);
    } catch (err) {
      fail(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (error) {
    return (
      <main className="mystery-container">
        <div className="mystery-card" style={{ maxWidth: 560, margin: "40px auto", textAlign: "center" }}>
          <h1 className="font-display" style={{ color: "var(--gold-bright)", marginTop: 0 }}>Link Unavailable</h1>
          <p style={{ color: "var(--muted)" }}>{error}</p>
        </div>
      </main>
    );
  }
  if (!state) {
    return (
      <main className="mystery-container">
        <p style={{ textAlign: "center", color: "var(--muted)", marginTop: 60 }}>Opening the last door...</p>
      </main>
    );
  }

  const stage = state.stage;
  return (
    <main className="mystery-container">
      <ConfettiBurst fireKey={confetti} />
      <section key={shake} className={`mystery-card unlock-card ${shake ? "unlock-shake" : ""}`} style={{ maxWidth: 520, margin: "24px auto", textAlign: "center" }}>
        <div className={`unlock-icon ${stage === "done" ? "unlock-icon-open" : ""}`}>
          {stage === "done" ? <MailCheck size={40} /> : stage === "name" ? <LockOpen size={40} /> : <Lock size={40} />}
        </div>
        <p style={{ color: "var(--gold)", letterSpacing: "0.16em", textTransform: "uppercase", fontSize: "0.78rem", margin: "14px 0 6px" }}>
          {stage === "done" ? "Mission complete" : `Lock ${stage === "word" ? "1" : "2"} of 2`}
        </p>
        <h1 className="font-display" style={{ margin: "0 0 10px", color: "var(--ivory)", fontSize: "clamp(1.4rem, 4vw, 2rem)" }}>
          {stage === "word" && "Type the word you found"}
          {stage === "name" && "Who is the one?"}
          {stage === "done" && "The final link is on its way"}
        </h1>

        {stage === "word" && (
          <form onSubmit={submitWord} style={{ display: "grid", gap: 16, marginTop: 18 }}>
            <p style={{ color: "var(--muted)", margin: 0 }}>Combine all your letters together. Do this as a team.</p>
            <SecretField label="The word" value={word} onChange={setWord} disabled={busy} autoFocus />
            <button className="btn btn-primary" type="submit" disabled={busy || !word.trim()}>
              {busy ? "Checking..." : "Unlock"}
            </button>
          </form>
        )}

        {stage === "name" && (
          <form onSubmit={submitName} style={{ display: "grid", gap: 16, marginTop: 18 }}>
            <p style={{ color: "var(--muted)", margin: 0 }}>
              The word points to someone. Type <b>that person's name</b>. If it's right, their final link is mailed to them immediately.
            </p>
            <SecretField label="The name of the one" value={name} onChange={setName} disabled={busy} autoFocus />
            <button className="btn btn-primary" type="submit" disabled={busy || !name.trim()}>
              {busy ? "Sending..." : "Send the final link"}
            </button>
          </form>
        )}

        {stage === "done" && (
          <div style={{ marginTop: 10 }}>
            <p style={{ color: "var(--ivory)", lineHeight: 1.6, fontSize: "1.05rem" }}>
              {state.message || "The final link has been sent."}
            </p>
            <p className="unlock-call">📞 Call them now: "Check your Inbox and Junk / Spam!"</p>
            <p className="unlock-call">💻 Tell them: "Open the final link on a laptop, not on a phone!"</p>
          </div>
        )}

        {msg && stage !== "done" && (
          <p role="status" style={{ marginTop: 16, color: msg.ok ? "#8fe3a5" : "#ff9a9a" }}>{msg.text}</p>
        )}
      </section>
    </main>
  );
};
