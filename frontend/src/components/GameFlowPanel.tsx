import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Copy, Eye, KeyRound, RefreshCw, Send } from "lucide-react";
import { api, ApiError } from "../api";
import type { BroadcastKind, BroadcastPreview, FinalMailsPreview, UnlockAdminInfo } from "../types";

type StepId = "alert_1" | "alert_2" | "alert_3" | "checker" | "letters" | "final_mails";

const STEPS: Array<{ id: StepId; short: string; title: string }> = [
  { id: "alert_1", short: "Alert 1", title: "Alert 1 - Something is coming" },
  { id: "alert_2", short: "Alert 2", title: "Alert 2 - Get together, find the one" },
  { id: "alert_3", short: "Alert 3", title: "Alert 3 - Are you ready?" },
  { id: "letters", short: "Letter links", title: "Letter links + unlock link (one mail)" },
  { id: "checker", short: "Final link", title: "Final link - who gets it, code & PIN" },
  { id: "final_mails", short: "Last mail", title: "Last mail - final link mail + surprise steps mail" },
];

/** Admin panel: the game's mails in order, each checkable/editable, then the final link checker. */
export const GameFlowPanel: React.FC<{
  campaignId: string;
  outlookConnected: boolean;
  participantsComplete?: boolean;
  participantCount?: number;
}> = ({ campaignId, outlookConnected, participantsComplete = true, participantCount }) => {
  const [info, setInfo] = useState<UnlockAdminInfo | null>(null);
  const [step, setStep] = useState<StepId>("alert_1");
  const [proof, setProof] = useState("");
  const [customProof, setCustomProof] = useState("");
  const [preview, setPreview] = useState<BroadcastPreview | null>(null);
  const [editSubject, setEditSubject] = useState("");
  const [editBody, setEditBody] = useState("");
  const [targetName, setTargetName] = useState("");
  const [targetEmail, setTargetEmail] = useState("");
  const [answerName, setAnswerName] = useState("");
  const [giftCode, setGiftCode] = useState("");
  const [giftPin, setGiftPin] = useState("");
  const [districtLink, setDistrictLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [sentSteps, setSentSteps] = useState<Partial<Record<StepId, boolean>>>({});

  const isMail = step !== "letters" && step !== "checker" && step !== "final_mails";
  const [finalMails, setFinalMails] = useState<FinalMailsPreview | null>(null);
  useEffect(() => {
    if (step !== "final_mails") return;
    setFinalMails(null);
    api.previewFinalMails(campaignId).then(setFinalMails).catch((e) =>
      setNote({ ok: false, text: e instanceof ApiError ? e.message : "Could not load the mails." })
    );
  }, [step, campaignId]);
  const kind = (isMail ? step : "alert_1") as BroadcastKind;

  const applyInfo = (res: UnlockAdminInfo) => {
    setInfo(res);
    setTargetName(res.target_name ?? "");
    setTargetEmail(res.target_email ?? "");
    setAnswerName(res.answer_name ?? "");
    setGiftCode(res.gift_code ?? "");
    setGiftPin(res.gift_pin ?? "");
    setDistrictLink(res.district_link ?? "");
  };

  const load = useCallback(async () => {
    try {
      const res = await api.getUnlockAdmin(campaignId);
      applyInfo(res);
      setProof((p) => p || res.proof_options[0] || "");
    } catch (err) {
      setNote({ ok: false, text: err instanceof ApiError ? err.message : "Could not load." });
    }
  }, [campaignId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Keep "Send to all N" in step with the participant list as people are added or removed.
  useEffect(() => {
    if (participantCount === undefined) return;
    api
      .getUnlockAdmin(campaignId)
      .then((res) => setInfo((prev) => (prev ? { ...prev, recipient_count: res.recipient_count } : res)))
      .catch(() => undefined);
  }, [participantCount, campaignId]);

  // Fill the editor with the saved (or default) text when the step changes.
  useEffect(() => {
    if (!isMail) return;
    const t = info?.templates?.[kind];
    if (t) {
      setEditSubject(t.subject);
      setEditBody(t.body);
    }
  }, [info, kind, isMail]);

  const saved = isMail ? info?.templates?.[kind] : undefined;
  const dirty = !!saved && (saved.subject !== editSubject || saved.body !== editBody);
  const effectiveProof = proof === "__custom" ? customProof : proof;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setNote(null);
    try {
      await fn();
    } catch (err) {
      setNote({ ok: false, text: err instanceof ApiError ? err.message : "Something went wrong." });
    } finally {
      setBusy(false);
    }
  };

  const goTo = (id: StepId) => {
    setStep(id);
    setPreview(null);
    setNote(null);
  };

  const saveTemplate = (reset: boolean) =>
    run(async () => {
      applyInfo(await api.saveBroadcastTemplate(campaignId, kind, reset ? null : editSubject, reset ? null : editBody));
      setPreview(null);
      setNote({ ok: true, text: reset ? "Reset to the default text." : "Mail text saved." });
    });

  const doPreview = () =>
    run(async () => {
      setPreview(await api.previewBroadcast(campaignId, kind, effectiveProof));
    });

  const doSend = () => {
    const label = STEPS.find((s) => s.id === step)?.title ?? kind;
    if (!window.confirm(`Send "${label}" to all ${info?.recipient_count ?? ""} participants now?`)) return;
    void run(async () => {
      const res = await api.sendBroadcast(campaignId, kind, effectiveProof);
      const failed = res.results.filter((r) => !r.success);
      if (!failed.length) setSentSteps((s) => ({ ...s, [step]: true }));
      setNote({
        ok: failed.length === 0,
        text:
          `Sent ${res.sent} of ${res.sent + res.failed}.` +
          (failed.length ? ` Failed: ${failed.map((f) => `${f.name} (${f.error_summary})`).join(", ")}` : ""),
      });
    });
  };

  const renewAllLinks = () => {
    if (
      !window.confirm(
        "Make NEW links for everyone?\n\nEvery letter link, the unlock link and the final link already sent will STOP working. " +
          "No mail is sent now - send the letter links afterwards so players get the new ones."
      )
    )
      return;
    void run(async () => {
      const res = await api.renewAllLinks(campaignId);
      setInfo(await api.getUnlockAdmin(campaignId));
      setSentSteps((s) => ({ ...s, letters: false }));
      setNote({
        ok: true,
        text: `New links made: ${res.renewed_letter_links} letter links, the unlock link and the final link. All old links stopped working. Now send the letter links.`,
      });
    });
  };

  const sendLetters = (force: boolean) => {
    const question = force
      ? "Send the letter link AGAIN to everyone, including people who already got it?"
      : "Send each participant their personal letter link now?";
    if (!window.confirm(question)) return;
    void run(async () => {
      const res = await api.sendCampaign(campaignId, true, force);
      const failed = res.results.filter((r) => r.status === "failed");
      const skipped = res.results.filter((r) => r.status === "skipped_already_sent");
      const sent = res.results.length - failed.length - skipped.length;
      if (!failed.length) setSentSteps((s) => ({ ...s, letters: true }));
      const parts: string[] = [];
      if (sent) parts.push(`Sent to ${sent}.`);
      if (skipped.length)
        parts.push(
          `Not sent to ${skipped.map((r) => r.name).join(", ")} - they already got their link. Use "Resend to everyone" to send again.`
        );
      if (failed.length) parts.push(`Failed: ${failed.map((f) => `${f.name} (${f.error_summary})`).join(", ")}`);
      setNote({ ok: failed.length === 0 && sent > 0, text: parts.join(" ") || "Nothing to send." });
    });
  };

  const saveChecker = () =>
    run(async () => {
      applyInfo(
        await api.updateUnlockAdmin(campaignId, {
          target_name: targetName,
          target_email: targetEmail,
          answer_name: answerName,
          gift_code: giftCode,
          gift_pin: giftPin,
          district_link: districtLink,
        })
      );
      setNote({ ok: true, text: "Final link checker and surprise saved." });
    });

  const current = STEPS.find((s) => s.id === step)!;
  const checkerReady = !!(info?.target_name && info?.target_email);

  return (
    <section className="mystery-card" style={{ marginBottom: 20 }}>
      <h2 className="font-display" style={{ margin: "0 0 4px", color: "var(--gold-bright)", fontSize: "1.25rem" }}>
        Game Flow
      </h2>
      <p style={{ color: "var(--muted)", margin: "0 0 14px", fontSize: "0.88rem" }}>
        Go step by step. Check and edit each mail, then send it to everyone at once.
      </p>

      <div className="flow-steps" role="tablist">
        {STEPS.map((s, i) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={step === s.id}
            className={`flow-step ${step === s.id ? "flow-step-active" : ""}`}
            onClick={() => goTo(s.id)}
          >
            <span className="flow-step-num">
              {sentSteps[s.id] || (s.id === "checker" && checkerReady) ? <CheckCircle2 size={14} /> : i + 1}
            </span>
            {s.short}
          </button>
        ))}
      </div>

      <h3 className="font-display" style={{ margin: "18px 0 10px", color: "var(--ivory)", fontSize: "1.08rem" }}>
        Step {STEPS.indexOf(current) + 1}: {current.title}
      </h3>

      {isMail && (
        <>
          {step === "alert_1" && (
            <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", marginBottom: 10 }}>
              <label>
                <span className="field-label">Proof it's from our office</span>
                <select className="input" value={proof} onChange={(e) => { setProof(e.target.value); setPreview(null); }}>
                  {info?.proof_options.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                  <option value="__custom">Write my own...</option>
                </select>
              </label>
              {proof === "__custom" && (
                <label>
                  <span className="field-label">Your proof line</span>
                  <input className="input" value={customProof} maxLength={300} onChange={(e) => setCustomProof(e.target.value)} />
                </label>
              )}
            </div>
          )}

          <div style={{ display: "grid", gap: 10 }}>
            <label>
              <span className="field-label">Subject {saved?.is_custom ? "(edited)" : "(default)"}</span>
              <input className="input" value={editSubject} maxLength={160} onChange={(e) => setEditSubject(e.target.value)} />
            </label>
            <label>
              <span className="field-label">Mail text</span>
              <textarea
                className="input"
                rows={12}
                value={editBody}
                maxLength={6000}
                onChange={(e) => setEditBody(e.target.value)}
                style={{ fontFamily: "inherit", lineHeight: 1.5, resize: "vertical" }}
              />
            </label>
            <p style={{ margin: 0, color: "var(--muted)", fontSize: "0.82rem", lineHeight: 1.5 }}>
              Blank line = new paragraph. <code>**text**</code> = bold. Placeholders: <code>{"{{count}}"}</code> people,{" "}
              <code>{"{{proof}}"}</code> proof line.
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy || !dirty} onClick={() => saveTemplate(false)}>
                Save mail text
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={busy || !saved?.is_custom}
                onClick={() => { if (window.confirm("Go back to the default text for this mail?")) saveTemplate(true); }}
              >
                Reset to default
              </button>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy || dirty} onClick={doPreview} title={dirty ? "Save your changes first" : ""}>
              <Eye size={15} /> Check (preview)
            </button>
            <button
              type="button"
              className="btn btn-crimson btn-sm"
              disabled={busy || dirty || !outlookConnected || !info?.recipient_count}
              onClick={doSend}
            >
              <Send size={15} /> Send to all {info?.recipient_count ?? 0} now
            </button>
          </div>
        </>
      )}

      {step === "letters" && (
        <div style={{ display: "grid", gap: 12 }}>
          <p style={{ color: "var(--muted)", margin: 0, lineHeight: 1.6 }}>
            One mail per player with their tasks step by step: <b>link 1</b> is their own letter (scratch the whole
            screen), <b>link 2</b> is the shared unlock link - any one player opens it, types the combined word, then the
            name of the one. The final link then goes to the email in the <b>Final link checker</b>. Every new send makes
            the scratch fresh again. To check or edit the text, use <b>Email Templates</b> below or{" "}
            <b>Preview All Emails</b> above.
          </p>
          <div>
            <button
              type="button"
              className="btn btn-crimson btn-sm"
              disabled={busy || !outlookConnected || !participantsComplete || !checkerReady}
              onClick={() => sendLetters(false)}
            >
              <Send size={15} /> Send letter links to everyone
            </button>{" "}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busy || !outlookConnected || !participantsComplete || !checkerReady}
              onClick={() => sendLetters(true)}
              title="Sends again even to people who already got their link"
            >
              <RefreshCw size={15} /> Resend to everyone
            </button>{" "}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busy}
              onClick={renewAllLinks}
              title="Old letter, unlock and final links stop working. Sends no mail."
            >
              <RefreshCw size={15} /> New links for everyone
            </button>
          </div>
          {!participantsComplete && (
            <p style={{ margin: 0, color: "#f3d98b", fontSize: "0.88rem" }}>Assign every letter to a participant first.</p>
          )}
          {!checkerReady && (
            <p style={{ margin: 0, color: "#f3d98b", fontSize: "0.88rem" }}>
              Fill step 5 <b>Final link</b> (name + email) first - then come back here to send.
            </p>
          )}
        </div>
      )}

      {step === "final_mails" && (
        <div style={{ display: "grid", gap: 16 }}>
          <p style={{ color: "var(--muted)", margin: 0, lineHeight: 1.6 }}>
            Check-only. <b>Mail A</b> is sent automatically when the team types the right name. <b>Mail B</b> is sent each
            time the button on the final screen is clicked - always as a brand-new mail (the send time is in the subject).
            Both go to: <b>{finalMails?.to_email || "(set the email in Final link checker)"}</b>
          </p>
          {info?.gift_saved_at && (
            <span className="badge badge-warning" style={{ justifySelf: "start" }}>
              Code and PIN were already viewed and are now hidden (since {new Date(info.gift_saved_at).toLocaleString()}). Save
              the code/PIN again in the checker to show them once more.
            </span>
          )}
          {!finalMails && <p style={{ margin: 0 }}>Loading...</p>}
          {finalMails &&
            ([
              ["A - Final link mail", finalMails.final],
              ["B - Surprise steps mail (District)", finalMails.steps],
            ] as const).map(([label, m]) => (
              <div key={label} style={{ display: "grid", gap: 6 }}>
                <span className="field-label" style={{ margin: 0 }}>{label}</span>
                <div style={{ fontSize: "0.9rem" }}>
                  <b>Subject:</b> {m.subject}
                </div>
                <iframe
                  title={label}
                  sandbox=""
                  srcDoc={m.html_body}
                  style={{ width: "100%", height: 420, border: "1px solid rgba(212,175,55,0.4)", borderRadius: 10, background: "#fff" }}
                />
              </div>
            ))}
        </div>
      )}

      {step === "checker" && (
        <div style={{ display: "grid", gap: 12 }}>
          <p style={{ color: "var(--muted)", margin: 0, lineHeight: 1.6 }}>
            Who is <b>the one</b>? When the team types this name on the unlock page, the final link is mailed
            <b> immediately</b> to the email below (once only). Capitals and spaces don't matter.
          </p>
          <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
            <label>
              <span className="field-label">Name they must type</span>
              <input className="input" value={targetName} maxLength={100} placeholder="e.g. Sathish" onChange={(e) => setTargetName(e.target.value)} />
            </label>
            <label>
              <span className="field-label">Send the final link to this email</span>
              <input className="input" type="email" value={targetEmail} placeholder="name@company.com" onChange={(e) => setTargetEmail(e.target.value)} />
            </label>
            <label>
              <span className="field-label">Also accept (optional nickname)</span>
              <input className="input" value={answerName} maxLength={100} onChange={(e) => setAnswerName(e.target.value)} />
            </label>
          </div>
          <p style={{ color: "var(--muted)", margin: "6px 0 0", lineHeight: 1.6 }}>
            <b>Surprise on the final screen:</b> the code and PIN are hidden in the dark corners (seen only with the
            torch). The button at the bottom mails the District steps to the email above.
          </p>
          <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
            <label>
              <span className="field-label">Gift card code (16 digits)</span>
              <input className="input" value={giftCode} maxLength={40} inputMode="numeric" autoComplete="off" onChange={(e) => setGiftCode(e.target.value)} />
              {giftCode && giftCode.replace(/\D/g, "").length !== 16 && (
                <small style={{ color: "#f3d98b" }}>This is {giftCode.replace(/\D/g, "").length} digits (usually 16).</small>
              )}
            </label>
            <label>
              <span className="field-label">PIN (6 digits)</span>
              <input className="input" value={giftPin} maxLength={20} inputMode="numeric" autoComplete="off" onChange={(e) => setGiftPin(e.target.value)} />
              {giftPin && giftPin.replace(/\D/g, "").length !== 6 && (
                <small style={{ color: "#f3d98b" }}>This is {giftPin.replace(/\D/g, "").length} digits (usually 6).</small>
              )}
            </label>
            <label>
              <span className="field-label">District app link</span>
              <input className="input" type="url" value={districtLink} maxLength={500} placeholder="https://..." onChange={(e) => setDistrictLink(e.target.value)} />
            </label>
          </div>
          <div>
            <button type="button" className="btn btn-gold btn-sm" disabled={busy || !targetName.trim() || !targetEmail.trim()} onClick={saveChecker}>
              <KeyRound size={15} /> Save checker
            </button>
          </div>

          {info && (
            <div style={{ display: "grid", gap: 8 }}>
              <span className={`badge ${checkerReady ? "badge-success" : "badge-warning"}`} style={{ justifySelf: "start" }}>
                {checkerReady ? `Ready: "${info.target_name}" → ${info.target_email}` : "Not set yet"}
              </span>
              {info.final_sent_at && (
                <span className="badge badge-success" style={{ justifySelf: "start" }}>
                  Final link sent at {new Date(info.final_sent_at).toLocaleString()}
                </span>
              )}
              {info.last_error && <span className="badge badge-danger" style={{ justifySelf: "start" }}>Last send error: {info.last_error}</span>}
              {info.link && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <span className="field-label" style={{ margin: 0 }}>Unlock page:</span>
                  <code style={{ wordBreak: "break-all", fontSize: 12, color: "var(--gold-bright)" }}>{info.link}</code>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void navigator.clipboard?.writeText(info.link ?? "")}>
                    <Copy size={14} /> Copy
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm("Make a new unlock link? The old one stops working and the 'sent' state is reset.")) {
                        void run(async () => applyInfo(await api.updateUnlockAdmin(campaignId, { regenerate: true })));
                      }
                    }}
                  >
                    <RefreshCw size={14} /> New link / reset
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {note && (
        <p role="status" style={{ marginTop: 12, color: note.ok ? "#8fe3a5" : "#ff9a9a" }}>{note.text}</p>
      )}

      {preview && isMail && (
        <div style={{ marginTop: 14, padding: 14, borderRadius: 12, background: "#fff", color: "#1f2937" }}>
          <p style={{ margin: "0 0 4px", fontSize: 13, color: "#6b7280" }}>
            To: {preview.recipients.map((r) => r.name).join(", ")} (each gets their own copy)
          </p>
          <p style={{ margin: "0 0 10px" }}><b>Subject:</b> {preview.subject}</p>
          <div dangerouslySetInnerHTML={{ __html: preview.html_body }} />
        </div>
      )}
    </section>
  );
};
