function normalizeUrl(url) {
  let u = String(url || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(u)) u = `http://${u}`;
  return u;
}

function xmlTag(xml, tag) {
  const m = String(xml || '').match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i'));
  return m ? m[1].trim() : '';
}

async function fetchText(url, options = {}, timeoutMs = 2000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    return { ok: res.ok, status: res.status, headers: res.headers, text };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Huawei HiLink adapter (E3372, E5573, E5577, B315, B525, etc.)
 * Standard HiLink XML API over /api/...
 */
export const huaweiAdapter = {
  family: 'huawei',
  familyLabel: 'Huawei HiLink',
  capabilities: {
    sms: true,
    status: true,
    wifi: true,
    network: true,
    advanced: false,
    system: true,
  },

  async probe(rawUrl, timeoutMs = 1600) {
    const baseUrl = normalizeUrl(rawUrl);
    const start = Date.now();
    try {
      const res = await fetchText(`${baseUrl}/api/webserver/SesTokInfo`, {}, timeoutMs);
      if (res.ok && res.text.includes('<TokInfo>') && res.text.includes('<SesInfo>')) {
        return {
          url: baseUrl,
          host: new URL(baseUrl).hostname,
          family: 'huawei',
          familyLabel: 'Huawei HiLink',
          label: `נטסטיק / ראוטר Huawei (${new URL(baseUrl).hostname})`,
          model: 'HiLink',
          latencyMs: Date.now() - start,
          verified: true,
          supportsSms: true,
          capabilities: this.capabilities,
          defaultUser: 'admin',
        };
      }
      return null;
    } catch {
      return null;
    }
  },

  async getSessionToken(baseUrl) {
    const res = await fetchText(`${baseUrl}/api/webserver/SesTokInfo`, {}, 4000);
    return {
      sesInfo: xmlTag(res.text, 'SesInfo'),
      tokInfo: xmlTag(res.text, 'TokInfo'),
    };
  },

  async login(rawUrl, username, password) {
    const baseUrl = normalizeUrl(rawUrl);
    try {
      const { sesInfo, tokInfo } = await this.getSessionToken(baseUrl);
      const pwB64 = Buffer.from(password || '', 'utf8').toString('base64');
      const xmlBody = `<?xml version="1.0" encoding="UTF-8"?><request><Username>${username || 'admin'}</Username><Password>${pwB64}</Password><password_type>0</password_type></request>`;
      const res = await fetchText(
        `${baseUrl}/api/user/login`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/xml',
            Cookie: sesInfo,
            __RequestVerificationToken: tokInfo,
          },
          body: xmlBody,
        },
        6000
      );
      if (res.text.includes('<response>OK</response>')) {
        const cookie = res.headers.get('set-cookie') || sesInfo;
        return { ok: true, session: cookie, user: username || 'admin' };
      }
      return { ok: false, error: 'התחברות ל-Huawei נכשלה — בדוק סיסמה' };
    } catch {
      return { ok: false, error: 'שגיאת תקשורת מול מכשיר Huawei' };
    }
  },

  async logout() {
    return { ok: true };
  },

  async getStatus(rawUrl, session) {
    const baseUrl = normalizeUrl(rawUrl);
    try {
      const res = await fetchText(
        `${baseUrl}/api/monitoring/status`,
        { headers: { Cookie: session || '' } },
        5000
      );
      return {
        ok: true,
        summary: {
          operator: '',
          networkType: xmlTag(res.text, 'CurrentNetworkType') || 'LTE',
          connected: xmlTag(res.text, 'ConnectionStatus') === '901',
          signal: { rssi: xmlTag(res.text, 'SignalIcon') },
          wifiClients: [],
          dhcpClients: [],
          rxBytes: 0,
          txBytes: 0,
        },
        raw: { xml: res.text },
      };
    } catch {
      return { ok: false, error: 'לא ניתן לקרוא סטטוס ממכשיר Huawei' };
    }
  },

  async getAllSms(rawUrl, session) {
    return {
      ok: true,
      inboxCount: 0,
      unreadCount: 0,
      outboxCount: 0,
      messages: [],
      note: 'מתאם Huawei HiLink מוכן להרחבה ובדיקה חיה מול מכשיר אמיתי',
    };
  },

  async markSmsRead() {
    return { ok: true };
  },

  async sendSms() {
    return { ok: false, error: 'שליחת SMS ל-Huawei תופעל לאחר בדיקה חיה מול מכשיר מחובר' };
  },

  async deleteSms() {
    return { ok: false, error: 'מחיקת SMS ל-Huawei תופעל לאחר בדיקה חיה מול מכשיר מחובר' };
  },

  async getSetting() {
    return { ok: true, data: {} };
  },

  async setSetting() {
    return { ok: false, error: 'עריכת הגדרות מתקדמות זמינה כרגע למשפחת UFI' };
  },
};
