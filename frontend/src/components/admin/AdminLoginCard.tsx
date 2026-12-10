import React, { useState } from "react";
import { Lock } from "lucide-react";
import { api, ApiError } from "../../api";

interface Props {
  onSuccess: (username: string) => void;
}

export const AdminLoginCard: React.FC<Props> = ({ onSuccess }) => {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.adminLogin(username, password);
      setPassword("");
      onSuccess(res.username);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Sign-in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mystery-container" style={{ display: "flex", alignItems: "center", minHeight: "88vh" }}>
      <form
        onSubmit={handleSubmit}
        className="mystery-card"
        style={{ width: "100%", maxWidth: 420, margin: "0 auto" }}
      >
        <div style={{ textAlign: "center", marginBottom: 22 }}>
          <div className="badge badge-gold" style={{ marginBottom: 12 }}>
            <Lock size={14} />
            Protected Admin Area
          </div>
          <h1 className="font-display" style={{ margin: 0, color: "var(--gold-bright)", fontSize: "1.6rem" }}>
            Organizer Sign In
          </h1>
        </div>

        {error && (
          <div
            role="alert"
            style={{
              marginBottom: 16,
              padding: "10px 12px",
              borderRadius: 10,
              background: "rgba(185, 28, 28, 0.22)",
              border: "1px solid rgba(248, 113, 113, 0.45)",
              color: "#fecaca",
              fontSize: "0.9rem",
            }}
          >
            {error}
          </div>
        )}

        <div style={{ marginBottom: 14 }}>
          <label className="field-label" htmlFor="admin-username">
            Username
          </label>
          <input
            id="admin-username"
            className="input"
            type="text"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />
        </div>

        <div style={{ marginBottom: 20 }}>
          <label className="field-label" htmlFor="admin-password">
            Password
          </label>
          <input
            id="admin-password"
            className="input"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>

        <button type="submit" className="btn btn-gold" style={{ width: "100%" }} disabled={submitting}>
          {submitting ? "Signing in..." : "Sign In to Admin Dashboard"}
        </button>
      </form>
    </main>
  );
};
