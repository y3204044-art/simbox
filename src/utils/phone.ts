/**
 * Canonical phone-number normalization & Hebrew date formatting utilities.
 * Ensures incoming (+97250...) and outgoing (050...) SMS messages for the same
 * person ALWAYS merge into one continuous chat thread and match contacts.
 */

export function stripFormatting(raw: string): string {
  return String(raw || '')
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim();
}

export function canonicalPhoneKey(raw: string): string {
  const cleaned = stripFormatting(raw);
  if (!cleaned) return '';

  // Alphanumeric sender IDs (e.g. "HotMobile", "Google", "Leumi")
  if (/[a-zA-Z\u0590-\u05FF]/.test(cleaned)) {
    return `alpha:${cleaned.replace(/\s+/g, ' ').toLowerCase()}`;
  }

  let digits = cleaned.replace(/[\s\-().]/g, '');
  if (digits.startsWith('00')) {
    digits = '+' + digits.slice(2);
  }

  // Normalize all Israeli number variants (+972 / 972 / +9720 / 0...)
  if (digits.startsWith('+972')) {
    const rest = digits.slice(4);
    return rest.startsWith('0') ? rest : '0' + rest;
  }
  if (digits.startsWith('972') && digits.length >= 11 && digits.length <= 13) {
    const rest = digits.slice(3);
    return rest.startsWith('0') ? rest : '0' + rest;
  }

  // Keep leading + for other international numbers, otherwise pure digits
  return digits.startsWith('+')
    ? '+' + digits.slice(1).replace(/\D/g, '')
    : digits.replace(/\D/g, '');
}

export function dialablePhone(raw: string): string {
  const key = canonicalPhoneKey(raw);
  if (key.startsWith('alpha:')) return stripFormatting(raw);
  return key || stripFormatting(raw);
}

export function formatDisplayPhone(raw: string): string {
  const key = canonicalPhoneKey(raw);
  if (!key || key.startsWith('alpha:')) return stripFormatting(raw);
  // Israeli 10-digit mobile (05X-XXX-XXXX) or VoIP (07X-XXX-XXXX)
  if (/^0[57]\d{8}$/.test(key)) {
    return `${key.slice(0, 3)}-${key.slice(3, 6)}-${key.slice(6)}`;
  }
  // Israeli 9-digit landline (0X-XXX-XXXX)
  if (/^0[23489]\d{7}$/.test(key)) {
    return `${key.slice(0, 2)}-${key.slice(2, 5)}-${key.slice(5)}`;
  }
  return key;
}

export function parseSmsTimestamp(ts: string): Date | null {
  const s = stripFormatting(ts);
  if (!s) return null;

  // Standard UFI format: "YYYY-MM-DD HH:MM:SS" or "YYYY/MM/DD HH:MM:SS"
  const m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (m) {
    return new Date(
      Number(m[1]),
      Number(m[2]) - 1,
      Number(m[3]),
      Number(m[4] || 0),
      Number(m[5] || 0),
      Number(m[6] || 0)
    );
  }

  // Fallback DD/MM/YYYY HH:MM:SS
  const m2 = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (m2) {
    return new Date(
      Number(m2[3]),
      Number(m2[2]) - 1,
      Number(m2[1]),
      Number(m2[4] || 0),
      Number(m2[5] || 0),
      Number(m2[6] || 0)
    );
  }

  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function getSmsEpoch(ts: string): number {
  const d = parseSmsTimestamp(ts);
  return d ? d.getTime() : 0;
}

export function getDateDayKey(ts: string): string {
  const d = parseSmsTimestamp(ts);
  if (!d) return 'unknown';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const HE_MONTHS = [
  'בינואר',
  'בפברואר',
  'במרץ',
  'באפריל',
  'במאי',
  'ביוני',
  'ביולי',
  'באוגוסט',
  'בספטמבר',
  'באוקטובר',
  'בנובמבר',
  'בדצמבר',
];

export function formatHebrewDateHeading(ts: string): string {
  const d = parseSmsTimestamp(ts);
  if (!d) return ts || 'ללא תאריך';

  const now = new Date();
  const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const dKey = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  if (dKey === todayKey) return 'היום';

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yKey = `${yesterday.getFullYear()}-${yesterday.getMonth()}-${yesterday.getDate()}`;
  if (dKey === yKey) return 'אתמול';

  return `${d.getDate()} ${HE_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatTimeOnly(ts: string): string {
  const d = parseSmsTimestamp(ts);
  if (!d) return ts;
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatSidebarTimestamp(ts: string): string {
  const d = parseSmsTimestamp(ts);
  if (!d) return (ts || '').slice(5, 16);

  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  if (sameDay) return formatTimeOnly(ts);

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate();

  if (isYesterday) return 'אתמול';

  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(-2)}`;
}
