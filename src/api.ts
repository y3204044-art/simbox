import type {
  AppSettings,
  Contact,
  DeviceInfo,
  DeviceStatusSummary,
  SecurityMeta,
  SmsMessage,
  SmsTemplate,
} from './types';

async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({ ok: false, error: 'תגובה לא תקינה מהשרת' }));
  return data as T;
}

export const api = {
  bootstrap: () =>
    apiFetch<{
      ok: boolean;
      security: SecurityMeta;
      lastDeviceUrl: string;
      settings: AppSettings;
      contacts: Contact[];
      templates: SmsTemplate[];
      profiles: Array<{ url: string; family: string; label: string; username: string; hasSavedPassword: boolean }>;
    }>('/api/bootstrap'),

  scan: (extraUrls: string[] = []) =>
    apiFetch<{
      ok: boolean;
      scannedCount: number;
      defaultGateway: string | null;
      durationMs: number;
      devices: DeviceInfo[];
    }>('/api/scan', {
      method: 'POST',
      body: JSON.stringify({ extraUrls }),
    }),

  probe: (url: string) =>
    apiFetch<{ ok: boolean; device?: DeviceInfo; error?: string }>('/api/probe', {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),

  login: (payload: {
    url: string;
    family: string;
    label?: string;
    username: string;
    password?: string;
    rememberPassword?: boolean;
    useSaved?: boolean;
  }) =>
    apiFetch<{ ok: boolean; error?: string; hasSavedPassword?: boolean; family?: string; username?: string }>(
      '/api/auth/login',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  systemVerify: (reason?: string) =>
    apiFetch<{ verified: boolean; method?: string; unavailable?: boolean; error?: string }>(
      '/api/auth/system-verify',
      { method: 'POST', body: JSON.stringify({ reason }) }
    ),

  forgetPassword: (url: string, username: string) =>
    apiFetch<{ ok: boolean }>('/api/auth/forget', {
      method: 'POST',
      body: JSON.stringify({ url, username }),
    }),

  logout: (url: string) =>
    apiFetch<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),

  getStatus: (url: string) =>
    apiFetch<{ ok: boolean; sessionExpired?: boolean; error?: string; summary?: DeviceStatusSummary; raw?: Record<string, any> }>(
      `/api/device/status?url=${encodeURIComponent(url)}`
    ),

  checkSmsCounts: (url: string) =>
    apiFetch<{
      ok: boolean;
      sessionExpired?: boolean;
      unsupported?: boolean;
      inboxCount?: number;
      unreadCount?: number;
      outboxCount?: number;
    }>(`/api/sms/check?url=${encodeURIComponent(url)}`),

  getAllSms: (url: string) =>
    apiFetch<{
      ok: boolean;
      sessionExpired?: boolean;
      error?: string;
      inboxCount: number;
      unreadCount: number;
      outboxCount: number;
      messages: SmsMessage[];
      note?: string;
    }>(`/api/sms/all?url=${encodeURIComponent(url)}`),

  uploadAttachment: (filename: string, mimeType: string, base64: string, expiry = '72h') =>
    apiFetch<{ ok: boolean; url?: string; filename?: string; provider?: string; error?: string }>(
      '/api/sms/upload-attachment',
      {
        method: 'POST',
        body: JSON.stringify({ filename, mimeType, base64, expiry }),
      }
    ),

  sendSms: (url: string, address: string, content: string) =>
    apiFetch<{ ok: boolean; sessionExpired?: boolean; error?: string }>('/api/sms/send', {
      method: 'POST',
      body: JSON.stringify({ url, address, content }),
    }),

  markRead: (url: string, ident: string) =>
    apiFetch<{ ok: boolean }>('/api/sms/read', {
      method: 'POST',
      body: JSON.stringify({ url, ident }),
    }),

  deleteSms: (url: string, box: 'inbox' | 'outbox', idents: string[], alsoArchive = false) =>
    apiFetch<{ ok: boolean; deleted?: number }>('/api/sms/delete', {
      method: 'POST',
      body: JSON.stringify({ url, box, idents, alsoArchive }),
    }),

  getSetting: (url: string, endpoint: string) =>
    apiFetch<{ ok: boolean; sessionExpired?: boolean; data?: Record<string, any>; error?: string }>(
      `/api/device/setting?url=${encodeURIComponent(url)}&endpoint=${encodeURIComponent(endpoint)}`
    ),

  setSetting: (url: string, endpoint: string, payload: Record<string, any>) =>
    apiFetch<{ ok: boolean; sessionExpired?: boolean; data?: Record<string, any>; error?: string }>(
      '/api/device/setting',
      { method: 'POST', body: JSON.stringify({ url, endpoint, payload }) }
    ),

  saveContact: (contact: Partial<Contact>) =>
    apiFetch<{ ok: boolean; contact: Contact; contacts: Contact[] }>('/api/contacts', {
      method: 'POST',
      body: JSON.stringify(contact),
    }),

  importContacts: (contacts: Array<{ name: string; phone: string; tag?: string }>) =>
    apiFetch<{ ok: boolean; added: number; updated: number; contacts: Contact[] }>('/api/contacts/import', {
      method: 'POST',
      body: JSON.stringify({ contacts }),
    }),

  saveTemplates: (templates: SmsTemplate[]) =>
    apiFetch<{ ok: boolean; templates: SmsTemplate[] }>('/api/templates', {
      method: 'POST',
      body: JSON.stringify({ templates }),
    }),

  deleteContact: (id: string) =>
    apiFetch<{ ok: boolean; contacts: Contact[] }>(`/api/contacts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  saveAppSettings: (settings: Partial<AppSettings>) =>
    apiFetch<{ ok: boolean; settings: AppSettings }>('/api/app-settings', {
      method: 'POST',
      body: JSON.stringify(settings),
    }),
};
