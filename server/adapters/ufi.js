import crypto from 'node:crypto';

function md5(str) {
  return crypto.createHash('md5').update(String(str), 'utf8').digest('hex');
}

function normalizeUrl(url) {
  let u = String(url || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(u)) u = `http://${u}`;
  return u;
}

const ALLOWED_CGI = new Set([
  'lansetting',
  'wifisetting',
  'mobilesetting',
  'simslot',
  'simpin',
  'trafficrestrict',
  'macfilter',
  'portforward',
  'portmap',
  'dmz',
  'customdns',
  'wifienabler',
  'usbconfig',
  'imei',
  'ttl',
  'band',
  'pingcheck',
  'autoreboot',
  'timezone',
  'telnet',
  'syslog',
  'user',
  'reboot',
  'factory',
]);

function parseDeviceLocalTime(str) {
  const m = String(str || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);
  if (!m) return null;
  return new Date(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4]),
    Number(m[5]),
    Number(m[6] || 0)
  );
}

function formatLocalTimestamp(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function shiftTimestamp(ts, deltaMs) {
  if (!deltaMs) return ts;
  const d = parseDeviceLocalTime(ts);
  if (!d) return ts;
  return formatLocalTimestamp(new Date(d.getTime() + deltaMs));
}

// Per-device serial queue so we never overwhelm the tiny MDM9607 CGI server
const deviceQueues = new Map();
function enqueueDevice(baseUrl, fn) {
  const prev = deviceQueues.get(baseUrl) || Promise.resolve();
  const next = prev.then(fn, fn);
  deviceQueues.set(baseUrl, next.catch(() => {}));
  return next;
}

async function requestJson(url, { method = 'GET', session, body, timeoutMs = 8000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = { Accept: 'application/json, text/plain, */*' };
    if (session) headers['Cookie'] = `session=${session}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    const res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = { raw: text };
    }
    return { ok: res.ok, status: res.status, headers: res.headers, data: json };
  } finally {
    clearTimeout(timer);
  }
}

export const ufiAdapter = {
  family: 'ufi',
  familyLabel: 'UFI / MDM9607',
  capabilities: {
    sms: true,
    status: true,
    wifi: true,
    network: true,
    advanced: true,
    system: true,
  },

  async probe(rawUrl, timeoutMs = 1800) {
    const baseUrl = normalizeUrl(rawUrl);
    const start = Date.now();
    try {
      const res = await requestJson(`${baseUrl}/cgi-bin/login.cgi`, { timeoutMs });
      if (!res.ok || !res.data || typeof res.data !== 'object' || res.data.raw !== undefined) {
        return null;
      }
      const latencyMs = Date.now() - start;
      const isUfiShape =
        Object.keys(res.data).length === 0 ||
        'superuser' in res.data ||
        'retries' in res.data ||
        'left' in res.data ||
        'waitmore' in res.data ||
        'session' in res.data;

      if (!isUfiShape) return null;

      return {
        url: baseUrl,
        host: new URL(baseUrl).hostname,
        family: 'ufi',
        familyLabel: 'UFI / MDM9607',
        label: `נטסטיק UFI (${new URL(baseUrl).hostname})`,
        model: 'UFI V5.3',
        latencyMs,
        verified: true,
        supportsSms: true,
        capabilities: this.capabilities,
        defaultUser: 'admin',
      };
    } catch {
      return null;
    }
  },

  async login(rawUrl, username, password) {
    const baseUrl = normalizeUrl(rawUrl);
    const res = await requestJson(`${baseUrl}/cgi-bin/login.cgi`, {
      method: 'POST',
      body: { user: username || 'admin', password: md5(password || '') },
      timeoutMs: 6000,
    });

    if (res.data && res.data.session) {
      return {
        ok: true,
        session: res.data.session,
        user: username || 'admin',
      };
    }

    const setCookie = res.headers.get('set-cookie') || '';
    const m = setCookie.match(/session=([^;]+)/);
    if (m && m[1]) {
      return {
        ok: true,
        session: m[1],
        user: username || 'admin',
      };
    }

    const left = res.data?.left;
    const waitmore = res.data?.waitmore;
    let error = 'שם המשתמש או הסיסמה שגויים';
    if (waitmore && Number(waitmore) > 0) {
      error = `נחסמת זמנית — נסה שוב בעוד ${waitmore} שניות`;
    } else if (typeof left === 'number') {
      error = `שם משתמש או סיסמה שגויים (נותרו ${left} ניסיונות)`;
    }
    return { ok: false, error, details: res.data };
  },

  async logout(rawUrl, session) {
    const baseUrl = normalizeUrl(rawUrl);
    try {
      await requestJson(`${baseUrl}/cgi-bin/logout.cgi`, {
        method: 'POST',
        session,
        body: {},
        timeoutMs: 4000,
      });
    } catch {
      // ignore logout errors
    }
    return { ok: true };
  },

  async getStatus(rawUrl, session) {
    const baseUrl = normalizeUrl(rawUrl);
    return enqueueDevice(baseUrl, async () => {
      const status = await requestJson(`${baseUrl}/cgi-bin/status2.cgi`, { session }).catch(() => ({ data: {} }));
      if (status.data?.redirectLogin) {
        return { ok: false, sessionExpired: true, error: 'פג תוקף ההתחברות לנטסטיק' };
      }
      const mobile = await requestJson(`${baseUrl}/cgi-bin/mobilestatus2.cgi`, { session }).catch(() => ({ data: {} }));
      const device = await requestJson(`${baseUrl}/cgi-bin/devicestatus2.cgi`, { session }).catch(() => ({ data: {} }));
      const lan = await requestJson(`${baseUrl}/cgi-bin/lanstatus.cgi`, { session }).catch(() => ({ data: {} }));
      const traffic = await requestJson(`${baseUrl}/cgi-bin/trafficstatistics.cgi`, { session }).catch(() => ({ data: {} }));

      if (mobile.data?.redirectLogin || device.data?.redirectLogin) {
        return { ok: false, sessionExpired: true, error: 'פג תוקף ההתחברות לנטסטיק' };
      }

      let netTypeStr = 'LTE';
      const rawSysInfo = mobile.data?.sys_info;
      if (typeof rawSysInfo === 'string' && rawSysInfo) {
        netTypeStr = rawSysInfo;
      } else if (rawSysInfo && typeof rawSysInfo === 'object') {
        if (rawSysInfo.lte_srv_status_info?.srv_status === 2) netTypeStr = 'LTE 4G';
        else if (rawSysInfo.wcdma_srv_status_info?.srv_status === 2) netTypeStr = 'WCDMA 3G';
        else if (rawSysInfo.gsm_srv_status_info?.srv_status === 2) netTypeStr = 'GSM 2G';
      } else if (typeof status.data?.net_type === 'string' && status.data.net_type) {
        netTypeStr = status.data.net_type;
      }

      return {
        ok: true,
        summary: {
          operator: mobile.data?.operator_name || status.data?.operator_name || '',
          networkType: netTypeStr,
          connected: Boolean(
            mobile.data?.mobile_data_connected ?? status.data?.wan_connected ?? 0
          ),
          cardState: mobile.data?.card_state,
          pinState: mobile.data?.pin_state,
          signal: mobile.data?.sig_info?.lte_sig_info || status.data?.sig_info?.lte_sig_info || status.data?.sig_info || {},
          imei: mobile.data?.imei || lan.data?.imei || '',
          imsi: mobile.data?.imsi || '',
          iccid: lan.data?.iccid || '',
          wanIp: mobile.data?.addr || '',
          gateway: mobile.data?.gateway || lan.data?.gateway_ip || '',
          dns1: mobile.data?.primary_dns || '',
          dns2: mobile.data?.secondary_dns || '',
          wifiSsid: lan.data?.ssid || '',
          wifiMac: device.data?.wifi_mac || '',
          wifiEnabled: status.data?.disable_wifi === undefined ? true : Number(status.data.disable_wifi) === 0,
          wifiClients: Array.isArray(lan.data?.ap_clients) ? lan.data.ap_clients : [],
          dhcpClients: Array.isArray(lan.data?.dhcp_clients) ? lan.data.dhcp_clients : [],
          uptimeSeconds: Number(device.data?.boot_time || 0),
          memTotal: device.data?.MemTotal ? `${(Number(device.data.MemTotal) / 1024).toFixed(1)} MB` : '',
          memFree: device.data?.MemFree ? `${(Number(device.data.MemFree) / 1024).toFixed(1)} MB` : '',
          swVersion: device.data?.sw_version || mobile.data?.sw_version || '',
          webuiVersion: device.data?.webui_version || '',
          kernelVersion: device.data?.kernel_version || '',
          rxBytes: Number(traffic.data?.rx_bytes || 0),
          txBytes: Number(traffic.data?.tx_bytes || 0),
          callDuration: Number(traffic.data?.call_duration || 0),
        },
        raw: {
          status: status.data,
          mobile: mobile.data,
          device: device.data,
          lan: lan.data,
          traffic: traffic.data,
        },
      };
    });
  },

  async checkSmsCounts(rawUrl, session) {
    const baseUrl = normalizeUrl(rawUrl);
    return enqueueDevice(baseUrl, async () => {
      const inboxInfo = await requestJson(`${baseUrl}/cgi-bin/smsinboxinfo.cgi`, { session, timeoutMs: 5000 });
      if (inboxInfo.data?.redirectLogin) {
        return { ok: false, sessionExpired: true };
      }
      const outboxInfo = await requestJson(`${baseUrl}/cgi-bin/smsoutboxinfo.cgi`, { session, timeoutMs: 5000 });
      if (outboxInfo.data?.redirectLogin) {
        return { ok: false, sessionExpired: true };
      }
      return {
        ok: true,
        inboxCount: Number(inboxInfo.data?.total_count || 0),
        unreadCount: Number(inboxInfo.data?.unread_count || 0),
        outboxCount: Number(outboxInfo.data?.total_count || 0),
      };
    });
  },

  async fetchAllFromBox(baseUrl, session, box) {
    const infoEndpoint = box === 'inbox' ? 'smsinboxinfo.cgi' : 'smsoutboxinfo.cgi';
    const getEndpoint = box === 'inbox' ? 'smsinboxget.cgi' : 'smsoutboxget.cgi';

    const infoRes = await requestJson(`${baseUrl}/cgi-bin/${infoEndpoint}`, { session });
    if (infoRes.data?.redirectLogin) {
      return { ok: false, sessionExpired: true, error: 'פג תוקף ההתחברות לנטסטיק' };
    }

    const total = Number(infoRes.data?.total_count || 0);
    const unreadCount = Number(infoRes.data?.unread_count || 0);
    const items = [];
    let failedCount = 0;

    // Sequential fetch with 1 retry per item so embedded MDM9607 never drops messages
    for (let index = 0; index < total; index++) {
      let loaded = null;
      for (let attempt = 0; attempt < 2 && !loaded; attempt++) {
        try {
          const r = await requestJson(`${baseUrl}/cgi-bin/${getEndpoint}`, {
            method: 'POST',
            session,
            body: { index },
            timeoutMs: 8000,
          });
          if (r?.data?.redirectLogin) {
            return { ok: false, sessionExpired: true, error: 'פג תוקף ההתחברות לנטסטיק' };
          }
          if (r && r.data && r.data.ident !== undefined) {
            loaded = {
              id: String(r.data.ident),
              ident: String(r.data.ident),
              box,
              direction: box === 'inbox' ? 'in' : 'out',
              address: String(r.data.address || '').trim(),
              content: String(r.data.content || ''),
              timestamp: String(r.data.timestamp || ''),
              unread: box === 'inbox' ? Number(r.data.unread || 0) === 1 : false,
              index: Number(r.data.index ?? index),
            };
          }
        } catch {
          // retry once
        }
      }
      if (loaded) items.push(loaded);
      else failedCount++;
    }

    return { ok: true, total, unreadCount, items, incomplete: failedCount > 0 };
  },

  async getAllSms(rawUrl, session) {
    const baseUrl = normalizeUrl(rawUrl);
    return enqueueDevice(baseUrl, async () => {
      // Detect modem internal clock timezone offset (e.g. default UTC+8 China vs local UTC+2 Israel).
      // Incoming SMS timestamps come from the carrier SMSC in local time, whereas outbox SMS
      // timestamps are stamped by the modem's internal clock!
      let outboxOffsetMs = 0;
      try {
        const dev = await requestJson(`${baseUrl}/cgi-bin/devicestatus2.cgi`, { session, timeoutMs: 4000 });
        const devTime = parseDeviceLocalTime(dev?.data?.current_time);
        if (devTime) {
          const rawDiff = devTime.getTime() - Date.now();
          // Round to nearest 30 minutes (timezone offsets are multiples of 30 min)
          const halfHour = 30 * 60 * 1000;
          const rounded = Math.round(rawDiff / halfHour) * halfHour;
          if (Math.abs(rounded) >= halfHour && Math.abs(rounded) <= 18 * 60 * 60 * 1000) {
            outboxOffsetMs = -rounded;
          }
        }
      } catch {
        // ignore clock check errors
      }

      const inbox = await this.fetchAllFromBox(baseUrl, session, 'inbox');
      if (inbox.sessionExpired) {
        return { ok: false, sessionExpired: true, error: 'פג תוקף ההתחברות לנטסטיק' };
      }
      const outbox = await this.fetchAllFromBox(baseUrl, session, 'outbox');
      if (outbox.sessionExpired) {
        return { ok: false, sessionExpired: true, error: 'פג תוקף ההתחברות לנטסטיק' };
      }

      const adjustedOutbox = outboxOffsetMs
        ? outbox.items.map((m) => ({ ...m, timestamp: shiftTimestamp(m.timestamp, outboxOffsetMs) }))
        : outbox.items;

      return {
        ok: true,
        inboxCount: inbox.total,
        unreadCount: inbox.unreadCount,
        outboxCount: outbox.total,
        outboxClockCorrectionMinutes: Math.round(outboxOffsetMs / 60000),
        incomplete: Boolean(inbox.incomplete || outbox.incomplete),
        messages: [...inbox.items, ...adjustedOutbox].sort((a, b) =>
          (b.timestamp || '').localeCompare(a.timestamp || '')
        ),
      };
    });
  },

  async markSmsRead(rawUrl, session, ident) {
    const baseUrl = normalizeUrl(rawUrl);
    const res = await requestJson(`${baseUrl}/cgi-bin/smsinboxread.cgi`, {
      method: 'POST',
      session,
      body: { ident: String(ident) },
    });
    if (res.data?.redirectLogin) {
      return { ok: false, sessionExpired: true };
    }
    return { ok: true, data: res.data };
  },

  async sendSms(rawUrl, session, address, content) {
    const baseUrl = normalizeUrl(rawUrl);
    const cleanAddr = String(address || '').trim().replace(/[\s\-()]/g, '');
    if (!cleanAddr || !/^\+?\d{1,32}$/.test(cleanAddr)) {
      return { ok: false, error: 'מספר טלפון לא תקין (ספרות בלבד, עם + אופציונלי בתחילה)' };
    }
    if (!String(content || '').trim()) {
      return { ok: false, error: 'תוכן ההודעה ריק' };
    }
    const res = await requestJson(`${baseUrl}/cgi-bin/smssend.cgi`, {
      method: 'POST',
      session,
      body: { address: cleanAddr, content: String(content) },
      timeoutMs: 12000,
    });
    if (res.data?.redirectLogin) {
      return { ok: false, sessionExpired: true, error: 'פג תוקף ההתחברות לנטסטיק' };
    }
    const success = Number(res.data?.result ?? -1) === 0;
    return {
      ok: success,
      error: success ? undefined : 'שליחת ההודעה נכשלה — בדוק קליטה ויתרת סים',
      data: res.data,
    };
  },

  async deleteSms(rawUrl, session, box, idents) {
    const baseUrl = normalizeUrl(rawUrl);
    const endpoint = box === 'outbox' ? 'smsoutboxdel.cgi' : 'smsinboxdel.cgi';
    const list = Array.isArray(idents) ? idents : [idents];
    let deleted = 0;
    for (const ident of list) {
      const res = await requestJson(`${baseUrl}/cgi-bin/${endpoint}`, {
        method: 'POST',
        session,
        body: { ident: String(ident) },
      });
      if (res.data?.redirectLogin) {
        return { ok: false, sessionExpired: true, deleted };
      }
      deleted++;
    }
    return { ok: true, deleted };
  },

  async getSetting(rawUrl, session, endpoint) {
    if (!ALLOWED_CGI.has(endpoint)) {
      return { ok: false, error: 'ממשק הגדרה לא נתמך' };
    }
    const baseUrl = normalizeUrl(rawUrl);
    const res = await requestJson(`${baseUrl}/cgi-bin/${endpoint}.cgi`, { session });
    if (res.data?.redirectLogin) {
      return { ok: false, sessionExpired: true, error: 'פג תוקף ההתחברות לנטסטיק' };
    }
    return { ok: true, endpoint, data: res.data };
  },

  async setSetting(rawUrl, session, endpoint, payload) {
    if (!ALLOWED_CGI.has(endpoint)) {
      return { ok: false, error: 'ממשק הגדרה לא נתמך' };
    }
    const baseUrl = normalizeUrl(rawUrl);
    const res = await requestJson(`${baseUrl}/cgi-bin/${endpoint}.cgi`, {
      method: 'POST',
      session,
      body: payload || {},
      timeoutMs: 10000,
    });
    if (res.data?.redirectLogin) {
      return { ok: false, sessionExpired: true, error: 'פג תוקף ההתחברות לנטסטיק' };
    }
    return { ok: true, endpoint, data: res.data };
  },
};
