/**
 * Universal vCard (.vcf) and CSV contact parser with full Hebrew UTF-8
 * and Quoted-Printable decoding support (Google Contacts, iPhone, Android).
 */

function decodeQuotedPrintableUtf8(str: string): string {
  const unfolded = str.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < unfolded.length; i++) {
    if (unfolded[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(unfolded.slice(i + 1, i + 3))) {
      bytes.push(parseInt(unfolded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      const code = unfolded.charCodeAt(i);
      if (code < 128) {
        bytes.push(code);
      } else {
        const enc = new TextEncoder().encode(unfolded[i]);
        enc.forEach((b) => bytes.push(b));
      }
    }
  }
  try {
    return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
  } catch {
    return str;
  }
}

export function parseVCard(text: string): Array<{ name: string; phone: string; tag?: string }> {
  const results: Array<{ name: string; phone: string; tag?: string }> = [];
  // Unfold folded vCard lines (RFC 6350)
  const unfolded = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const blocks = unfolded.split(/BEGIN:VCARD/i).slice(1);

  for (const block of blocks) {
    const lines = block.split(/\r?\n/);
    let name = '';
    const phones: string[] = [];

    for (const rawLine of lines) {
      const colonIdx = rawLine.indexOf(':');
      if (colonIdx < 0) continue;
      const meta = rawLine.slice(0, colonIdx).toUpperCase();
      let val = rawLine.slice(colonIdx + 1).trim();
      if (!val) continue;

      if (meta.includes('ENCODING=QUOTED-PRINTABLE')) {
        val = decodeQuotedPrintableUtf8(val);
      }

      if (meta === 'FN' || meta.startsWith('FN;')) {
        name = val.replace(/\\,/g, ',').replace(/\\;/g, ';').trim();
      } else if (!name && (meta === 'N' || meta.startsWith('N;'))) {
        const parts = val.split(';').map((s) => s.trim()).filter(Boolean);
        if (parts.length > 0) name = parts.reverse().join(' ');
      } else if (meta === 'TEL' || meta.startsWith('TEL;')) {
        const cleaned = val.replace(/[^\d+]/g, '');
        if (cleaned.length >= 4) phones.push(cleaned);
      }
    }

    for (const phone of phones) {
      results.push({ name: name || phone, phone, tag: 'vCard' });
    }
  }

  return results;
}

export function parseCsvContacts(text: string): Array<{ name: string; phone: string; tag?: string }> {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length === 0) return [];

  const splitRow = (row: string) => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitRow(lines[0]).map((h) => h.toLowerCase());
  let nameIdx = headers.findIndex((h) => h.includes('name') || h.includes('שם'));
  let phoneIdx = headers.findIndex((h) => h.includes('phone') || h.includes('tel') || h.includes('mobile') || h.includes('טלפון') || h.includes('נייד'));

  const startRow = nameIdx >= 0 || phoneIdx >= 0 ? 1 : 0;
  if (nameIdx < 0) nameIdx = 0;
  if (phoneIdx < 0) phoneIdx = 1;

  const results: Array<{ name: string; phone: string; tag?: string }> = [];
  for (let i = startRow; i < lines.length; i++) {
    const cols = splitRow(lines[i]);
    const rawPhone = cols[phoneIdx] || '';
    const phone = rawPhone.replace(/[^\d+]/g, '');
    if (phone.length >= 4) {
      results.push({ name: cols[nameIdx] || phone, phone, tag: 'CSV' });
    }
  }
  return results;
}

export function parseContactFile(filename: string, text: string) {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.vcf') || /BEGIN:VCARD/i.test(text)) {
    return parseVCard(text);
  }
  return parseCsvContacts(text);
}
