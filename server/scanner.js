import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ufiAdapter } from './adapters/ufi.js';
import { huaweiAdapter } from './adapters/huawei.js';
import { zteAdapter } from './adapters/zte.js';

const execFileAsync = promisify(execFile);

export const ADAPTERS = {
  ufi: ufiAdapter,
  huawei: huaweiAdapter,
  zte: zteAdapter,
};

export const COMMON_GATEWAYS = [
  '192.168.100.1',
  '192.168.8.1',
  '192.168.0.1',
  '192.168.1.1',
  '192.168.225.1',
  '192.168.43.1',
  '192.168.42.129',
  '192.168.1.254',
  '10.0.0.138',
  '192.168.10.1',
];

function extractHost(url) {
  try {
    return new URL(url.startsWith('http') ? url : `http://${url}`).hostname;
  } catch {
    return null;
  }
}

export async function getDefaultGateway() {
  try {
    if (process.platform === 'darwin') {
      const { stdout } = await execFileAsync('route', ['-n', 'get', 'default'], { timeout: 2500 });
      const m = stdout.match(/gateway:\s*([0-9.]+)/i);
      return m ? m[1] : null;
    }
    if (process.platform === 'win32') {
      const { stdout } = await execFileAsync('powershell.exe', [
        '-NoProfile',
        '-Command',
        "(Get-NetRoute -DestinationPrefix '0.0.0.0/0' | Sort-Object RouteMetric | Select-Object -First 1).NextHop",
      ], { timeout: 4000 });
      const ip = stdout.trim();
      return /^\d+\.\d+\.\d+\.\d+$/.test(ip) ? ip : null;
    }
    const { stdout } = await execFileAsync('ip', ['route', 'show', 'default'], { timeout: 2500 });
    const m = stdout.match(/default via\s+([0-9.]+)/i);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

async function probeGeneric(rawUrl, timeoutMs = 1500) {
  const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : `http://${rawUrl}`;
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
    });
    const text = await res.text();
    const titleMatch = text.match(/<title[^>]*>([^<]*)<\/title>/i);
    const title = titleMatch ? titleMatch[1].trim() : '';
    const host = new URL(url).hostname;
    return {
      url: url.replace(/\/+$/, ''),
      host,
      family: 'generic',
      familyLabel: 'ראוטר / ממשק רשת כללי',
      label: title ? `${title} (${host})` : `ראוטר או מכשיר רשת (${host})`,
      model: title || 'ממשק Web',
      latencyMs: Date.now() - start,
      verified: true,
      supportsSms: false,
      capabilities: {
        sms: false,
        status: false,
        wifi: false,
        network: false,
        advanced: false,
        system: false,
      },
      defaultUser: 'admin',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function probeSingleUrl(rawUrl, defaultGateway = null) {
  const cleanUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl.replace(/\/+$/, '') : `http://${rawUrl.replace(/\/+$/, '')}`;
  const host = extractHost(cleanUrl);
  if (!host) return null;

  // Try known netstick/router adapters first in parallel
  const [ufi, huawei, zte] = await Promise.all([
    ufiAdapter.probe(cleanUrl, 1700),
    huaweiAdapter.probe(cleanUrl, 1500),
    zteAdapter.probe(cleanUrl, 1500),
  ]);

  const found = ufi || huawei || zte || (await probeGeneric(cleanUrl, 1400));
  if (!found) return null;

  return {
    ...found,
    isDefaultGateway: Boolean(defaultGateway && found.host === defaultGateway),
  };
}

export async function scanNetworkDevices({ lastDeviceUrl, extraUrls = [] } = {}) {
  const start = Date.now();
  const defaultGateway = await getDefaultGateway();
  const candidates = new Set();

  if (lastDeviceUrl) {
    const h = extractHost(lastDeviceUrl);
    if (h) candidates.add(`http://${h}`);
  }
  if (defaultGateway) candidates.add(`http://${defaultGateway}`);
  for (const ip of COMMON_GATEWAYS) candidates.add(`http://${ip}`);
  for (const u of extraUrls) {
    const h = extractHost(u);
    if (h) candidates.add(`http://${h}`);
  }

  const list = [...candidates];
  const results = await Promise.all(list.map((url) => probeSingleUrl(url, defaultGateway)));
  const devices = results.filter(Boolean);

  // Sort: verified SMS-capable first, then default gateway, then lowest latency
  devices.sort((a, b) => {
    if (a.supportsSms !== b.supportsSms) return a.supportsSms ? -1 : 1;
    if (a.isDefaultGateway !== b.isDefaultGateway) return a.isDefaultGateway ? -1 : 1;
    return (a.latencyMs || 9999) - (b.latencyMs || 9999);
  });

  return {
    scannedCount: list.length,
    defaultGateway,
    durationMs: Date.now() - start,
    devices,
  };
}
