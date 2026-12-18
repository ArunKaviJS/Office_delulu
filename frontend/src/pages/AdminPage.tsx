import React, { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Eye,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { GameFlowPanel } from "../components/GameFlowPanel";
import { api, ApiError } from "../api";
import { AdminLoginCard } from "../components/admin/AdminLoginCard";
import { EmailPreviewModal } from "../components/admin/EmailPreviewModal";
import type {
  CampaignDetailResponse,
  CampaignSummary,
  EmailPreviewsResponse,
  InteractionType,
  OutlookStatus,
  ParticipantAdmin,
} from "../types";

const LETTERS = ["S", "E", "N", "I", "O", "R", "Q", "A"] as const;

export const AdminPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [adminUser, setAdminUser] = useState<string | null>(null);

  const [outlook, setOutlook] = useState<OutlookStatus | null>(null);
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>("");
  const [detail, setDetail] = useState<CampaignDetailResponse | null>(null);
  const [interactions, setInteractions] = useState<Record<string, { label: string }>>({});
  const [defaultMap, setDefaultMap] = useState<Record<string, InteractionType>>({});

  const [banner, setBanner] = useState<{ kind: "success" | "error" | "warning"; text: string } | null>(null);

  // Create campaign
  const [newCampaignName, setNewCampaignName] = useState("Office Christmas Mystery 2026");
  const [newCampaignTestMode, setNewCampaignTestMode] = useState(false);

  // Add / Edit Participant
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pName, setPName] = useState("");
  const [pEmail, setPEmail] = useState("");
  const [pLetter, setPLetter] = useState("S");
  const [pInteraction, setPInteraction] = useState<InteractionType>("fullscreen_scratch");

  // Swap letters
  const [swapA, setSwapA] = useState("");
  const [swapB, setSwapB] = useState("");

  // Senior QA form
  const [sqaMode, setSqaMode] = useState<"separate" | "participant">("separate");
  const [sqaLinkedId, setSqaLinkedId] = useState("");
  const [sqaName, setSqaName] = useState("Senior QA");
  const [sqaEmail, setSqaEmail] = useState("");

  // Config / Templates
  const [finalTitle, setFinalTitle] = useState("");
  const [finalMessage, setFinalMessage] = useState("");
  const [offlineNote, setOfflineNote] = useState("");
  const [pSubj, setPSubj] = useState("");
  const [pHtml, setPHtml] = useState("");
  const [pText, setPText] = useState("");
  const [fSubj, setFSubj] = useState("");
  const [fHtml, setFHtml] = useState("");
  const [fText, setFText] = useState("");

  // Test send & Campaign send confirmation
  const [testEmail, setTestEmail] = useState("");
  const [testKind, setTestKind] = useState<"participant" | "senior_qa">("participant");
  const [showSendConfirm, setShowSendConfirm] = useState(false);
  const [previews, setPreviews] = useState<EmailPreviewsResponse | null>(null);
  const [busy, setBusy] = useState(false);

  // Refs keep the loaders below stable. Depending on these values directly made
  // loadDashboard -> setDefaultMap -> new loader -> loadDashboard loop forever,
  // which kept resetting the Interaction dropdown to the letter's default.
  const defaultMapRef = useRef(defaultMap);
  defaultMapRef.current = defaultMap;
  const editingIdRef = useRef(editingId);
  editingIdRef.current = editingId;
  const selectedCampaignIdRef = useRef(selectedCampaignId);
  selectedCampaignIdRef.current = selectedCampaignId;

  const loadCampaignDetail = useCallback(async (id: string) => {
    if (!id) {
      setDetail(null);
      return;
    }
    const res = await api.getCampaign(id);
    setDetail(res);
    const camp = res.campaign;
    setSqaMode(camp.senior_qa.mode);
    setSqaLinkedId(camp.senior_qa.linked_participant_id || "");
    setSqaName(camp.senior_qa.name || "Senior QA");
    setSqaEmail(camp.senior_qa.email || "");
    if (camp.config) {
      setFinalTitle(camp.config.final_title);
      setFinalMessage(camp.config.final_message);
      setOfflineNote(camp.config.offline_location_placeholder);
      setPSubj(camp.config.templates.participant_subject);
      setPHtml(camp.config.templates.participant_body_html);
      setPText(camp.config.templates.participant_body_text);
      setFSubj(camp.config.templates.final_subject);
      setFHtml(camp.config.templates.final_body_html);
      setFText(camp.config.templates.final_body_text);
    }
    const assigned = res.participants.map((p) => p.letter);
    const nextUnassigned = LETTERS.find((l) => !assigned.includes(l));
    if (nextUnassigned && !editingIdRef.current) {
      setPLetter(nextUnassigned);
      const def = defaultMapRef.current[nextUnassigned];
      if (def) {
        setPInteraction(def);
      }
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    const [meta, outlookRes, listRes] = await Promise.all([
      api.getAdminMetadata(),
      api.getOutlookStatus(),
      api.listCampaigns(),
    ]);
    setInteractions(meta.interactions);
    setDefaultMap(meta.default_letter_interactions);
    defaultMapRef.current = meta.default_letter_interactions;
    setOutlook(outlookRes);
    setCampaigns(listRes.campaigns);

    const activeId = selectedCampaignIdRef.current || listRes.campaigns[0]?.id || "";
    if (activeId) {
      setSelectedCampaignId(activeId);
      await loadCampaignDetail(activeId);
    }
  }, [loadCampaignDetail]);

  useEffect(() => {
    api
      .adminMe()
      .then((res) => {
        setAdminUser(res.username);
      })
      .catch(() => {
        setAdminUser(null);
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  useEffect(() => {
    if (adminUser) {
      loadDashboard().catch((err) => {
        setBanner({ kind: "error", text: err instanceof Error ? err.message : "Failed to load dashboard." });
      });
    }
  }, [adminUser, loadDashboard]);

  useEffect(() => {
    const outlookParam = searchParams.get("outlook");
    if (outlookParam === "connected") {
      setBanner({ kind: "success", text: "Outlook connected via Microsoft OAuth." });
      searchParams.delete("outlook");
      setSearchParams(searchParams, { replace: true });
    } else if (outlookParam === "error") {
      setBanner({
        kind: "error",
        text: searchParams.get("reason") || "Outlook connection failed.",
      });
      searchParams.delete("outlook");
      searchParams.delete("reason");
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const runAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    setBanner(null);
    try {
      await fn();
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof ApiError ? err.message : "Action failed.",
      });
    } finally {
      setBusy(false);
    }
  };

  if (checkingAuth) {
    return (
      <main className="mystery-container">
        <div className="mystery-card" style={{ maxWidth: 460, margin: "40px auto", textAlign: "center" }}>
          Checking admin session...
        </div>
      </main>
    );
  }

  if (!adminUser) {
    return <AdminLoginCard onSuccess={(username) => setAdminUser(username)} />;
  }

  const handleCreateCampaign = (e: React.FormEvent) => {
    e.preventDefault();
    runAction(async () => {
      const created = await api.createCampaign(newCampaignName, newCampaignTestMode);
      setSelectedCampaignId(created.campaign.id);
      await loadDashboard();
      setBanner({ kind: "success", text: `Campaign "${created.campaign.name}" created.` });
    });
  };

  const handleSaveParticipant = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    runAction(async () => {
      const payload = {
        name: pName,
        email: pEmail,
        letter: pLetter,
        interaction_type: pInteraction,
      };
      const res = editingId
        ? await api.updateParticipant(detail.campaign.id, editingId, payload)
        : await api.addParticipant(detail.campaign.id, payload);

      setEditingId(null);
      setPName("");
      setPEmail("");
      await loadCampaignDetail(detail.campaign.id);
      if (res.warning) {
        setBanner({ kind: "warning", text: res.warning });
      } else {
        setBanner({ kind: "success", text: `Saved ${res.participant.name} (${res.participant.letter}).` });
      }
    });
  };

  const startEditParticipant = (p: ParticipantAdmin) => {
    setEditingId(p.id);
    setPName(p.name);
    setPEmail(p.email);
    setPLetter(p.letter);
    setPInteraction(p.interaction_type);
  };

  const handleSaveSeniorQA = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    runAction(async () => {
      await api.updateCampaign(detail.campaign.id, {
        senior_qa: {
          mode: sqaMode,
          linked_participant_id: sqaMode === "participant" ? sqaLinkedId || null : null,
          name: sqaName,
          email: sqaMode === "separate" ? sqaEmail || null : null,
          token_status: detail.campaign.senior_qa.token_status,
        },
      });
      await loadCampaignDetail(detail.campaign.id);
      setBanner({ kind: "success", text: "Senior QA recipient updated." });
    });
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    runAction(async () => {
      await api.updateCampaign(detail.campaign.id, {
        config: {
          final_title: finalTitle,
          final_message: finalMessage,
          offline_location_placeholder: offlineNote,
          templates: {
            participant_subject: pSubj,
            participant_body_html: pHtml,
            participant_body_text: pText,
            final_subject: fSubj,
            final_body_html: fHtml,
            final_body_text: fText,
          },
        },
      });
      await loadCampaignDetail(detail.campaign.id);
      setBanner({ kind: "success", text: "Templates and final reveal text saved." });
    });
  };

  const copyText = async (value: string | null, label: string) => {
    if (!value) return;
    await navigator.clipboard.writeText(value);
    setBanner({ kind: "success", text: `${label} copied to clipboard.` });
  };

  return (
    <main className="mystery-container">
      {/* Top Bar */}
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
        <div>
          <span className="badge badge-gold">Admin: {adminUser}</span>
          <h1 className="font-display" style={{ margin: "6px 0 0", color: "var(--gold-bright)", fontSize: "1.8rem" }}>
            Secret Santa Control Room
          </h1>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() =>
            api.adminLogout().finally(() => {
              setAdminUser(null);
            })
          }
        >
          <LogOut size={15} />
          Sign Out
        </button>
      </header>

      {banner && (
        <div
          role="alert"
          style={{
            marginBottom: 18,
            padding: "12px 16px",
            borderRadius: 12,
            border: `1px solid ${
              banner.kind === "error"
                ? "rgba(248,113,113,0.45)"
                : banner.kind === "warning"
                  ? "rgba(251,191,36,0.45)"
                  : "rgba(74,222,128,0.45)"
            }`,
            background:
              banner.kind === "error"
                ? "rgba(127, 29, 29, 0.45)"
                : banner.kind === "warning"
                  ? "rgba(146, 64, 14, 0.4)"
                  : "rgba(22, 101, 52, 0.35)",
          }}
        >
          {banner.text}
        </div>
      )}

      {/* Outlook OAuth + Campaign Selector */}
      <div className="grid-2" style={{ marginBottom: 20 }}>
        <section className="mystery-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <h2 className="font-display" style={{ margin: 0, fontSize: "1.2rem", color: "var(--gold-bright)" }}>
              {outlook?.provider === "gmail" ? "Gmail Sending" : "Microsoft Outlook Mail"}
            </h2>
            {outlook?.connected ? (
              <span className="badge badge-success">Connected</span>
            ) : outlook?.needs_reauth ? (
              <span className="badge badge-warning">Reconnect Needed</span>
            ) : (
              <span className="badge badge-danger">Not Connected</span>
            )}
          </div>
          <p style={{ color: "var(--muted)", fontSize: "0.88rem", lineHeight: 1.5 }}>
            {outlook?.provider === "gmail"
              ? outlook.last_error
                ? outlook.last_error
                : `Sending as ${outlook.display_name} (${outlook.account_email}) via Gmail.`
              : outlook?.connected
              ? `Sending as ${outlook.display_name || "Outlook User"} (${outlook.account_email || "authenticated"}) via Microsoft Graph delegated Mail.Send.`
              : !outlook?.configured
                ? "Set MICROSOFT_CLIENT_ID in backend .env (see docs/OUTLOOK_SETUP.md), then click Connect Outlook."
                : outlook?.last_error || "Sign in with your Outlook account via Microsoft's login page."}
          </p>
          {outlook?.provider !== "gmail" && (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-gold btn-sm"
              disabled={busy || !outlook?.configured}
              onClick={() =>
                runAction(async () => {
                  const res = await api.connectOutlook();
                  window.location.assign(res.auth_url);
                })
              }
            >
              <Mail size={15} />
              {outlook?.connected ? "Reconnect Outlook" : "Connect Outlook"}
            </button>
            {outlook?.connected && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={busy}
                onClick={() =>
                  runAction(async () => {
                    await api.disconnectOutlook();
                    await loadDashboard();
                    setBanner({ kind: "success", text: "Outlook disconnected." });
                  })
                }
              >
                Disconnect
              </button>
            )}
          </div>
          )}
        </section>

        <section className="mystery-card">
          <h2 className="font-display" style={{ margin: "0 0 12px", fontSize: "1.2rem", color: "var(--gold-bright)" }}>
            Campaigns
          </h2>
          {campaigns.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <label className="field-label" htmlFor="campaign-select">
                Active Campaign
              </label>
              <select
                id="campaign-select"
                className="select"
                value={selectedCampaignId}
                onChange={(e) => {
                  setSelectedCampaignId(e.target.value);
                  loadCampaignDetail(e.target.value);
                }}
              >
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.is_test_mode ? "[TEST MODE] " : "[LIVE] "}
                    {c.name} ({c.status})
                  </option>
                ))}
              </select>
            </div>
          )}

          <form onSubmit={handleCreateCampaign} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input
              className="input"
              style={{ flex: "1 1 180px" }}
              placeholder="New campaign name"
              value={newCampaignName}
              onChange={(e) => setNewCampaignName(e.target.value)}
              required
            />
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.84rem", color: "var(--muted)" }}>
              <input
                type="checkbox"
                checked={newCampaignTestMode}
                onChange={(e) => setNewCampaignTestMode(e.target.checked)}
              />
              Test Mode
            </label>
            <button type="submit" className="btn btn-evergreen btn-sm" disabled={busy}>
              <Plus size={15} />
              Create
            </button>
          </form>

          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={busy}
              onClick={() =>
                runAction(async () => {
                  const res = await api.resetTestData();
                  setSelectedCampaignId("");
                  await loadDashboard();
                  setBanner({
                    kind: "success",
                    text: `Removed ${res.deleted_test_campaigns} test-mode campaign(s). Live campaigns untouched.`,
                  });
                })
              }
            >
              Reset Test-Mode Data Only
            </button>
          </div>
        </section>
      </div>

      {detail && (
        <>
          {/* Readiness Bar */}
          <section className="mystery-card" style={{ marginBottom: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <span className={`badge ${detail.campaign.is_test_mode ? "badge-warning" : "badge-gold"}`}>
                  {detail.campaign.is_test_mode ? "TEST CAMPAIGN" : "LIVE CAMPAIGN"}
                </span>
                <span className={`badge ${detail.readiness.participants_complete ? "badge-success" : "badge-warning"}`}>
                  Participants: {detail.readiness.participant_count} / 8
                </span>
                {detail.readiness.missing_letters.length > 0 && (
                  <span className="badge badge-danger">
                    Missing letters: {detail.readiness.missing_letters.join(", ")}
                  </span>
                )}
                <span className={`badge ${detail.readiness.senior_qa_configured ? "badge-success" : "badge-warning"}`}>
                  Senior QA: {detail.readiness.senior_qa_configured ? "Ready" : "Email needed"}
                </span>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={busy}
                  onClick={() =>
                    runAction(async () => {
                      const res = await api.getPreviews(detail.campaign.id);
                      setPreviews(res);
                    })
                  }
                >
                  <Eye size={15} />
                  Preview All Emails
                </button>
                <button
                  type="button"
                  className="btn btn-crimson btn-sm"
                  disabled={busy || !detail.readiness.participants_complete || !outlook?.connected}
                  onClick={() => setShowSendConfirm(true)}
                >
                  <Send size={15} />
                  Send All 8 Participant Emails
                </button>
              </div>
            </div>
          </section>

          <GameFlowPanel
            campaignId={detail.campaign.id}
            outlookConnected={!!outlook?.connected}
            participantsComplete={detail.readiness.participants_complete}
            participantCount={detail.participants.length}
          />

          {/* Participant Form + Table */}
          <section className="mystery-card" style={{ marginBottom: 20 }}>
            <h2 className="font-display" style={{ margin: "0 0 14px", color: "var(--gold-bright)", fontSize: "1.25rem" }}>
              {editingId ? "Edit Participant" : "Add Participant (8 Unique Letters)"}
            </h2>
            <form onSubmit={handleSaveParticipant} className="grid-4" style={{ alignItems: "end", marginBottom: 18 }}>
              <div>
                <label className="field-label" htmlFor="p-name">Name</label>
                <input
                  id="p-name"
                  className="input"
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder="Colleague name"
                  required
                />
              </div>
              <div>
                <label className="field-label" htmlFor="p-email">Email</label>
                <input
                  id="p-email"
                  className="input"
                  type="email"
                  value={pEmail}
                  onChange={(e) => setPEmail(e.target.value)}
                  placeholder="colleague@company.com"
                  required
                />
              </div>
              <div>
                <label className="field-label" htmlFor="p-letter">Letter</label>
                <select
                  id="p-letter"
                  className="select"
                  value={pLetter}
                  onChange={(e) => {
                    const l = e.target.value;
                    setPLetter(l);
                    if (!editingId && defaultMap[l]) {
                      setPInteraction(defaultMap[l]);
                    }
                  }}
                >
                  {LETTERS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="p-interaction">Interaction</label>
                <select
                  id="p-interaction"
                  className="select"
                  value={pInteraction}
                  onChange={(e) => setPInteraction(e.target.value as InteractionType)}
                >
                  {Object.entries(interactions).map(([key, meta]) => (
                    <option key={key} value={key}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="submit" className="btn btn-gold btn-sm" disabled={busy}>
                  {editingId ? "Save Changes" : "Add Participant"}
                </button>
                {editingId && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setEditingId(null);
                      setPName("");
                      setPEmail("");
                    }}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>

            {/* Swap Letters helper */}
            {detail.participants.length >= 2 && (
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 16, padding: 10, borderRadius: 10, background: "rgba(255,255,255,0.03)" }}>
                <span style={{ fontSize: "0.84rem", color: "var(--muted)" }}>Swap letters between:</span>
                <select className="select" style={{ width: "auto" }} value={swapA} onChange={(e) => setSwapA(e.target.value)}>
                  <option value="">Select person A</option>
                  {detail.participants.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.letter})
                    </option>
                  ))}
                </select>
                <select className="select" style={{ width: "auto" }} value={swapB} onChange={(e) => setSwapB(e.target.value)}>
                  <option value="">Select person B</option>
                  {detail.participants.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.letter})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={busy || !swapA || !swapB || swapA === swapB}
                  onClick={() =>
                    runAction(async () => {
                      const res = await api.swapParticipantLetters(detail.campaign.id, swapA, swapB);
                      await loadCampaignDetail(detail.campaign.id);
                      setBanner({
                        kind: res.warning ? "warning" : "success",
                        text: res.warning || "Participant letters swapped.",
                      });
                    })
                  }
                >
                  Swap Letters
                </button>
              </div>
            )}

            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--border-gold)", textAlign: "left", color: "var(--muted)" }}>
                    <th style={{ padding: "8px 6px" }}>Letter</th>
                    <th style={{ padding: "8px 6px" }}>Name &amp; Email</th>
                    <th style={{ padding: "8px 6px" }}>Interaction</th>
                    <th style={{ padding: "8px 6px" }}>Email Status</th>
                    <th style={{ padding: "8px 6px" }}>Link / Token</th>
                    <th style={{ padding: "8px 6px" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.participants.map((p) => (
                    <tr key={p.id} style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                      <td style={{ padding: "10px 6px" }}>
                        <span className="badge badge-gold">{p.letter}</span>
                      </td>
                      <td style={{ padding: "10px 6px" }}>
                        <div style={{ fontWeight: 600 }}>{p.name}</div>
                        <div style={{ color: "var(--muted)", fontSize: "0.82rem" }}>{p.email}</div>
                      </td>
                      <td style={{ padding: "10px 6px" }}>
                        <div>{interactions[p.interaction_type]?.label || p.interaction_type}</div>
                        <div style={{ fontSize: "0.78rem", color: p.completed ? "var(--success)" : "var(--muted)" }}>
                          {p.completed ? "Completed" : "Not opened yet"}
                        </div>
                      </td>
                      <td style={{ padding: "10px 6px" }}>
                        <span
                          className={`badge ${
                            p.email_status === "sent" || p.email_status === "resent"
                              ? "badge-success"
                              : p.email_status === "failed"
                                ? "badge-danger"
                                : "badge-gold"
                          }`}
                        >
                          {p.email_status}
                        </span>
                        {p.last_error && (
                          <div style={{ fontSize: "0.75rem", color: "var(--danger)", marginTop: 4 }}>
                            {p.last_error}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: "10px 6px" }}>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <span className={`badge ${p.token_status === "active" ? "badge-success" : "badge-danger"}`}>
                            {p.token_status}
                          </span>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => copyText(p.link_url, `${p.name}'s link`)}
                          >
                            <Copy size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            title="Regenerate link"
                            onClick={() =>
                              runAction(async () => {
                                await api.updateParticipantToken(detail.campaign.id, p.id, {}, true);
                                await loadCampaignDetail(detail.campaign.id);
                                setBanner({ kind: "success", text: `Regenerated token for ${p.name}.` });
                              })
                            }
                          >
                            <RefreshCw size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() =>
                              runAction(async () => {
                                const nextStatus = p.token_status === "revoked" ? "active" : "revoked";
                                await api.updateParticipantToken(detail.campaign.id, p.id, {
                                  token_status: nextStatus,
                                });
                                await loadCampaignDetail(detail.campaign.id);
                              })
                            }
                          >
                            {p.token_status === "revoked" ? "Restore" : "Revoke"}
                          </button>
                        </div>
                      </td>
                      <td style={{ padding: "10px 6px" }}>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => startEditParticipant(p)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-evergreen btn-sm"
                            disabled={busy || !outlook?.connected}
                            onClick={() =>
                              runAction(async () => {
                                const res = await api.sendSingleParticipant(detail.campaign.id, p.id);
                                await loadCampaignDetail(detail.campaign.id);
                                setBanner({ kind: "success", text: `${p.name}: ${res.status}.` });
                              })
                            }
                          >
                            <Send size={13} />
                            {p.email_status === "sent" || p.email_status === "resent" ? "Resend" : "Send"}
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={busy}
                            title="Mark as sent manually from your own Outlook"
                            onClick={() =>
                              runAction(async () => {
                                const res = await api.markParticipantSent(detail.campaign.id, p.id);
                                await loadCampaignDetail(detail.campaign.id);
                                setBanner({ kind: "success", text: `${p.name} marked as ${res.status} manually.` });
                              })
                            }
                          >
                            <CheckCircle2 size={13} />
                            Mark Sent
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() =>
                              runAction(async () => {
                                await api.deleteParticipant(detail.campaign.id, p.id);
                                await loadCampaignDetail(detail.campaign.id);
                              })
                            }
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {detail.participants.length === 0 && (
                    <tr>
                      <td colSpan={6} style={{ padding: 18, textAlign: "center", color: "var(--muted)" }}>
                        No participants added yet. Add 8 colleagues with letters S, E, N, I, O, R, Q, A.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Senior QA + Test Send */}
          <div className="grid-2" style={{ marginBottom: 20 }}>
            <section className="mystery-card">
              <h2 className="font-display" style={{ margin: "0 0 12px", color: "var(--gold-bright)", fontSize: "1.2rem" }}>
                Senior QA Final Recipient
              </h2>
              <form onSubmit={handleSaveSeniorQA} style={{ display: "grid", gap: 12 }}>
                <div>
                  <label className="field-label" htmlFor="sqa-mode">Recipient Type</label>
                  <select
                    id="sqa-mode"
                    className="select"
                    value={sqaMode}
                    onChange={(e) => setSqaMode(e.target.value as "separate" | "participant")}
                  >
                    <option value="separate">Separate recipient (not one of the 8)</option>
                    <option value="participant">One of the 8 participants</option>
                  </select>
                </div>

                {sqaMode === "participant" ? (
                  <div>
                    <label className="field-label" htmlFor="sqa-linked">Select Participant</label>
                    <select
                      id="sqa-linked"
                      className="select"
                      value={sqaLinkedId}
                      onChange={(e) => setSqaLinkedId(e.target.value)}
                      required
                    >
                      <option value="">Choose participant...</option>
                      {detail.participants.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.email}) — Letter {p.letter}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="field-label" htmlFor="sqa-name">Senior QA Name</label>
                      <input
                        id="sqa-name"
                        className="input"
                        value={sqaName}
                        onChange={(e) => setSqaName(e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <label className="field-label" htmlFor="sqa-email">Senior QA Email</label>
                      <input
                        id="sqa-email"
                        className="input"
                        type="email"
                        value={sqaEmail}
                        onChange={(e) => setSqaEmail(e.target.value)}
                        placeholder="senior.qa@company.com"
                        required
                      />
                    </div>
                  </>
                )}

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <button type="submit" className="btn btn-gold btn-sm" disabled={busy}>
                    Save Senior QA
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => copyText(detail.campaign.senior_qa.final_url, "Final link")}
                  >
                    <Copy size={14} />
                    Copy Final Link
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() =>
                      runAction(async () => {
                        await api.updateSeniorQAToken(detail.campaign.id, {}, true);
                        await loadCampaignDetail(detail.campaign.id);
                        setBanner({ kind: "success", text: "Regenerated Senior QA final link." });
                      })
                    }
                  >
                    <RefreshCw size={14} />
                    Regenerate
                  </button>
                  <button
                    type="button"
                    className="btn btn-evergreen btn-sm"
                    disabled={busy || !detail.readiness.senior_qa_configured || !outlook?.connected}
                    onClick={() =>
                      runAction(async () => {
                        const res = await api.sendSeniorQA(detail.campaign.id);
                        await loadCampaignDetail(detail.campaign.id);
                        setBanner({ kind: "success", text: `Final email ${res.status} to ${res.email}.` });
                      })
                    }
                  >
                    <Send size={14} />
                    {detail.campaign.senior_qa.email_status === "sent" ||
                    detail.campaign.senior_qa.email_status === "resent"
                      ? "Resend Final Email"
                      : "Send Final Email"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy}
                    title="Mark final email as sent manually from your own Outlook"
                    onClick={() =>
                      runAction(async () => {
                        const res = await api.markSeniorQASent(detail.campaign.id);
                        await loadCampaignDetail(detail.campaign.id);
                        setBanner({ kind: "success", text: `Senior QA final email marked as ${res.status} manually.` });
                      })
                    }
                  >
                    <CheckCircle2 size={14} />
                    Mark Final Sent
                  </button>
                </div>
              </form>
            </section>

            <section className="mystery-card">
              <h2 className="font-display" style={{ margin: "0 0 12px", color: "var(--gold-bright)", fontSize: "1.2rem" }}>
                Send Test Email
              </h2>
              <p style={{ color: "var(--muted)", fontSize: "0.86rem", marginTop: 0 }}>
                Sends a single <code>[TEST]</code> email only to the address below — never to the 8 participants.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction(async () => {
                    await api.testSend(detail.campaign.id, testEmail, "Test Recipient", testKind);
                    await loadCampaignDetail(detail.campaign.id);
                    setBanner({ kind: "success", text: `Test email sent to ${testEmail}.` });
                  });
                }}
                style={{ display: "grid", gap: 12 }}
              >
                <div>
                  <label className="field-label" htmlFor="test-email">Test Recipient Email</label>
                  <input
                    id="test-email"
                    className="input"
                    type="email"
                    value={testEmail}
                    onChange={(e) => setTestEmail(e.target.value)}
                    placeholder="you@outlook.com"
                    required
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="test-kind">Template to Test</label>
                  <select
                    id="test-kind"
                    className="select"
                    value={testKind}
                    onChange={(e) => setTestKind(e.target.value as "participant" | "senior_qa")}
                  >
                    <option value="participant">Participant Clue Email</option>
                    <option value="senior_qa">Senior QA Final Email</option>
                  </select>
                </div>
                <button type="submit" className="btn btn-gold btn-sm" disabled={busy || !outlook?.connected}>
                  <Send size={14} />
                  Send Test Email
                </button>
              </form>
            </section>
          </div>

          {/* Templates & Final Restaurant Letter Editor */}
          <section className="mystery-card" style={{ marginBottom: 20 }}>
            <h2 className="font-display" style={{ margin: "0 0 12px", color: "var(--gold-bright)", fontSize: "1.2rem" }}>
              Final Restaurant Letter &amp; Email Templates
            </h2>
            <form onSubmit={handleSaveConfig} style={{ display: "grid", gap: 14 }}>
              <div className="grid-2">
                <div>
                  <label className="field-label" htmlFor="final-title">
                    Final Letter Heading (shown on the zoomed letter inside the food cover)
                  </label>
                  <input id="final-title" className="input" value={finalTitle} onChange={(e) => setFinalTitle(e.target.value)} required />
                </div>
                <div>
                  <label className="field-label" htmlFor="offline-note">
                    Offline Location Placeholder (Organizer Reference Only — Never Shown Online)
                  </label>
                  <input id="offline-note" className="input" value={offlineNote} onChange={(e) => setOfflineNote(e.target.value)} />
                </div>
              </div>
              <div>
                <label className="field-label" htmlFor="final-msg">
                  Final Letter Text (editable message revealed under the restaurant food cover)
                </label>
                <textarea id="final-msg" className="textarea" value={finalMessage} onChange={(e) => setFinalMessage(e.target.value)} required />
              </div>

              <div className="grid-2">
                <div>
                  <label className="field-label" htmlFor="p-subj">Participant Email Subject</label>
                  <input id="p-subj" className="input" value={pSubj} onChange={(e) => setPSubj(e.target.value)} required />
                </div>
                <div>
                  <label className="field-label" htmlFor="f-subj">Senior QA Final Email Subject</label>
                  <input id="f-subj" className="input" value={fSubj} onChange={(e) => setFSubj(e.target.value)} required />
                </div>
              </div>

              <div className="grid-2">
                <div>
                  <label className="field-label" htmlFor="p-html">Participant HTML Body (supports &#123;&#123;name&#125;&#125;, &#123;&#123;link&#125;&#125;)</label>
                  <textarea id="p-html" className="textarea" value={pHtml} onChange={(e) => setPHtml(e.target.value)} required />
                </div>
                <div>
                  <label className="field-label" htmlFor="p-text">Participant Plain-Text Fallback</label>
                  <textarea id="p-text" className="textarea" value={pText} onChange={(e) => setPText(e.target.value)} required />
                </div>
              </div>

              <div className="grid-2">
                <div>
                  <label className="field-label" htmlFor="f-html">Senior QA Final HTML Body</label>
                  <textarea id="f-html" className="textarea" value={fHtml} onChange={(e) => setFHtml(e.target.value)} required />
                </div>
                <div>
                  <label className="field-label" htmlFor="f-text">Senior QA Final Plain-Text Fallback</label>
                  <textarea id="f-text" className="textarea" value={fText} onChange={(e) => setFText(e.target.value)} required />
                </div>
              </div>

              <div>
                <button type="submit" className="btn btn-gold btn-sm" disabled={busy}>
                  <CheckCircle2 size={15} />
                  Save Templates &amp; Final Message
                </button>
              </div>
            </form>
          </section>

          {/* Email Delivery Logs */}
          <section className="mystery-card">
            <h2 className="font-display" style={{ margin: "0 0 12px", color: "var(--gold-bright)", fontSize: "1.2rem" }}>
              Email Delivery Logs
            </h2>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--border-gold)", textAlign: "left", color: "var(--muted)" }}>
                    <th style={{ padding: "8px 6px" }}>Type</th>
                    <th style={{ padding: "8px 6px" }}>Recipient</th>
                    <th style={{ padding: "8px 6px" }}>Status</th>
                    <th style={{ padding: "8px 6px" }}>Timestamp</th>
                    <th style={{ padding: "8px 6px" }}>Graph Request ID</th>
                    <th style={{ padding: "8px 6px" }}>Error Summary</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.email_logs.map((log) => (
                    <tr key={log.id} style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                      <td style={{ padding: "8px 6px" }}>{log.recipient_type}</td>
                      <td style={{ padding: "8px 6px" }}>{log.recipient_email}</td>
                      <td style={{ padding: "8px 6px" }}>
                        <span className={`badge ${log.status === "failed" ? "badge-danger" : "badge-success"}`}>
                          {log.status}
                        </span>
                      </td>
                      <td style={{ padding: "8px 6px", color: "var(--muted)" }}>
                        {log.sent_at ? new Date(log.sent_at).toLocaleString() : "—"}
                      </td>
                      <td style={{ padding: "8px 6px", fontFamily: "monospace", fontSize: "0.78rem" }}>
                        {log.graph_message_id || "—"}
                      </td>
                      <td style={{ padding: "8px 6px", color: "var(--danger)" }}>{log.error_summary || "—"}</td>
                    </tr>
                  ))}
                  {detail.email_logs.length === 0 && (
                    <tr>
                      <td colSpan={6} style={{ padding: 14, textAlign: "center", color: "var(--muted)" }}>
                        No email sends recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* Confirmation modal for full campaign send */}
      {showSendConfirm && detail && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm sending all 8 participant emails"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 55,
            background: "rgba(3, 6, 14, 0.85)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <div className="mystery-card" style={{ maxWidth: 480, width: "100%" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
              <ShieldAlert size={22} color="#fbbf24" />
              <h2 className="font-display" style={{ margin: 0, color: "var(--gold-bright)" }}>
                Confirm Campaign Send
              </h2>
            </div>
            <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
              This will send individual emails via your connected Outlook account to all{" "}
              <strong>8 participants</strong> in <strong>{detail.campaign.name}</strong>.
              Already-sent participants will be skipped automatically to avoid duplicates.
            </p>
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: 10, borderRadius: 10, background: "rgba(251,191,36,0.1)", marginBottom: 18, fontSize: "0.86rem" }}>
              <AlertTriangle size={16} color="#fbbf24" />
              <span>Remember to also send the separate Senior QA final-link email in advance!</span>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button type="button" className="btn btn-ghost" onClick={() => setShowSendConfirm(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-crimson"
                disabled={busy}
                onClick={() => {
                  setShowSendConfirm(false);
                  runAction(async () => {
                    const res = await api.sendCampaign(detail.campaign.id, true);
                    await loadCampaignDetail(detail.campaign.id);
                    const failedCount = res.results.filter((r) => r.status === "failed").length;
                    setBanner({
                      kind: failedCount > 0 ? "warning" : "success",
                      text:
                        failedCount > 0
                          ? `Campaign send finished with ${failedCount} failure(s). Check delivery logs.`
                          : "All 8 participant emails processed successfully.",
                    });
                  });
                }}
              >
                <Send size={15} />
                Yes, Send All 8 Emails
              </button>
            </div>
          </div>
        </div>
      )}

      {previews && <EmailPreviewModal previews={previews} onClose={() => setPreviews(null)} />}
    </main>
  );
};
