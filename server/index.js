import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadData,
  upsertContact,
  bulkImportContacts,
  deleteContact,
  saveTemplates,
  upsertProfile,
  updateSettings,
  mergeWithArchive,
  removeFromArchive,
} from './store.js';
import {
  saveSecret,
  getSecret,
  deleteSecret,
  hasSecret,
  getPlatformSecurityLabel,
  verifySystemAuth,
} from './keychain.js';
import { ADAPTERS, scanNetworkDevices, probeSingleUrl } from './scanner.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT || 4177);

// In-memory active session (never persisted to disk)
const activeSessions = new Map();

function getSession(url) {
  return activeSessions.get(String(url || '').replace(/\/+$/, '')) || null;
}

function setSession(url, info) {
  activeSessions.set(String(url || '').replace(/\/+$/, ''), info);
}

function clearSession(url) {
  activeSessions.delete(String(url || '').replace(/\/+$/, ''));
}

function getAdapter(family) {
  return ADAPTERS[family] || ADAPTERS.ufi;
}

function json(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

function readBody(req, maxBytes = 20_000_000) {
  return new Promise((resolve, reject) => {
    let buf = '';
    req.on('data', (chunk) => {
      buf += chunk;
      if (buf.length > maxBytes) {
        reject(new Error('הקובץ גדול מדי (מקסימום 15MB)'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!buf) return resolve({});
      try {
        resolve(JSON.parse(buf));
      } catch {
        resolve({});
      }
    });
    req.on('error', reject);
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function serveStatic(req, res, pathname) {
  if (!fs.existsSync(DIST_DIR)) {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Netstick Hub API server is running on port ' + PORT);
    return;
  }
  const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(DIST_DIR, safePath === '/' ? 'index.html' : safePath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }
  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const pathname = urlObj.pathname;

  if (!pathname.startsWith('/api/')) {
    return serveStatic(req, res, pathname);
  }

  try {
    // --- Bootstrap / App state ---
    if (pathname === '/api/bootstrap' && req.method === 'GET') {
      const data = loadData();
      const security = getPlatformSecurityLabel();
      // Annotate profiles with real keychain status
      const profiles = await Promise.all(
        (data.profiles || []).map(async (p) => ({
          ...p,
          hasSavedPassword: await hasSecret(p.url, p.username || 'admin'),
        }))
      );
      return json(res, 200, {
        ok: true,
        security,
        lastDeviceUrl: data.lastDeviceUrl,
        settings: data.settings,
        contacts: data.contacts,
        templates: data.templates,
        profiles,
      });
    }

    // --- One-time smart scan ---
    if (pathname === '/api/scan' && req.method === 'POST') {
      const body = await readBody(req);
      const data = loadData();
      const scanResult = await scanNetworkDevices({
        lastDeviceUrl: data.lastDeviceUrl,
        extraUrls: Array.isArray(body.extraUrls) ? body.extraUrls : [],
      });
      const enriched = await Promise.all(
        scanResult.devices.map(async (d) => ({
          ...d,
          hasSavedPassword: await hasSecret(d.url, d.defaultUser || 'admin'),
        }))
      );
      return json(res, 200, { ok: true, ...scanResult, devices: enriched });
    }

    // --- Probe custom address ---
    if (pathname === '/api/probe' && req.method === 'POST') {
      const body = await readBody(req);
      if (!body.url) return json(res, 400, { ok: false, error: 'יש להזין כתובת IP או URL' });
      const device = await probeSingleUrl(body.url);
      if (!device) {
        return json(res, 404, { ok: false, error: 'לא התקבלה תגובה מהכתובת שהוזנה' });
      }
      device.hasSavedPassword = await hasSecret(device.url, device.defaultUser || 'admin');
      return json(res, 200, { ok: true, device });
    }

    // --- Login / Auth ---
    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const body = await readBody(req);
      const { url, family = 'ufi', username = 'admin', password, rememberPassword, useSaved } = body;
      if (!url) return json(res, 400, { ok: false, error: 'כתובת מכשיר חסרה' });

      let finalPassword = password;
      if (useSaved) {
        const stored = await getSecret(url, username);
        if (!stored) {
          return json(res, 404, { ok: false, error: 'לא נמצאה סיסמה שמורה לכתובת הזו' });
        }
        finalPassword = stored;
      }

      if (family === 'generic') {
        setSession(url, { session: 'generic', family: 'generic', username });
        upsertProfile({ url, family: 'generic', label: url, username });
        return json(res, 200, { ok: true, family: 'generic', url, username });
      }

      const adapter = getAdapter(family);
      const result = await adapter.login(url, username, finalPassword || '');
      if (!result.ok) {
        return json(res, 401, result);
      }

      let saved = false;
      if (rememberPassword && finalPassword) {
        await saveSecret(url, username, finalPassword);
        saved = true;
      } else if (useSaved) {
        saved = true;
      }

      setSession(url, { session: result.session, family, username });
      upsertProfile({
        url,
        family,
        label: body.label || url,
        username,
        hasSavedPassword: saved || (await hasSecret(url, username)),
      });

      return json(res, 200, {
        ok: true,
        url,
        family,
        username,
        hasSavedPassword: saved || (await hasSecret(url, username)),
      });
    }

    // --- OS Biometric / System Password verification ---
    if (pathname === '/api/auth/system-verify' && req.method === 'POST') {
      const body = await readBody(req);
      const result = await verifySystemAuth(body.reason);
      return json(res, result.verified ? 200 : 401, result);
    }

    // --- Forget saved password ---
    if (pathname === '/api/auth/forget' && req.method === 'POST') {
      const body = await readBody(req);
      await deleteSecret(body.url, body.username || 'admin');
      return json(res, 200, { ok: true });
    }

    // --- Logout ---
    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      const body = await readBody(req);
      const sess = getSession(body.url);
      if (sess && sess.family !== 'generic') {
        await getAdapter(sess.family).logout(body.url, sess.session);
      }
      clearSession(body.url);
      return json(res, 200, { ok: true });
    }

    // --- Status ---
    if (pathname === '/api/device/status' && req.method === 'GET') {
      const targetUrl = urlObj.searchParams.get('url');
      const sess = getSession(targetUrl);
      if (!sess) return json(res, 401, { ok: false, sessionExpired: true, error: 'לא מחובר' });
      const result = await getAdapter(sess.family).getStatus(targetUrl, sess.session);
      return json(res, result.sessionExpired ? 401 : 200, result);
    }

    // --- SMS: Lightweight counts check (avoids reloading all 64+ SMS when nothing changed) ---
    if (pathname === '/api/sms/check' && req.method === 'GET') {
      const targetUrl = urlObj.searchParams.get('url');
      const sess = getSession(targetUrl);
      if (!sess) return json(res, 401, { ok: false, sessionExpired: true, error: 'לא מחובר' });
      const adapter = getAdapter(sess.family);
      if (typeof adapter.checkSmsCounts === 'function') {
        const result = await adapter.checkSmsCounts(targetUrl, sess.session);
        return json(res, result.sessionExpired ? 401 : 200, result);
      }
      return json(res, 200, { ok: true, unsupported: true });
    }

    // --- SMS: Get All (Retroactive Inbox + Outbox + Auto Local Archive) ---
    if (pathname === '/api/sms/all' && req.method === 'GET') {
      const targetUrl = urlObj.searchParams.get('url');
      const sess = getSession(targetUrl);
      if (!sess) return json(res, 401, { ok: false, sessionExpired: true, error: 'לא מחובר' });
      const result = await getAdapter(sess.family).getAllSms(targetUrl, sess.session);
      if (result.ok && Array.isArray(result.messages)) {
        const autoArchive = loadData().settings?.autoArchiveSms !== false;
        result.messages = mergeWithArchive(targetUrl, result.messages, autoArchive);
      }
      return json(res, result.sessionExpired ? 401 : 200, result);
    }

    // --- SMS: Upload file/image attachment and return a short shareable link for SMS ---
    if (pathname === '/api/sms/upload-attachment' && req.method === 'POST') {
      const body = await readBody(req, 24_000_000);
      const filename = String(body.filename || 'file.bin').replace(/[^\w.\-\u0590-\u05FF ]/g, '_');
      const mimeType = String(body.mimeType || 'application/octet-stream');
      const b64 = String(body.base64 || '');
      const expiry = ['1h', '12h', '24h', '72h'].includes(body.expiry) ? body.expiry : '72h';
      if (!b64) return json(res, 400, { ok: false, error: 'לא נבחר קובץ' });

      const buffer = Buffer.from(b64, 'base64');
      if (buffer.length > 15 * 1024 * 1024) {
        return json(res, 400, { ok: false, error: 'הקובץ גדול מדי — עד 15MB' });
      }

      const blob = new Blob([buffer], { type: mimeType });
      let shareUrl = null;
      let provider = '';

      // 1. Primary: Litterbox (Catbox temporary hosting — short clean links, 72h default)
      try {
        const fd = new FormData();
        fd.append('reqtype', 'fileupload');
        fd.append('time', expiry);
        fd.append('fileToUpload', blob, filename);
        const up = await fetch('https://litterbox.catbox.moe/resources/internals/api.php', {
          method: 'POST',
          body: fd,
          signal: AbortSignal.timeout(25000),
        });
        const txt = (await up.text()).trim();
        if (up.ok && /^https?:\/\//i.test(txt)) {
          shareUrl = txt;
          provider = `Litterbox (${expiry})`;
        }
      } catch {
        // fallback below
      }

      // 2. Fallback: tmpfiles.org
      if (!shareUrl) {
        try {
          const fd = new FormData();
          fd.append('file', blob, filename);
          const up = await fetch('https://tmpfiles.org/api/v1/upload', {
            method: 'POST',
            body: fd,
            signal: AbortSignal.timeout(25000),
          });
          const j = await up.json().catch(() => null);
          if (j?.data?.url) {
            shareUrl = String(j.data.url);
            provider = 'tmpfiles.org';
          }
        } catch {
          // ignore
        }
      }

      if (!shareUrl) {
        return json(res, 502, {
          ok: false,
          error: 'העלאת הקובץ נכשלה — בדוק שיש חיבור אינטרנט פעיל ונסה שוב',
        });
      }

      return json(res, 200, { ok: true, url: shareUrl, filename, provider, expiry });
    }

    // --- SMS: Send ---
    if (pathname === '/api/sms/send' && req.method === 'POST') {
      const body = await readBody(req);
      const sess = getSession(body.url);
      if (!sess) return json(res, 401, { ok: false, sessionExpired: true, error: 'לא מחובר' });
      const result = await getAdapter(sess.family).sendSms(
        body.url,
        sess.session,
        body.address,
        body.content
      );
      return json(res, result.sessionExpired ? 401 : result.ok ? 200 : 400, result);
    }

    // --- SMS: Mark Read ---
    if (pathname === '/api/sms/read' && req.method === 'POST') {
      const body = await readBody(req);
      const sess = getSession(body.url);
      if (!sess) return json(res, 401, { ok: false, sessionExpired: true, error: 'לא מחובר' });
      const result = await getAdapter(sess.family).markSmsRead(body.url, sess.session, body.ident);
      return json(res, 200, result);
    }

    // --- SMS: Delete (optionally also removes from local archive) ---
    if (pathname === '/api/sms/delete' && req.method === 'POST') {
      const body = await readBody(req);
      const sess = getSession(body.url);
      if (!sess) return json(res, 401, { ok: false, sessionExpired: true, error: 'לא מחובר' });
      const idents = Array.isArray(body.idents) ? body.idents : [];
      const liveIdents = idents.filter((id) => !String(id).startsWith('arch_'));
      let result = { ok: true, deleted: 0 };
      if (liveIdents.length > 0) {
        result = await getAdapter(sess.family).deleteSms(
          body.url,
          sess.session,
          body.box || 'inbox',
          liveIdents
        );
      }
      if (body.alsoArchive || liveIdents.length === 0) {
        removeFromArchive(body.url, body.box || 'inbox', idents);
      }
      return json(res, 200, result);
    }

    // --- Settings Proxy (read / write all CGI endpoints) ---
    if (pathname === '/api/device/setting' && req.method === 'GET') {
      const targetUrl = urlObj.searchParams.get('url');
      const endpoint = urlObj.searchParams.get('endpoint');
      const sess = getSession(targetUrl);
      if (!sess) return json(res, 401, { ok: false, sessionExpired: true, error: 'לא מחובר' });
      const result = await getAdapter(sess.family).getSetting(targetUrl, sess.session, endpoint);
      return json(res, result.sessionExpired ? 401 : 200, result);
    }

    if (pathname === '/api/device/setting' && req.method === 'POST') {
      const body = await readBody(req);
      const sess = getSession(body.url);
      if (!sess) return json(res, 401, { ok: false, sessionExpired: true, error: 'לא מחובר' });
      const result = await getAdapter(sess.family).setSetting(
        body.url,
        sess.session,
        body.endpoint,
        body.payload
      );
      return json(res, result.sessionExpired ? 401 : 200, result);
    }

    // --- Contacts CRUD ---
    if (pathname === '/api/contacts' && req.method === 'GET') {
      return json(res, 200, { ok: true, contacts: loadData().contacts });
    }
    if (pathname === '/api/contacts' && req.method === 'POST') {
      const body = await readBody(req);
      const result = upsertContact(body);
      return json(res, 200, { ok: true, ...result });
    }
    if (pathname === '/api/contacts/import' && req.method === 'POST') {
      const body = await readBody(req);
      const result = bulkImportContacts(body.contacts || []);
      return json(res, 200, { ok: true, ...result });
    }
    if (pathname === '/api/templates' && req.method === 'POST') {
      const body = await readBody(req);
      const templates = saveTemplates(body.templates || []);
      return json(res, 200, { ok: true, templates });
    }
    if (pathname.startsWith('/api/contacts/') && req.method === 'DELETE') {
      const id = decodeURIComponent(pathname.slice('/api/contacts/'.length));
      const contacts = deleteContact(id);
      return json(res, 200, { ok: true, contacts });
    }

    // --- App Settings ---
    if (pathname === '/api/app-settings' && req.method === 'POST') {
      const body = await readBody(req);
      const settings = updateSettings(body);
      return json(res, 200, { ok: true, settings });
    }

    return json(res, 404, { ok: false, error: 'נתיב לא נמצא' });
  } catch (err) {
    return json(res, 500, { ok: false, error: err?.message || 'שגיאת שרת פנימית' });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Netstick Hub server listening on http://127.0.0.1:${PORT}`);
});
