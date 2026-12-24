import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const DATA_DIR = path.join(os.homedir(), '.netstick-hub');
const DATA_FILE = path.join(DATA_DIR, 'data.json');

const DEFAULT_DATA = {
  contacts: [],
  profiles: [],
  lastDeviceUrl: 'http://192.168.100.1',
  settings: {
    theme: 'light',
    accent: 'blue',
    requireSystemAuth: false,
    autoScanOnLaunch: true,
    autoRefreshSeconds: 20,
    desktopNotifications: true,
  },
};

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

export function loadData() {
  ensureDir();
  try {
    if (!fs.existsSync(DATA_FILE)) {
      fs.writeFileSync(DATA_FILE, JSON.stringify(DEFAULT_DATA, null, 2), 'utf8');
      return structuredClone(DEFAULT_DATA);
    }
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_DATA,
      ...parsed,
      settings: { ...DEFAULT_DATA.settings, ...(parsed.settings || {}) },
    };
  } catch {
    return structuredClone(DEFAULT_DATA);
  }
}

export function saveData(data) {
  ensureDir();
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
}

function canonicalPhone(raw) {
  const cleaned = String(raw || '')
    .replace(/[\u200e\u200f\u202a-\u202e]/g, '')
    .trim();
  if (!cleaned) return '';
  if (/[a-zA-Z\u0590-\u05FF]/.test(cleaned)) return `alpha:${cleaned.toLowerCase()}`;
  let d = cleaned.replace(/[\s\-().]/g, '');
  if (d.startsWith('00')) d = '+' + d.slice(2);
  if (d.startsWith('+972')) {
    const rest = d.slice(4);
    return rest.startsWith('0') ? rest : '0' + rest;
  }
  if (d.startsWith('972') && d.length >= 11 && d.length <= 13) {
    const rest = d.slice(3);
    return rest.startsWith('0') ? rest : '0' + rest;
  }
  return d.startsWith('+') ? '+' + d.slice(1).replace(/\D/g, '') : d.replace(/\D/g, '');
}

export function upsertContact(contact) {
  const data = loadData();
  const normalizedPhone = canonicalPhone(contact.phone);
  if (!normalizedPhone) throw new Error('מספר טלפון חסר');

  const id = contact.id || `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const existingIdx = data.contacts.findIndex(
    (c) => c.id === contact.id || canonicalPhone(c.phone) === normalizedPhone
  );

  const record = {
    id: existingIdx >= 0 ? data.contacts[existingIdx].id : id,
    name: String(contact.name || '').trim() || normalizedPhone,
    phone: normalizedPhone.startsWith('alpha:') ? String(contact.phone || '').trim() : normalizedPhone,
    tag: String(contact.tag || '').trim(),
    note: String(contact.note || '').trim(),
    favorite: Boolean(contact.favorite),
    color: contact.color || pickColor(normalizedPhone),
    updatedAt: new Date().toISOString(),
  };

  if (existingIdx >= 0) {
    data.contacts[existingIdx] = record;
  } else {
    data.contacts.unshift(record);
  }
  saveData(data);
  return { contact: record, contacts: data.contacts };
}

export function deleteContact(id) {
  const data = loadData();
  data.contacts = data.contacts.filter((c) => c.id !== id);
  saveData(data);
  return data.contacts;
}

export function upsertProfile(profile) {
  const data = loadData();
  const url = String(profile.url || '').replace(/\/+$/, '');
  const idx = data.profiles.findIndex((p) => p.url === url);
  const record = {
    url,
    family: profile.family || 'ufi',
    label: profile.label || url,
    username: profile.username || 'admin',
    hasSavedPassword: Boolean(profile.hasSavedPassword),
    lastConnectedAt: new Date().toISOString(),
  };
  if (idx >= 0) {
    data.profiles[idx] = { ...data.profiles[idx], ...record };
  } else {
    data.profiles.unshift(record);
  }
  data.lastDeviceUrl = url;
  saveData(data);
  return data.profiles;
}

export function updateSettings(patch) {
  const data = loadData();
  data.settings = { ...data.settings, ...patch };
  saveData(data);
  return data.settings;
}

const PALETTE = [
  '#4285F4',
  '#34A853',
  '#EA4335',
  '#FBBC04',
  '#7B61FF',
  '#00ACC1',
  '#FF7043',
  '#EC407A',
];

function pickColor(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return PALETTE[hash % PALETTE.length];
}
