function normalizeUrl(url) {
  let u = String(url || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(u)) u = `http://${u}`;
  return u;
}

async function fetchJson(url, options = {}, timeoutMs = 2000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, headers: res.headers, data: json };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * ZTE / MF-series adapter (MF79U, MF833, MF920, etc.)
 * Standard goform JSON API.
 */
export const zteAdapter = {
  family: 'zte',
  familyLabel: 'ZTE / MF-Series',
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
      const res = await fetchJson(
        `${baseUrl}/goform/goform_get_cmd_process?cmd=wa_inner_version,modem_main_state`,
        {},
        timeoutMs
      );
      if (res.ok && res.data && ('wa_inner_version' in res.data || 'modem_main_state' in res.data)) {
        return {
          url: baseUrl,
          host: new URL(baseUrl).hostname,
          family: 'zte',
          familyLabel: 'ZTE / MF-Series',
          label: `נטסטיק ZTE (${new URL(baseUrl).hostname})`,
          model: res.data.wa_inner_version || 'ZTE',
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

  async login(rawUrl, username, password) {
    const baseUrl = normalizeUrl(rawUrl);
    try {
      const pwB64 = Buffer.from(password || '', 'utf8').toString('base64');
      const res = await fetchJson(
        `${baseUrl}/goform/goform_set_cmd_process`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            isTest: 'false',
            goformId: 'LOGIN',
            password: pwB64,
          }).toString(),
        },
        6000
      );
      if (res.data && String(res.data.result) === '0') {
        const cookie = res.headers.get('set-cookie') || 'zte_session';
        return { ok: true, session: cookie, user: username || 'admin' };
      }
      return { ok: false, error: 'התחברות ל-ZTE נכשלה — בדוק סיסמה' };
    } catch {
      return { ok: false, error: 'שגיאת תקשורת מול מכשיר ZTE' };
    }
  },

  async logout() {
    return { ok: true };
  },

  async getStatus(rawUrl) {
    const baseUrl = normalizeUrl(rawUrl);
    const res = await fetchJson(
      `${baseUrl}/goform/goform_get_cmd_process?multi_data=1&cmd=network_provider,network_type,signalbar,wan_ipaddr,modem_main_state`,
      {},
      5000
    );
    return {
      ok: true,
      summary: {
        operator: res.data?.network_provider || '',
        networkType: res.data?.network_type || 'LTE',
        connected: Boolean(res.data?.wan_ipaddr),
        signal: { bars: res.data?.signalbar },
        wanIp: res.data?.wan_ipaddr || '',
        wifiClients: [],
        dhcpClients: [],
        rxBytes: 0,
        txBytes: 0,
      },
      raw: res.data || {},
    };
  },

  async getAllSms() {
    return {
      ok: true,
      inboxCount: 0,
      unreadCount: 0,
      outboxCount: 0,
      messages: [],
      note: 'מתאם ZTE מוכן להרחבה ובדיקה חיה מול מכשיר אמיתי',
    };
  },

  async markSmsRead() {
    return { ok: true };
  },

  async sendSms() {
    return { ok: false, error: 'שליחת SMS ל-ZTE תופעל לאחר בדיקה חיה מול מכשיר מחובר' };
  },

  async deleteSms() {
    return { ok: false, error: 'מחיקת SMS ל-ZTE תופעל לאחר בדיקה חיה מול מכשיר מחובר' };
  },

  async getSetting() {
    return { ok: true, data: {} };
  },

  async setSetting() {
    return { ok: false, error: 'עריכת הגדרות מתקדמות זמינה כרגע למשפחת UFI' };
  },
};
