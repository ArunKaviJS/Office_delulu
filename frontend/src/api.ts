const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

let csrfTokenMemory = "";

export function setCsrfToken(token: string) {
  csrfTokenMemory = token;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function requestJson<T>(
  path: string,
  options: RequestInit & { includeCsrf?: boolean } = {}
): Promise<T> {
  const { includeCsrf = false, headers = {}, ...rest } = options;
  const mergedHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    ...(headers as Record<string, string>),
  };
  if (includeCsrf && csrfTokenMemory) {
    mergedHeaders["X-CSRF-Token"] = csrfTokenMemory;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    credentials: "include",
    headers: mergedHeaders,
  });

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { detail: text };
    }
  }

  if (!res.ok) {
    const detail =
      typeof data === "object" && data !== null && "detail" in data
        ? String((data as { detail: unknown }).detail)
        : `Request failed (${res.status})`;
    throw new ApiError(detail, res.status);
  }

  return data as T;
}

// Public endpoints
export const api = {
  getParticipant(token: string) {
    return requestJson<import("./types").PublicParticipantData>(`/api/p/${encodeURIComponent(token)}`);
  },
  completeParticipant(token: string) {
    return requestJson<import("./types").PublicParticipantData>(
      `/api/p/${encodeURIComponent(token)}/complete`,
      { method: "POST" }
    );
  },
  getFinal(token: string) {
    return requestJson<import("./types").PublicFinalData>(`/api/final/${encodeURIComponent(token)}`);
  },
  sendFinalSteps(token: string) {
    return requestJson<{ sent: boolean }>(`/api/final/${encodeURIComponent(token)}/steps`, { method: "POST" });
  },

  revealFinal(token: string) {
    return requestJson<import("./types").PublicFinalData>(
      `/api/final/${encodeURIComponent(token)}/reveal`,
      { method: "POST" }
    );
  },

  getUnlock(token: string) {
    return requestJson<import("./types").PublicUnlockData>(`/api/unlock/${encodeURIComponent(token)}`);
  },
  unlockWord(token: string, word: string) {
    return requestJson<import("./types").PublicUnlockData>(
      `/api/unlock/${encodeURIComponent(token)}/word`,
      { method: "POST", body: JSON.stringify({ word }) }
    );
  },
  unlockName(token: string, word: string, name: string) {
    return requestJson<import("./types").PublicUnlockData>(
      `/api/unlock/${encodeURIComponent(token)}/name`,
      { method: "POST", body: JSON.stringify({ word, name }) }
    );
  },

  // Admin auth
  async adminLogin(username: string, password: string) {
    const res = await requestJson<{ username: string; csrf_token: string }>(
      "/api/admin/auth/login",
      {
        method: "POST",
        body: JSON.stringify({ username, password }),
      }
    );
    setCsrfToken(res.csrf_token);
    return res;
  },
  async adminMe() {
    const res = await requestJson<{ authenticated: boolean; username: string; csrf_token: string }>(
      "/api/admin/auth/me"
    );
    setCsrfToken(res.csrf_token);
    return res;
  },
  async adminLogout() {
    const res = await requestJson<{ logged_out: boolean }>("/api/admin/auth/logout", {
      method: "POST",
      includeCsrf: true,
    });
    setCsrfToken("");
    return res;
  },

  getAdminMetadata() {
    return requestJson<{
      letters: string[];
      interactions: Record<string, { label: string; description: string }>;
      default_letter_interactions: Record<string, import("./types").InteractionType>;
    }>("/api/admin/metadata");
  },

  // Outlook OAuth
  getOutlookStatus() {
    return requestJson<import("./types").OutlookStatus>("/api/admin/outlook/status");
  },
  connectOutlook() {
    return requestJson<{ auth_url: string }>("/api/admin/outlook/connect", {
      method: "POST",
      includeCsrf: true,
    });
  },
  disconnectOutlook() {
    return requestJson<{ disconnected: boolean }>("/api/admin/outlook/disconnect", {
      method: "POST",
      includeCsrf: true,
    });
  },

  // Campaigns
  listCampaigns() {
    return requestJson<{ campaigns: import("./types").CampaignSummary[] }>("/api/admin/campaigns");
  },
  createCampaign(name: string, is_test_mode: boolean) {
    return requestJson<import("./types").CampaignDetailResponse>("/api/admin/campaigns", {
      method: "POST",
      includeCsrf: true,
      body: JSON.stringify({ name, is_test_mode }),
    });
  },
  getCampaign(campaignId: string) {
    return requestJson<import("./types").CampaignDetailResponse>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}`
    );
  },
  updateCampaign(campaignId: string, payload: Record<string, unknown>) {
    return requestJson<import("./types").CampaignDetailResponse>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}`,
      {
        method: "PATCH",
        includeCsrf: true,
        body: JSON.stringify(payload),
      }
    );
  },
  resetTestData() {
    return requestJson<{ deleted_test_campaigns: number }>("/api/admin/test-data/reset", {
      method: "POST",
      includeCsrf: true,
    });
  },

  // Participants
  addParticipant(campaignId: string, payload: Record<string, unknown>) {
    return requestJson<{ participant: import("./types").ParticipantAdmin; warning: string | null }>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/participants`,
      { method: "POST", includeCsrf: true, body: JSON.stringify(payload) }
    );
  },
  updateParticipant(campaignId: string, participantId: string, payload: Record<string, unknown>) {
    return requestJson<{ participant: import("./types").ParticipantAdmin; warning: string | null }>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/participants/${encodeURIComponent(participantId)}`,
      { method: "PUT", includeCsrf: true, body: JSON.stringify(payload) }
    );
  },
  swapParticipantLetters(campaignId: string, participant_a_id: string, participant_b_id: string) {
    return requestJson<{ swapped: boolean; warning: string | null }>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/participants/swap`,
      {
        method: "POST",
        includeCsrf: true,
        body: JSON.stringify({ participant_a_id, participant_b_id }),
      }
    );
  },
  deleteParticipant(campaignId: string, participantId: string) {
    return requestJson<{ deleted: boolean }>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/participants/${encodeURIComponent(participantId)}`,
      { method: "DELETE", includeCsrf: true }
    );
  },

  // Tokens
  updateParticipantToken(
    campaignId: string,
    participantId: string,
    payload: Record<string, unknown>,
    regenerate = false
  ) {
    return requestJson<{ participant: import("./types").ParticipantAdmin }>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/participants/${encodeURIComponent(participantId)}/token?regenerate=${regenerate}`,
      { method: "PATCH", includeCsrf: true, body: JSON.stringify(payload) }
    );
  },
  updateSeniorQAToken(campaignId: string, payload: Record<string, unknown>, regenerate = false) {
    return requestJson<{ senior_qa: import("./types").SeniorQAAdmin }>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/senior-qa/token?regenerate=${regenerate}`,
      { method: "PATCH", includeCsrf: true, body: JSON.stringify(payload) }
    );
  },

  // Previews & Sends
  getPreviews(campaignId: string) {
    return requestJson<import("./types").EmailPreviewsResponse>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/previews`
    );
  },
  testSend(
    campaignId: string,
    recipient_email: string,
    recipient_name: string,
    kind: "participant" | "senior_qa"
  ) {
    return requestJson<{ sent: boolean; graph_message_id: string | null }>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/test-send`,
      {
        method: "POST",
        includeCsrf: true,
        body: JSON.stringify({ recipient_email, recipient_name, kind }),
      }
    );
  },
  sendCampaign(campaignId: string, confirm_send: boolean, force_resend = false) {
    return requestJson<{
      campaign_status: string;
      results: Array<{
        participant_id: string;
        name: string;
        email: string;
        status: string;
        error_summary: string | null;
      }>;
    }>(`/api/admin/campaigns/${encodeURIComponent(campaignId)}/send`, {
      method: "POST",
      includeCsrf: true,
      body: JSON.stringify({ confirm_send, force_resend }),
    });
  },
  sendSingleParticipant(campaignId: string, participantId: string) {
    return requestJson<{ success: boolean; status: string }>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/participants/${encodeURIComponent(participantId)}/send`,
      { method: "POST", includeCsrf: true }
    );
  },
  sendSeniorQA(campaignId: string) {
    return requestJson<{ success: boolean; status: string; email: string }>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/senior-qa/send`,
      { method: "POST", includeCsrf: true }
    );
  },
  markParticipantSent(campaignId: string, participantId: string) {
    return requestJson<{ status: string }>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/participants/${encodeURIComponent(participantId)}/mark-sent`,
      { method: "POST", includeCsrf: true }
    );
  },
  markSeniorQASent(campaignId: string) {
    return requestJson<{ status: string }>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/senior-qa/mark-sent`,
      { method: "POST", includeCsrf: true }
    );
  },
  getUnlockAdmin(campaignId: string) {
    return requestJson<import("./types").UnlockAdminInfo>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/unlock`
    );
  },
  renewAllLinks(campaignId: string) {
    return requestJson<{ renewed_letter_links: number; renewed_unlock_link: boolean; renewed_final_link: boolean }>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/links/renew`,
      { method: "POST", includeCsrf: true }
    );
  },
  previewFinalMails(campaignId: string) {
    return requestJson<import("./types").FinalMailsPreview>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/final-mails/preview`
    );
  },

  updateUnlockAdmin(
    campaignId: string,
    payload: {
      answer_name?: string;
      regenerate?: boolean;
      target_name?: string;
      target_email?: string;
      gift_code?: string;
      gift_pin?: string;
      district_link?: string;
    }
  ) {
    return requestJson<import("./types").UnlockAdminInfo>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/unlock`,
      { method: "PATCH", includeCsrf: true, body: JSON.stringify(payload) }
    );
  },
  saveBroadcastTemplate(
    campaignId: string,
    kind: import("./types").BroadcastKind,
    subject: string | null,
    body: string | null
  ) {
    return requestJson<import("./types").UnlockAdminInfo>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/broadcast/template`,
      { method: "PUT", includeCsrf: true, body: JSON.stringify({ kind, subject, body }) }
    );
  },
  previewBroadcast(campaignId: string, kind: import("./types").BroadcastKind, proof: string) {
    return requestJson<import("./types").BroadcastPreview>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/broadcast/preview`,
      { method: "POST", body: JSON.stringify({ kind, proof }) }
    );
  },
  sendBroadcast(campaignId: string, kind: import("./types").BroadcastKind, proof: string) {
    return requestJson<{
      sent: number;
      failed: number;
      results: Array<{ name: string; email: string; success: boolean; error_summary: string | null }>;
    }>(`/api/admin/campaigns/${encodeURIComponent(campaignId)}/broadcast/send`, {
      method: "POST",
      includeCsrf: true,
      body: JSON.stringify({ kind, proof, confirm_send: true }),
    });
  },
};
