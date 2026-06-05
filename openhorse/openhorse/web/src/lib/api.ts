// The dashboard can be served either at the root of its host (e.g.
// https://kanban.tilos.com/) or under a URL prefix when reverse-proxied
// (e.g. https://mission-control.tilos.com/hermes/). The Python backend
// injects ``window.__HERMES_BASE_PATH__`` into index.html based on the
// incoming ``X-Forwarded-Prefix`` header so the SPA can address its own
// ``/api/...`` and ``/dashboard-plugins/...`` URLs correctly without a
// rebuild. Empty string means "served at root".
function readBasePath(): string {
  if (typeof window === "undefined") return "";
  const raw = window.__HERMES_BASE_PATH__ ?? "";
  if (!raw) return "";
  // Normalise: ensure leading slash, strip trailing slash.
  const withLead = raw.startsWith("/") ? raw : `/${raw}`;
  return withLead.replace(/\/+$/, "");
}

export const HERMES_BASE_PATH = readBasePath();
const BASE = HERMES_BASE_PATH;

import type { DashboardTheme } from "@/themes/types";
import { getAuthToken } from "@/lib/auth";

// Ephemeral session token for protected endpoints.
// Injected into index.html by the server — never fetched via API.
declare global {
  interface Window {
    __HERMES_SESSION_TOKEN__?: string;
    __HERMES_BASE_PATH__?: string;
  }
}
let _sessionToken: string | null = null;
const SESSION_HEADER = "X-Hermes-Session-Token";

function setSessionHeader(headers: Headers, token: string): void {
  if (!headers.has(SESSION_HEADER)) {
    headers.set(SESSION_HEADER, token);
  }
}

