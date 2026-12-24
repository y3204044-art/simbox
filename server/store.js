import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const DATA_DIR = path.join(os.homedir(), '.netstick-hub');
const DATA_FILE = path.join(DATA_DIR, 'data.json');
const ARCHIVE_FILE = path.join(DATA_DIR, 'sms-archive.json');

const DEFAULT_TEMPLATES = [
  { id: 'tpl_1', title: 'אחזור אליך בקרוב', text: 'היי, כרגע לא פנוי — אחזור אליך בהקדם.' },
  { id: 'tpl_2', title: 'תודה רבה', text: 'תודה רבה, קיבלתי!' },
  { id: 'tpl_3', title: 'אפשר להתקשר?', text: 'היי, אפשר להתקשר אליך עכשיו?' },
];

const DEFAULT_DATA = {
  contacts: [],
  profiles: [],
  templates: DEFAULT_TEMPLATES,
  lastDeviceUrl: 'http://192.168.100.1',
  settings: {
    theme: 'light',
    accent: 'blue',
    requireSystemAuth: false,
    autoScanOnLaunch: true,
    autoRefreshSeconds: 25,
    desktopNotifications: true,
    autoArchiveSms: true,
  },
};

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

export function canonicalPhone(raw) {
  const cleaned = String(raw || '')
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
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
      templates: Array.isArray(parsed.templates) ? parsed.templates : DEFAULT_TEMPLATES,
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

export function bulkImportContacts(list) {
  const data = loadData();
  let added = 0;
  let updated = 0;

  for (const item of list || []) {
    const norm = canonicalPhone(item.phone);
    if (!norm) continue;
    const name = String(item.name || '').trim() || norm;
    const existingIdx = data.contacts.findIndex((c) => canonicalPhone(c.phone) === norm);
    const record = {
      id: existingIdx >= 0 ? data.contacts[existingIdx].id : `c_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name,
      phone: norm.startsWith('alpha:') ? String(item.phone || '').trim() : norm,
      tag: String(item.tag || (existingIdx >= 0 ? data.contacts[existingIdx].tag : 'מיובא')).trim(),
      note: String(item.note || (existingIdx >= 0 ? data.contacts[existingIdx].note : '')).trim(),
      favorite: existingIdx >= 0 ? Boolean(data.contacts[existingIdx].favorite) : false,
      color: existingIdx >= 0 ? data.contacts[existingIdx].color : pickColor(norm),
      updatedAt: new Date().toISOString(),
    };
    if (existingIdx >= 0) {
      data.contacts[existingIdx] = record;
      updated++;
    } else {
      data.contacts.unshift(record);
      added++;
    }
  }

  saveData(data);
  return { added, updated, contacts: data.contacts };
}

export function deleteContact(id) {
  const data = loadData();
  data.contacts = data.contacts.filter((c) => c.id !== id);
  saveData(data);
  return data.contacts;
}

export function saveTemplates(templates) {
  const data = loadData();
  data.templates = Array.isArray(templates) ? templates : DEFAULT_TEMPLATES;
  saveData(data);
  return data.templates;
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

// --- Local Automatic SMS Archive (never lose messages when SIM fills up!) ---
function loadArchiveMap() {
  ensureDir();
  try {
    if (!fs.existsSync(ARCHIVE_FILE)) return {};
    return JSON.parse(fs.readFileSync(ARCHIVE_FILE, 'utf8')) || {};
  } catch {
    return {};
  }
}

function saveArchiveMap(map) {
  ensureDir();
  fs.writeFileSync(ARCHIVE_FILE, JSON.stringify(map, null, 2), 'utf8');
}

function smsArchiveKey(m) {
  // Stable key across SIM reloads: box + canonical phone + timestamp + content prefix
  const p = canonicalPhone(m.address);
  return `${m.box}|${p}|${m.timestamp}|${String(m.content || '').slice(0, 60)}`;
}

export function mergeWithArchive(deviceUrl, liveMessages, enabled = true) {
  if (!enabled) return liveMessages.map((m) => ({ ...m, archivedOnly: false }));

  const hostKey = String(deviceUrl || 'default').replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const allArchives = loadArchiveMap();
  const bucket = allArchives[hostKey] || {};

  const liveKeys = new Set();
  for (const m of liveMessages) {
    const k = smsArchiveKey(m);
    liveKeys.add(k);
    bucket[k] = {
      ...m,
      archivedOnly: false,
      archivedAt: bucket[k]?.archivedAt || new Date().toISOString(),
    };
  }

  allArchives[hostKey] = bucket;
  saveArchiveMap(allArchives);

  // Return all live messages + any older archived messages that were deleted from the SIM
  const merged = liveMessages.map((m) => ({ ...m, archivedOnly: false }));
  for (const [k, archivedMsg] of Object.entries(bucket)) {
    if (!liveKeys.has(k)) {
      merged.push({
        ...archivedMsg,
        id: `arch_${archivedMsg.ident || k}`,
        unread: false,
        archivedOnly: true,
      });
    }
  }

  return merged.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
}

export function removeFromArchive(deviceUrl, box, idents) {
  const hostKey = String(deviceUrl || 'default').replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const allArchives = loadArchiveMap();
  const bucket = allArchives[hostKey];
  if (!bucket) return;
  const set = new Set((idents || []).map(String));
  for (const [k, m] of Object.entries(bucket)) {
    if (m.box === box && (set.has(String(m.ident)) || set.has(`arch_${m.ident}`))) {
      delete bucket[k];
    }
  }
  allArchives[hostKey] = bucket;
  saveArchiveMap(allArchives);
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
