import React, { useState } from "react";
import { Check, Copy, X } from "lucide-react";
import type { EmailPreviewsResponse } from "../../types";

interface Props {
  previews: EmailPreviewsResponse;
  onClose: () => void;
}

export const EmailPreviewModal: React.FC<Props> = ({ previews, onClose }) => {
  const [mode, setMode] = useState<"html" | "text">("html");
  const [copiedTag, setCopiedTag] = useState<string | null>(null);

  const copyField = async (tag: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedTag(tag);
    setTimeout(() => setCopiedTag((cur) => (cur === tag ? null : cur)), 1500);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Campaign Email Previews"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 50,
        background: "rgba(3, 6, 14, 0.84)",
        padding: 16,
        overflowY: "auto",
        display: "flex",
        justifyContent: "center",
        alignItems: "flex-start",
      }}
    >
      <div className="mystery-card" style={{ width: "100%", maxWidth: 860, margin: "20px auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
          <div>
            <h2 className="font-display" style={{ margin: 0, color: "var(--gold-bright)" }}>
              Email Previews
            </h2>
            <p style={{ margin: "4px 0 0", color: "var(--muted)", fontSize: "0.88rem" }}>
              Verify every recipient's name, unique link, and secrecy before sending.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className={`btn btn-sm ${mode === "html" ? "btn-gold" : "btn-ghost"}`}
              onClick={() => setMode("html")}
            >
              HTML View
            </button>
            <button
              type="button"
              className={`btn btn-sm ${mode === "text" ? "btn-gold" : "btn-ghost"}`}
              onClick={() => setMode("text")}
            >
              Plain Text Fallback
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={onClose} aria-label="Close previews">
              <X size={16} />
              Close
            </button>
          </div>
        </div>

        <h3 style={{ color: "var(--gold-bright)", marginBottom: 10 }}>
          Participant Emails ({previews.participant_previews.length})
        </h3>

        <div style={{ display: "grid", gap: 14, marginBottom: 26 }}>
          {previews.participant_previews.map((item) => (
            <div
              key={item.participant_id}
              style={{
                padding: 14,
                borderRadius: 12,
                border: "1px solid rgba(212,175,55,0.25)",
                background: "rgba(6, 11, 24, 0.7)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                <strong>
                  {item.name} &lt;{item.email}&gt;
                </strong>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  <span className="badge badge-gold">Letter: {item.letter}</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => copyField(`subj-${item.participant_id}`, item.subject)}
                  >
                    {copiedTag === `subj-${item.participant_id}` ? <Check size={13} /> : <Copy size={13} />}
                    Subject
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => copyField(`link-${item.participant_id}`, item.link)}
                  >
                    {copiedTag === `link-${item.participant_id}` ? <Check size={13} /> : <Copy size={13} />}
                    Link
                  </button>
                  <button
                    type="button"
                    className="btn btn-gold btn-sm"
                    onClick={() => copyField(`body-${item.participant_id}`, item.text_body)}
                  >
                    {copiedTag === `body-${item.participant_id}` ? <Check size={13} /> : <Copy size={13} />}
                    Copy Email Text
                  </button>
                </div>
              </div>
              <div style={{ fontSize: "0.85rem", color: "var(--muted)", marginBottom: 10 }}>
                Subject: <span style={{ color: "var(--ivory)" }}>{item.subject}</span>
              </div>
              {mode === "html" ? (
                <div
                  style={{ borderRadius: 10, overflow: "hidden", border: "1px solid rgba(255,255,255,0.1)" }}
                  dangerouslySetInnerHTML={{ __html: item.html_body }}
                />
              ) : (
                <pre
                  style={{
                    whiteSpace: "pre-wrap",
                    margin: 0,
                    padding: 12,
                    borderRadius: 8,
                    background: "#050912",
                    fontSize: "0.84rem",
                  }}
                >
                  {item.text_body}
                </pre>
              )}
            </div>
          ))}
        </div>

        <h3 style={{ color: "var(--gold-bright)", marginBottom: 10 }}>Senior QA Final-Link Email</h3>
        <div
          style={{
            padding: 14,
            borderRadius: 12,
            border: "1px solid rgba(74,222,128,0.3)",
            background: "rgba(6, 11, 24, 0.7)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
            <strong>
              {previews.senior_qa_preview.name} &lt;{previews.senior_qa_preview.email || "No email set"}&gt;
            </strong>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => copyField("sqa-subj", previews.senior_qa_preview.subject)}
              >
                {copiedTag === "sqa-subj" ? <Check size={13} /> : <Copy size={13} />}
                Subject
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => copyField("sqa-link", previews.senior_qa_preview.link)}
              >
                {copiedTag === "sqa-link" ? <Check size={13} /> : <Copy size={13} />}
                Link
              </button>
              <button
                type="button"
                className="btn btn-gold btn-sm"
                onClick={() => copyField("sqa-body", previews.senior_qa_preview.text_body)}
              >
                {copiedTag === "sqa-body" ? <Check size={13} /> : <Copy size={13} />}
                Copy Email Text
              </button>
            </div>
          </div>
          <div style={{ fontSize: "0.85rem", color: "var(--muted)", marginBottom: 10 }}>
            Subject: <span style={{ color: "var(--ivory)" }}>{previews.senior_qa_preview.subject}</span>
          </div>
          {mode === "html" ? (
            <div
              style={{ borderRadius: 10, overflow: "hidden", border: "1px solid rgba(255,255,255,0.1)" }}
              dangerouslySetInnerHTML={{ __html: previews.senior_qa_preview.html_body }}
            />
          ) : (
            <pre
              style={{
                whiteSpace: "pre-wrap",
                margin: 0,
                padding: 12,
                borderRadius: 8,
                background: "#050912",
                fontSize: "0.84rem",
              }}
            >
              {previews.senior_qa_preview.text_body}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
};