export async function fetchJSON<T>(url: string, init?: RequestInit): Promise<T> {
  // Inject the session token into all /api/ requests.
  const headers = new Headers(init?.headers);
  const token = window.__HERMES_SESSION_TOKEN__;
  if (token) {
    setSessionHeader(headers, token);
  }

  // Add OpenHorse auth token if available
  const authToken = getAuthToken();
  if (authToken && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${authToken}`);
  }

  const res = await fetch(`${BASE}${url}`, { ...init, headers });
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`${res.status}: ${text}`);
  }
  return res.json();
}

async function getSessionToken(): Promise<string> {
  if (_sessionToken) return _sessionToken;
  const injected = window.__HERMES_SESSION_TOKEN__;
  if (injected) {
    _sessionToken = injected;
    return _sessionToken;
  }
  throw new Error("Session token not available — page must be served by the Hermes dashboard server");
}

export const api = {
  getStatus: () => fetchJSON<StatusResponse>("/api/status"),
  getSessions: (limit = 20, offset = 0) =>
    fetchJSON<PaginatedSessions>(`/api/sessions?limit=${limit}&offset=${offset}`),
  getSessionMessages: (id: string) =>
    fetchJSON<SessionMessagesResponse>(`/api/sessions/${encodeURIComponent(id)}/messages`),
  getSessionLatestDescendant: (id: string) =>
    fetchJSON<SessionLatestDescendantResponse>(
      `/api/sessions/${encodeURIComponent(id)}/latest-descendant`,
    ),
  deleteSession: (id: string) =>
    fetchJSON<{ ok: boolean }>(`/api/sessions/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  getLogs: (params: { file?: string; lines?: number; level?: string; component?: string }) => {
    const qs = new URLSearchParams();
    if (params.file) qs.set("file", params.file);
    if (params.lines) qs.set("lines", String(params.lines));
    if (params.level && params.level !== "ALL") qs.set("level", params.level);
    if (params.component && params.component !== "all") qs.set("component", params.component);
    return fetchJSON<LogsResponse>(`/api/logs?${qs.toString()}`);
  },
  getAnalytics: (days: number) =>
    fetchJSON<AnalyticsResponse>(`/api/analytics/usage?days=${days}`),
  getAnalyticsSessions: (params: {
    days: number;
    page?: number;
    page_size?: number;
    model?: string;
    source?: string;
    q?: string;
  }) => {
    const qs = new URLSearchParams();
    qs.set("days", String(params.days));
    if (params.page) qs.set("page", String(params.page));
    if (params.page_size) qs.set("page_size", String(params.page_size));
    if (params.model) qs.set("model", params.model);
    if (params.source) qs.set("source", params.source);
    if (params.q) qs.set("q", params.q);
    return fetchJSON<AnalyticsSessionsResponse>(
      `/api/analytics/sessions?${qs.toString()}`,
    );
  },
  getModelsAnalytics: (days: number) =>
    fetchJSON<ModelsAnalyticsResponse>(`/api/analytics/models?days=${days}`),
  getConfig: () => fetchJSON<Record<string, unknown>>("/api/config"),
  getDefaults: () => fetchJSON<Record<string, unknown>>("/api/config/defaults"),
  getSchema: () => fetchJSON<{ fields: Record<string, unknown>; category_order: string[] }>("/api/config/schema"),
  getModelInfo: () => fetchJSON<ModelInfoResponse>("/api/model/info"),
  getModelOptions: () => fetchJSON<ModelOptionsResponse>("/api/model/options"),
  getAuxiliaryModels: () => fetchJSON<AuxiliaryModelsResponse>("/api/model/auxiliary"),
  setModelAssignment: (body: ModelAssignmentRequest) =>
    fetchJSON<ModelAssignmentResponse>("/api/model/set", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  saveConfig: (config: Record<string, unknown>) =>
    fetchJSON<{ ok: boolean }>("/api/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config }),
    }),
  getConfigRaw: () => fetchJSON<{ yaml: string }>("/api/config/raw"),
  saveConfigRaw: (yaml_text: string) =>
    fetchJSON<{ ok: boolean }>("/api/config/raw", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ yaml_text }),
    }),
  getEnvVars: () => fetchJSON<Record<string, EnvVarInfo>>("/api/env"),
  setEnvVar: (key: string, value: string) =>
    fetchJSON<{ ok: boolean }>("/api/env", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, value }),
    }),
  deleteEnvVar: (key: string) =>
    fetchJSON<{ ok: boolean }>("/api/env", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key }),
    }),
  revealEnvVar: async (key: string) => {
    const token = await getSessionToken();
    return fetchJSON<{ key: string; value: string }>("/api/env/reveal", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [SESSION_HEADER]: token,
      },
      body: JSON.stringify({ key }),
    });
  },

  // Cron jobs
  getCronJobs: () => fetchJSON<CronJob[]>("/api/cron/jobs"),
  createCronJob: (job: { prompt: string; schedule: string; name?: string; deliver?: string }) =>
    fetchJSON<CronJob>("/api/cron/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(job),
    }),
  pauseCronJob: (id: string) =>
    fetchJSON<{ ok: boolean }>(`/api/cron/jobs/${id}/pause`, { method: "POST" }),
  resumeCronJob: (id: string) =>
    fetchJSON<{ ok: boolean }>(`/api/cron/jobs/${id}/resume`, { method: "POST" }),
  triggerCronJob: (id: string) =>
    fetchJSON<{ ok: boolean }>(`/api/cron/jobs/${id}/trigger`, { method: "POST" }),
  deleteCronJob: (id: string) =>
    fetchJSON<{ ok: boolean }>(`/api/cron/jobs/${id}`, { method: "DELETE" }),

  // Weixin (WeChat) QR binding
  getWeixinStatus: () => fetchJSON<WeixinConnectionStatus>("/api/platforms/weixin/status"),
  startWeixinQr: () =>
    fetchJSON<WeixinQrStartResponse>("/api/platforms/weixin/qr/start", { method: "POST" }),
  pollWeixinQr: (sessionId: string) =>
    fetchJSON<WeixinQrPollResponse>(
      `/api/platforms/weixin/qr/status?session_id=${encodeURIComponent(sessionId)}`,
    ),
  finalizeWeixinBinding: (sessionId: string) =>
    fetchJSON<WeixinFinalizeResponse>("/api/platforms/weixin/qr/finalize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: sessionId }),
    }),

  // Profiles (minimal)
  getProfiles: () =>
    fetchJSON<{ profiles: ProfileInfo[] }>("/api/profiles"),
  createProfile: (body: { name: string; clone_from_default: boolean }) =>
    fetchJSON<{ ok: boolean; name: string; path: string }>("/api/profiles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  renameProfile: (name: string, newName: string) =>
    fetchJSON<{ ok: boolean; name: string; path: string }>(
      `/api/profiles/${encodeURIComponent(name)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ new_name: newName }),
      },
    ),
  deleteProfile: (name: string) =>
    fetchJSON<{ ok: boolean }>(
      `/api/profiles/${encodeURIComponent(name)}`,
      { method: "DELETE" },
    ),
  getProfileSetupCommand: (name: string) =>
    fetchJSON<{ command: string }>(
      `/api/profiles/${encodeURIComponent(name)}/setup-command`,
    ),
  getProfileSoul: (name: string) =>
    fetchJSON<{ content: string; exists: boolean }>(
      `/api/profiles/${encodeURIComponent(name)}/soul`,
    ),
  updateProfileSoul: (name: string, content: string) =>
    fetchJSON<{ ok: boolean }>(
      `/api/profiles/${encodeURIComponent(name)}/soul`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      },
    ),

  // Skills & Toolsets
  getSkills: () => fetchJSON<SkillInfo[]>("/api/skills"),
  toggleSkill: (name: string, enabled: boolean) =>
    fetchJSON<{ ok: boolean }>("/api/skills/toggle", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, enabled }),
    }),
  getToolsets: () => fetchJSON<ToolsetInfo[]>("/api/tools/toolsets"),

  // Session search (FTS5)
  searchSessions: (q: string) =>
    fetchJSON<SessionSearchResponse>(`/api/sessions/search?q=${encodeURIComponent(q)}`),

  // OAuth provider management
  getOAuthProviders: () =>
    fetchJSON<OAuthProvidersResponse>("/api/providers/oauth"),
  disconnectOAuthProvider: async (providerId: string) => {
    const token = await getSessionToken();
    return fetchJSON<{ ok: boolean; provider: string }>(
      `/api/providers/oauth/${encodeURIComponent(providerId)}`,
      {
        method: "DELETE",
        headers: { [SESSION_HEADER]: token },
      },
    );
  },
  startOAuthLogin: async (providerId: string) => {
    const token = await getSessionToken();
    return fetchJSON<OAuthStartResponse>(
      `/api/providers/oauth/${encodeURIComponent(providerId)}/start`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          [SESSION_HEADER]: token,
        },
        body: "{}",
      },
    );
  },
  submitOAuthCode: async (providerId: string, sessionId: string, code: string) => {
    const token = await getSessionToken();
    return fetchJSON<OAuthSubmitResponse>(
      `/api/providers/oauth/${encodeURIComponent(providerId)}/submit`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          [SESSION_HEADER]: token,
        },
        body: JSON.stringify({ session_id: sessionId, code }),
      },
    );
  },
  pollOAuthSession: (providerId: string, sessionId: string) =>
    fetchJSON<OAuthPollResponse>(
      `/api/providers/oauth/${encodeURIComponent(providerId)}/poll/${encodeURIComponent(sessionId)}`,
    ),
  cancelOAuthSession: async (sessionId: string) => {
    const token = await getSessionToken();
    return fetchJSON<{ ok: boolean }>(
      `/api/providers/oauth/sessions/${encodeURIComponent(sessionId)}`,
      {
        method: "DELETE",
        headers: { [SESSION_HEADER]: token },
      },
    );
  },

  // Gateway / update actions
  restartGateway: () =>
    fetchJSON<ActionResponse>("/api/gateway/restart", { method: "POST" }),
  updateHermes: () =>
    fetchJSON<ActionResponse>("/api/hermes/update", { method: "POST" }),
  getActionStatus: (name: string, lines = 200) =>
    fetchJSON<ActionStatusResponse>(
      `/api/actions/${encodeURIComponent(name)}/status?lines=${lines}`,
    ),

  // Dashboard plugins
  getPlugins: () =>
    fetchJSON<PluginManifestResponse[]>("/api/dashboard/plugins"),
  rescanPlugins: () =>
    fetchJSON<{ ok: boolean; count: number }>("/api/dashboard/plugins/rescan"),

  getPluginsHub: () => fetchJSON<PluginsHubResponse>("/api/dashboard/plugins/hub"),

  installAgentPlugin: (body: AgentPluginInstallRequest) =>
    fetchJSON<AgentPluginInstallResponse>("/api/dashboard/agent-plugins/install", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body }),
    }),

  enableAgentPlugin: (name: string) =>
    fetchJSON<{ ok: boolean; name: string; unchanged?: boolean }>(
      `/api/dashboard/agent-plugins/${encodeURIComponent(name)}/enable`,
      { method: "POST" },
    ),

  disableAgentPlugin: (name: string) =>
    fetchJSON<{ ok: boolean; name: string; unchanged?: boolean }>(
      `/api/dashboard/agent-plugins/${encodeURIComponent(name)}/disable`,
      { method: "POST" },
    ),

  updateAgentPlugin: (name: string) =>
    fetchJSON<AgentPluginUpdateResponse>(
      `/api/dashboard/agent-plugins/${encodeURIComponent(name)}/update`,
      { method: "POST" },
    ),

  removeAgentPlugin: (name: string) =>
    fetchJSON<{ ok: boolean; name: string }>(
      `/api/dashboard/agent-plugins/${encodeURIComponent(name)}`,
      { method: "DELETE" },
    ),

  savePluginProviders: (body: PluginProvidersPutRequest) =>
    fetchJSON<{ ok: boolean }>("/api/dashboard/plugin-providers", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),

  setPluginVisibility: (name: string, hidden: boolean) =>
    fetchJSON<{ ok: boolean; name: string; hidden: boolean }>(
      `/api/dashboard/plugins/${encodeURIComponent(name)}/visibility`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hidden }),
      },
    ),

  // OpenHorse Authentication
  login: (body: { username: string; password: string }) =>
    fetchJSON<LoginResponse>("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  getMe: () => fetchJSON<AuthUser>("/api/auth/me"),

  // OpenHorse Admin - Announcements
  getAdminAnnouncements: () => fetchJSON<Announcement[]>("/api/admin/announcements"),
  createAdminAnnouncement: (body: Partial<Announcement>) =>
    fetchJSON<Announcement>("/api/admin/announcements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  updateAdminAnnouncement: (id: string, body: Partial<Announcement>) =>
    fetchJSON<Announcement>(`/api/admin/announcements/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  deleteAdminAnnouncement: (id: string) =>
    fetchJSON<{ ok: boolean; id: string }>(`/api/admin/announcements/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  publishAdminAnnouncement: (id: string) =>
    fetchJSON<Announcement>(`/api/admin/announcements/${encodeURIComponent(id)}/publish`, {
      method: "POST",
    }),
  disableAdminAnnouncement: (id: string) =>
    fetchJSON<Announcement>(`/api/admin/announcements/${encodeURIComponent(id)}/disable`, {
      method: "POST",
    }),
  getLatestAnnouncement: () =>
    fetchJSON<{ announcement: Announcement | null; id?: string; title?: string; content?: string; createdAt?: string }>(
      "/api/announcements/latest"
    ),

  // OpenHorse Admin - Skills
  getAdminSkills: () => fetchJSON<PublishedSkill[]>("/api/admin/skills"),
  createAdminSkill: (body: Partial<PublishedSkill>) =>
    fetchJSON<PublishedSkill>("/api/admin/skills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  uploadAdminSkill: (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return fetchJSON<PublishedSkill>("/api/admin/skills/upload", {
      method: "POST",
      body: formData,
    });
  },
  updateAdminSkill: (id: string, body: Partial<PublishedSkill>) =>
    fetchJSON<PublishedSkill>(`/api/admin/skills/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  deleteAdminSkill: (id: string) =>
    fetchJSON<{ ok: boolean; id: string }>(`/api/admin/skills/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  publishAdminSkill: (id: string) =>
    fetchJSON<PublishedSkill>(`/api/admin/skills/${encodeURIComponent(id)}/publish`, {
      method: "POST",
    }),
  disableAdminSkill: (id: string) =>
    fetchJSON<PublishedSkill>(`/api/admin/skills/${encodeURIComponent(id)}/disable`, {
      method: "POST",
    }),

  // OpenHorse User - Plaza Skills
  getPlazaSkills: () => fetchJSON<PublishedSkill[]>("/api/plaza/skills"),
  subscribePlazaSkill: (id: string) =>
    fetchJSON<{ id: string; subscribed: boolean; subscriberCount: number }>(
      `/api/plaza/skills/${encodeURIComponent(id)}/subscribe`,
      { method: "POST" }
    ),
  unsubscribePlazaSkill: (id: string) =>
    fetchJSON<{ id: string; subscribed: boolean; subscriberCount: number }>(
      `/api/plaza/skills/${encodeURIComponent(id)}/subscribe`,
      { method: "DELETE" }
    ),

  // OpenHorse Admin - Models
  getAdminModels: () => fetchJSON<PublishedModel[]>("/api/admin/models"),
  createAdminModel: (body: Partial<PublishedModel>) =>
    fetchJSON<PublishedModel>("/api/admin/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  updateAdminModel: (id: string, body: Partial<PublishedModel>) =>
    fetchJSON<PublishedModel>(`/api/admin/models/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  deleteAdminModel: (id: string) =>
    fetchJSON<{ ok: boolean; id: string }>(`/api/admin/models/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  publishAdminModel: (id: string) =>
    fetchJSON<PublishedModel>(`/api/admin/models/${encodeURIComponent(id)}/publish`, {
      method: "POST",
    }),
  disableAdminModel: (id: string) =>
    fetchJSON<PublishedModel>(`/api/admin/models/${encodeURIComponent(id)}/disable`, {
      method: "POST",
    }),

  // OpenHorse User - Plaza Models
  getPlazaModels: () => fetchJSON<PublishedModel[]>("/api/plaza/models"),
  subscribePlazaModel: (id: string) =>
    fetchJSON<{ id: string; subscribed: boolean; subscriberCount: number }>(
      `/api/plaza/models/${encodeURIComponent(id)}/subscribe`,
      { method: "POST" }
    ),
  unsubscribePlazaModel: (id: string) =>
    fetchJSON<{ id: string; subscribed: boolean; subscriberCount: number }>(
      `/api/plaza/models/${encodeURIComponent(id)}/subscribe`,
      { method: "DELETE" }
    ),

  // OpenHorse Admin - Domestic providers
  getAdminDomesticProviders: () =>
    fetchJSON<DomesticProvider[]>("/api/admin/providers/domestic"),
  createAdminProvider: (body: CreateAdminProviderRequest) =>
    fetchJSON<DomesticProvider>("/api/admin/providers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  enableAdminProvider: (providerId: string) =>
    fetchJSON<{ ok: boolean; id: string; enabled: boolean }>(
      `/api/admin/providers/${encodeURIComponent(providerId)}/enable`,
      { method: "POST" },
    ),
  disableAdminProvider: (providerId: string) =>
    fetchJSON<{ ok: boolean; id: string; enabled: boolean }>(
      `/api/admin/providers/${encodeURIComponent(providerId)}/disable`,
      { method: "POST" },
    ),
  testAdminProvider: (providerId: string) =>
    fetchJSON<{ ok: boolean; id: string; status: string; message?: string }>(
      `/api/admin/providers/${encodeURIComponent(providerId)}/test`,
      { method: "POST" },
    ),

  // OpenHorse Admin - Accounts
  getAdminAccounts: () => fetchJSON<Account[]>("/api/admin/accounts"),
  enableAdminAccount: (accountId: string) =>
    fetchJSON<{ ok: boolean; id: string; status: Account["status"] }>(
      `/api/admin/accounts/${encodeURIComponent(accountId)}/enable`,
      { method: "POST" },
    ),
  disableAdminAccount: (accountId: string) =>
    fetchJSON<{ ok: boolean; id: string; status: Account["status"] }>(
      `/api/admin/accounts/${encodeURIComponent(accountId)}/disable`,
      { method: "POST" },
    ),
  resetAdminAccountPassword: (accountId: string) =>
    fetchJSON<{ ok: boolean; id: string; newPassword: string }>(
      `/api/admin/accounts/${encodeURIComponent(accountId)}/reset-password`,
      { method: "POST" },
    ),
  deleteAdminAccount: (accountId: string) =>
    fetchJSON<{ ok: boolean; id: string }>(
      `/api/admin/accounts/${encodeURIComponent(accountId)}`,
      { method: "DELETE" },
    ),

  // OpenHorse Admin - Dashboard
  getAdminDashboardSummary: () =>
    fetchJSON<DashboardSummary>("/api/admin/dashboard/summary"),
  getAdminRechargeRanking: () =>
    fetchJSON<UserRanking[]>("/api/admin/dashboard/users-ranking/recharge"),
  getAdminTokenUsageRanking: () =>
    fetchJSON<UserRanking[]>("/api/admin/dashboard/users-ranking/token"),

  // OpenHorse User - Recharge
  getRechargeBalance: () => fetchJSON<RechargeBalanceResponse>("/api/recharge/balance"),
  getRechargeOrders: () => fetchJSON<RechargeOrder[]>("/api/recharge/orders"),
  createRechargeOrder: (body: CreateRechargeOrderRequest) =>
    fetchJSON<RechargeOrder>("/api/recharge/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  cancelRechargeOrder: (orderId: string) =>
    fetchJSON<{ ok: boolean; id: string; status: RechargeOrder["status"] }>(
      `/api/recharge/orders/${encodeURIComponent(orderId)}/cancel`,
      { method: "POST" },
    ),

  // Dashboard themes
  getThemes: () =>
    fetchJSON<DashboardThemesResponse>("/api/dashboard/themes"),
  setTheme: (name: string) =>
    fetchJSON<{ ok: boolean; theme: string }>("/api/dashboard/theme", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    }),
};

export interface ActionResponse {
  name: string;
  ok: boolean;
  pid: number;
}

export interface ActionStatusResponse {
  exit_code: number | null;
  lines: string[];
  name: string;
  pid: number | null;
  running: boolean;
}

export interface PlatformStatus {
  error_code?: string;
  error_message?: string;
  state: string;
  updated_at: string;
}

export interface StatusResponse {
  active_sessions: number;
  config_path: string;
  config_version: number;
  env_path: string;
  gateway_exit_reason: string | null;
  gateway_health_url: string | null;
  gateway_pid: number | null;
  gateway_platforms: Record<string, PlatformStatus>;
  gateway_running: boolean;
  gateway_state: string | null;
  gateway_updated_at: string | null;
  hermes_home: string;
  latest_config_version: number;
  release_date: string;
  version: string;
}

export interface SessionInfo {
  id: string;
  source: string | null;
  model: string | null;
  title: string | null;
  started_at: number;
  ended_at: number | null;
  last_active: number;
  is_active: boolean;
  message_count: number;
  tool_call_count: number;
  input_tokens: number;
  output_tokens: number;
  preview: string | null;
  parent_session_id?: string | null;
}

export interface SessionLatestDescendantResponse {
  requested_session_id: string;
  session_id: string;
  path: string[];
  changed: boolean;
}

export interface PaginatedSessions {
  sessions: SessionInfo[];
  total: number;
  limit: number;
  offset: number;
}

export interface EnvVarInfo {
  is_set: boolean;
  redacted_value: string | null;
  description: string;
  url: string | null;
  category: string;
  is_password: boolean;
  tools: string[];
  advanced: boolean;
}

export interface SessionMessage {
  role: "user" | "assistant" | "system" | "tool";
  content: string | null;
  tool_calls?: Array<{
    id: string;
    function: { name: string; arguments: string };
  }>;
  tool_name?: string;
  tool_call_id?: string;
  timestamp?: number;
}

export interface SessionMessagesResponse {
  session_id: string;
  messages: SessionMessage[];
}

export interface LogsResponse {
  file: string;
  lines: string[];
}

export interface AnalyticsDailyEntry {
  day: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  reasoning_tokens: number;
  estimated_cost: number;
  actual_cost: number;
  sessions: number;
  api_calls: number;
}

export interface AnalyticsModelEntry {
  model: string;
  input_tokens: number;
  output_tokens: number;
  estimated_cost: number;
  sessions: number;
  api_calls: number;
}

export interface AnalyticsSkillEntry {
  skill: string;
  view_count: number;
  manage_count: number;
  total_count: number;
  percentage: number;
  last_used_at: number | null;
}

export interface AnalyticsSkillsSummary {
  total_skill_loads: number;
  total_skill_edits: number;
  total_skill_actions: number;
  distinct_skills_used: number;
}

export interface AnalyticsResponse {
  daily: AnalyticsDailyEntry[];
  daily_by_model: AnalyticsDailyByModelEntry[];
  by_model: AnalyticsModelEntry[];
  totals: {
    total_input: number;
    total_output: number;
    total_cache_read: number;
    total_reasoning: number;
    total_estimated_cost: number;
    total_actual_cost: number;
    total_sessions: number;
    total_api_calls: number;
  };
  skills: {
    summary: AnalyticsSkillsSummary;
    top_skills: AnalyticsSkillEntry[];
  };
}

export interface AnalyticsDailyByModelEntry {
  day: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  estimated_cost: number;
  sessions: number;
}

export interface AnalyticsSessionRow {
  id: string;
  source: string;
  model: string | null;
  started_at: number;
  ended_at: number | null;
  title: string | null;
  message_count: number;
  tool_call_count: number;
  api_call_count: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  reasoning_tokens: number;
  estimated_cost_usd: number | null;
  actual_cost_usd: number | null;
  end_reason: string | null;
}

export interface AnalyticsSessionsResponse {
  rows: AnalyticsSessionRow[];
  total: number;
  page: number;
  page_size: number;
  period_days: number;
}

export interface ProfileInfo {
  name: string;
  path: string;
  is_default: boolean;
  model: string | null;
  provider: string | null;
  has_env: boolean;
  skill_count: number;
}

export interface ModelsAnalyticsModelEntry {
  model: string;
  provider: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  reasoning_tokens: number;
  estimated_cost: number;
  actual_cost: number;
  sessions: number;
  api_calls: number;
  tool_calls: number;
  last_used_at: number;
  avg_tokens_per_session: number;
  capabilities: {
    supports_tools?: boolean;
    supports_vision?: boolean;
    supports_reasoning?: boolean;
    context_window?: number;
    max_output_tokens?: number;
    model_family?: string;
  };
}

export interface ModelsAnalyticsResponse {
  models: ModelsAnalyticsModelEntry[];
  totals: {
    distinct_models: number;
    total_input: number;
    total_output: number;
    total_cache_read: number;
    total_reasoning: number;
    total_estimated_cost: number;
    total_actual_cost: number;
    total_sessions: number;
    total_api_calls: number;
  };
  period_days: number;
}

export interface CronJob {
  id: string;
  name?: string | null;
  prompt?: string | null;
  script?: string | null;
  schedule?: { kind?: string; expr?: string; display?: string };
  schedule_display?: string | null;
  enabled: boolean;
  state?: string | null;
  deliver?: string | null;
  last_run_at?: string | null;
  next_run_at?: string | null;
  last_error?: string | null;
}

export interface SkillInfo {
  name: string;
  description: string;
  category: string;
  enabled: boolean;
}

export interface ToolsetInfo {
  name: string;
  label: string;
  description: string;
  enabled: boolean;
  configured: boolean;
  tools: string[];
}

export interface SessionSearchResult {
  session_id: string;
  snippet: string;
  role: string | null;
  source: string | null;
  model: string | null;
  session_started: number | null;
}

export interface SessionSearchResponse {
  results: SessionSearchResult[];
}

// ── Model info types ──────────────────────────────────────────────────

export interface ModelInfoResponse {
  model: string;
  provider: string;
  auto_context_length: number;
  config_context_length: number;
  effective_context_length: number;
  capabilities: {
    supports_tools?: boolean;
    supports_vision?: boolean;
    supports_reasoning?: boolean;
    context_window?: number;
    max_output_tokens?: number;
    model_family?: string;
  };
}

// ── Model options / assignment types ──────────────────────────────────

export interface ModelOptionProvider {
  name: string;
  slug: string;
  models?: string[];
  total_models?: number;
  is_current?: boolean;
  is_user_defined?: boolean;
  source?: string;
  warning?: string;
}

export interface ModelOptionsResponse {
  model?: string;
  provider?: string;
  providers?: ModelOptionProvider[];
}

export interface AuxiliaryTaskAssignment {
  task: string;
  provider: string;
  model: string;
  base_url: string;
}

export interface AuxiliaryModelsResponse {
  tasks: AuxiliaryTaskAssignment[];
  main: { provider: string; model: string };
}

export interface ModelAssignmentRequest {
  scope: "main" | "auxiliary";
  provider: string;
  model: string;
  /** For auxiliary: task slot name, "" for all, "__reset__" to reset all. */
  task?: string;
}

export interface ModelAssignmentResponse {
  ok: boolean;
  scope?: string;
  provider?: string;
  model?: string;
  tasks?: string[];
  reset?: boolean;
}

// ── OAuth provider types ────────────────────────────────────────────────

export interface OAuthProviderStatus {
  logged_in: boolean;
  source?: string | null;
  source_label?: string | null;
  token_preview?: string | null;
  expires_at?: string | null;
  has_refresh_token?: boolean;
  last_refresh?: string | null;
  error?: string;
}

export interface OAuthProvider {
  id: string;
  name: string;
  /** "pkce" (browser redirect + paste code), "device_code" (show code + URL),
   *  or "external" (delegated to a separate CLI like Claude Code or Qwen). */
  flow: "pkce" | "device_code" | "external";
  cli_command: string;
  docs_url: string;
  status: OAuthProviderStatus;
}

export interface OAuthProvidersResponse {
  providers: OAuthProvider[];
}

/** Discriminated union — the shape of /start depends on the flow. */
export type OAuthStartResponse =
  | {
      session_id: string;
      flow: "pkce";
      auth_url: string;
      expires_in: number;
    }
  | {
      session_id: string;
      flow: "device_code";
      user_code: string;
      verification_url: string;
      expires_in: number;
      poll_interval: number;
    };

export interface OAuthSubmitResponse {
  ok: boolean;
  status: "approved" | "error";
  message?: string;
}

export interface OAuthPollResponse {
  session_id: string;
  status: "pending" | "approved" | "denied" | "expired" | "error";
  error_message?: string | null;
  expires_at?: number | null;
}

// ── Dashboard theme types ──────────────────────────────────────────────

export interface DashboardThemeSummary {
  description: string;
  label: string;
  name: string;
  /** Full theme definition for user themes; undefined for built-ins
   *  (which the frontend already has locally). */
  definition?: DashboardTheme;
}

export interface DashboardThemesResponse {
  active: string;
  themes: DashboardThemeSummary[];
}

// ── Dashboard plugin types ─────────────────────────────────────────────

export interface PluginManifestResponse {
  name: string;
  label: string;
  description: string;
  icon: string;
  version: string;
  tab: {
    path: string;
    position?: string;
    override?: string;
    hidden?: boolean;
  };
  slots?: string[];
  entry: string;
  css?: string | null;
  has_api: boolean;
  source: string;
}

export interface HubAgentPluginRow {
  name: string;
  version: string;
  description: string;
  source: string;
  runtime_status: "disabled" | "enabled" | "inactive";
  has_dashboard_manifest: boolean;
  dashboard_manifest: PluginManifestResponse | null;
  path: string;
  can_remove: boolean;
  can_update_git: boolean;
  auth_required: boolean;
  auth_command: string;
  user_hidden: boolean;
}

export interface PluginsHubProviders {
  memory_provider: string;
  memory_options: Array<{ name: string; description: string }>;
  context_engine: string;
  context_options: Array<{ name: string; description: string }>;
}

export interface PluginsHubResponse {
  plugins: HubAgentPluginRow[];
  orphan_dashboard_plugins: PluginManifestResponse[];
  providers: PluginsHubProviders;
}

export interface AgentPluginInstallRequest {
  identifier: string;
  force?: boolean;
  enable?: boolean;
}

export interface AgentPluginInstallResponse {
  ok: boolean;
  plugin_name?: string;
  warnings?: string[];
  missing_env?: string[];
  after_install_path?: string | null;
  enabled?: boolean;
  error?: string;
}

export interface AgentPluginUpdateResponse {
  ok: boolean;
  name?: string;
  output?: string;
  unchanged?: boolean;
  error?: string;
}

export interface PluginProvidersPutRequest {
  memory_provider?: string;
  context_engine?: string;
}

export interface WeixinConnectionStatus {
  configured: boolean;
  account_id: string;
  user_id: string;
  dm_policy: string;
}

export interface WeixinQrStartResponse {
  session_id: string;
  scan_url: string;
  qr_image_base64?: string | null;
  status: string;
}

export interface WeixinQrPollResponse {
  session_id: string;
  status: string;
  message: string;
  scan_url: string;
  qr_image_base64?: string | null;
  confirmed: boolean;
  account_id: string;
  user_id: string;
}

// OpenHorse Authentication types
export type UserRole = "user" | "admin";

export interface AuthUser {
  username: string;
  role: UserRole;
}

export interface LoginResponse {
  ok: boolean;
  user: AuthUser;
  token: string;
}

// OpenHorse Announcement types
export interface Announcement {
  id: string;
  title: string;
  content: string;
  status: "draft" | "published" | "disabled";
  createdAt: string;
  updatedAt: string;
}

// OpenHorse Skill types
export interface PublishedSkill {
  id: string;
  name: string;
  title: string;
  description: string;
  category: string;
  version: string;
  icon: string;
  author: string;
  subscriberCount: number;
  subscribed?: boolean;
  status: "draft" | "published" | "disabled";
  fileName: string;
  storagePath: string;
  createdAt: string;
  updatedAt: string;
}

// OpenHorse Model types
export interface PublishedModel {
  id: string;
  name: string;
  provider: string;
  model: string;
  description: string;
  capabilities: string[];
  icon: string;
  category: string;
  subscriberCount: number;
  subscribed?: boolean;
  status: "draft" | "published" | "disabled";
  createdAt: string;
  updatedAt: string;
}

// OpenHorse provider management types
export interface DomesticProviderModel {
  id: string;
  name: string;
  model: string;
  description: string;
  contextWindow?: number;
  supportsTools?: boolean;
  supportsVision?: boolean;
  supportsReasoning?: boolean;
}

export interface DomesticProvider {
  id: string;
  vendor: string;
  displayName: string;
  models: DomesticProviderModel[];
  apiMode: "http_api";
  baseUrl: string;
  apiKeyConfigured: boolean;
  status: "completed" | "developing" | "disabled";
  enabled: boolean;
  lastTestedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateAdminProviderRequest {
  provider: string;
  apiKey: string;
  baseUrl: string;
  model: string;
}

// OpenHorse account management types
export interface Account {
  id: string;
  username: string;
  role: "user" | "admin";
  status: "active" | "disabled";
  tokenBalance: number;
  totalRechargeAmount: number;
  totalTokenUsed: number;
  createdAt: string;
  lastLoginAt?: string;
}

// OpenHorse recharge types
export interface RechargeOrder {
  id: string;
  orderNo: string;
  userId: string;
  username: string;
  amountCny: number;
  tokenAmount: number;
  paymentMethod: "wechat" | "alipay";
  paymentUrl?: string;
  qrCodeUrl?: string;
  status: "pending" | "paid" | "failed" | "cancelled" | "expired";
  createdAt: string;
  paidAt?: string;
  expiredAt?: string;
}

export interface RechargeBalanceResponse {
  balance: number;
}

export interface CreateRechargeOrderRequest {
  amountCny: number;
  paymentMethod: RechargeOrder["paymentMethod"];
}

// OpenHorse admin dashboard types
export interface DashboardSummary {
  totalRecharge: number;
  todayRecharge: number;
  monthRecharge: number;
  totalTokenUsed: number;
  todayTokenUsed: number;
  monthTokenUsed: number;
  totalUsers: number;
  activeUsers: number;
  totalOrders: number;
  successOrders: number;
  failedOrders: number;
}

export interface UserRanking {
  username: string;
  amount: number;
}

export interface WeixinFinalizeResponse {
  ok: boolean;
  account_id: string;
  user_id: string;
  gateway_restart_required?: boolean;
  gateway_restart?: { ok: boolean; pid?: number; error?: string };
}
