export type InteractionType =
  | "scratch_card"
  | "envelope"
  | "hidden_scene"
  | "constellation"
  | "wheel"
  | "decrypt_doc"
  | "gift_box"
  | "golden_door";

export interface PublicParticipantData {
  participant_name: string;
  letter: string;
  interaction_type: InteractionType;
  interaction_label: string;
  interaction_description: string;
  completed: boolean;
  completed_at: string | null;
  instruction: string;
}

export interface PublicFinalData {
  recipient_name: string;
  title: string;
  message: string;
  revealed: boolean;
  revealed_at: string | null;
}

export interface OutlookStatus {
  configured: boolean;
  connected: boolean;
  needs_reauth: boolean;
  account_email: string | null;
  display_name: string | null;
  connected_at: string | null;
  last_error: string | null;
  authority: string;
  redirect_uri: string;
  client_type: "confidential" | "public";
}

export interface EmailTemplateConfig {
  participant_subject: string;
  participant_body_html: string;
  participant_body_text: string;
  final_subject: string;
  final_body_html: string;
  final_body_text: string;
}

export interface CampaignConfig {
  final_title: string;
  final_message: string;
  offline_location_placeholder: string;
  templates: EmailTemplateConfig;
}

export interface SeniorQAAdmin {
  mode: "separate" | "participant";
  linked_participant_id: string | null;
  name: string;
  email: string | null;
  final_url: string | null;
  token_status: "active" | "revoked" | "expired";
  expires_at: string | null;
  revealed: boolean;
  revealed_at: string | null;
  email_status: "draft" | "queued" | "sent" | "failed" | "resent";
  last_sent_at: string | null;
  last_error: string | null;
}

export interface CampaignSummary {
  id: string;
  name: string;
  status: "draft" | "ready" | "sending" | "sent" | "archived";
  is_test_mode: boolean;
  senior_qa: SeniorQAAdmin;
  config?: CampaignConfig;
  created_at: string;
  updated_at: string;
}

export interface ParticipantAdmin {
  id: string;
  campaign_id: string;
  name: string;
  email: string;
  letter: string;
  interaction_type: InteractionType;
  link_url: string | null;
  token_status: "active" | "revoked" | "expired";
  expires_at: string | null;
  completed: boolean;
  completed_at: string | null;
  email_status: "draft" | "queued" | "sent" | "failed" | "resent";
  last_sent_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface EmailLogEntry {
  id: string;
  campaign_id: string;
  recipient_type: "participant" | "senior_qa" | "test";
  recipient_ref: string | null;
  recipient_email: string;
  message_type: string;
  status: string;
  sent_at: string | null;
  graph_message_id: string | null;
  error_summary: string | null;
  created_at: string;
}

export interface CampaignReadiness {
  participant_count: number;
  missing_letters: string[];
  duplicate_letters: string[];
  participants_complete: boolean;
  senior_qa_configured: boolean;
  letter_a_participant_id: string | null;
}

export interface CampaignDetailResponse {
  campaign: CampaignSummary;
  participants: ParticipantAdmin[];
  email_logs: EmailLogEntry[];
  readiness: CampaignReadiness;
}

export interface EmailPreviewItem {
  participant_id: string;
  name: string;
  email: string;
  letter: string;
  link: string;
  subject: string;
  html_body: string;
  text_body: string;
}

export interface EmailPreviewsResponse {
  participant_previews: EmailPreviewItem[];
  senior_qa_preview: {
    name: string;
    email: string | null;
    link: string;
    subject: string;
    html_body: string;
    text_body: string;
  };
}
