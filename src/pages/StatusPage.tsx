import React from 'react';
import {
  Signal,
  Wifi,
  ArrowDown,
  ArrowUp,
  Cpu,
  Clock,
  Smartphone,
  RefreshCw,
  Globe,
  Shield,
  Users,
  Activity,
} from 'lucide-react';
import type { DeviceInfo, DeviceStatusSummary, SpeedPoint } from '../types';

interface Props {
  device: DeviceInfo;
  status: DeviceStatusSummary | null;
  speedHistory: SpeedPoint[];
  liveMonitor: boolean;
  onToggleLiveMonitor: () => void;
  loading: boolean;
  onRefresh: () => void;
}

function formatBytes(bytes: number) {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

export function formatSpeed(bytesPerSec: number) {
  if (!bytesPerSec || bytesPerSec <= 0) return '0 KB/s';
  const mbps = (bytesPerSec * 8) / 1_000_000;
  if (mbps >= 1) return `${mbps.toFixed(1)} Mbps`;
  return `${(bytesPerSec / 1024).toFixed(1)} KB/s`;
}

function formatUptime(sec?: number) {
  if (!sec || sec <= 0) return 'לא זמין';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d} ימים, ${h} שעות`;
  if (h > 0) return `${h} שעות, ${m} דקות`;
  return `${m} דקות`;
}

function evaluateSignalQuality(sig: DeviceStatusSummary['signal'] | undefined) {
  const rsrp = Number(sig?.rsrp);
  const rssi = Number(sig?.rssi);
  let score = 0;

  if (!Number.isNaN(rsrp) && rsrp < 0) {
    // LTE RSRP ranges: >= -80 excellent, -80..-90 good, -90..-100 fair, -100..-112 weak, < -112 very weak
    score = Math.max(8, Math.min(100, Math.round(((rsrp + 125) / 50) * 100)));
  } else if (!Number.isNaN(rssi) && rssi < 0) {
    score = Math.max(8, Math.min(100, Math.round(((rssi + 110) / 55) * 100)));
  }

  if (score >= 75) return { score, bars: 5, label: 'קליטה מעולה', color: '#0b8043', tip: 'מיקום מצוין — אות יציב וחזק מאוד' };
  if (score >= 55) return { score, bars: 4, label: 'קליטה טובה', color: '#1a73e8', tip: 'חיבור יציב ומהיר לעבודה שוטפת' };
  if (score >= 35) return { score, bars: 3, label: 'קליטה בינונית', color: '#ea8600', tip: 'הזזת הנטסטיק קרוב יותר לחלון תשפר את המהירות' };
  if (score > 0) return { score, bars: 2, label: 'קליטה חלשה', color: '#d93025', tip: 'מומלץ למקם את הנטסטיק סמוך לחלון או עם כבל מאריך USB' };
  return { score: 0, bars: 0, label: 'ממתין לנתוני קליטה', color: '#5c6b82', tip: 'לחץ רענן נתונים לקריאת עוצמת האות' };
}

export const StatusPage: React.FC<Props> = ({
  device,
  status,
  speedHistory,
  liveMonitor,
  onToggleLiveMonitor,
  loading,
  onRefresh,
}) => {
  const sig = status?.signal || {};
  const quality = evaluateSignalQuality(sig);
  const latest = speedHistory.length > 0 ? speedHistory[speedHistory.length - 1] : { downBps: 0, upBps: 0, time: Date.now() };
  const peakBps = Math.max(128 * 1024, ...speedHistory.map((p) => Math.max(p.downBps, p.upBps)));

  const buildPolyline = (getter: (p: SpeedPoint) => number) => {
    const pts = speedHistory.length >= 2 ? speedHistory : [{ time: 0, downBps: 0, upBps: 0 }, latest];
    const w = 520;
    const h = 110;
    return pts
      .map((p, idx) => {
        const x = (idx / Math.max(1, pts.length - 1)) * w;
        const y = h - Math.min(1, getter(p) / peakBps) * (h - 12) - 4;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const downPoints = buildPolyline((p) => p.downBps);
  const upPoints = buildPolyline((p) => p.upBps);

  return (
    <div className="scroll-page animate-in">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>מצב הנטסטיק והרשת בזמן אמת</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--md-text-muted)' }}>
            {device.label} · כתובת <span className="ltr">{device.host}</span>
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className={`pill-btn ${liveMonitor ? 'success' : ''}`}
            onClick={onToggleLiveMonitor}
          >
            <Activity size={16} />
            <span>{liveMonitor ? 'ניטור מהירות חי פעיל' : 'הפעל ניטור חי'}</span>
          </button>
          <button className="pill-btn soft" onClick={onRefresh} disabled={loading}>
            <RefreshCw size={16} className={loading ? 'spin' : ''} />
            <span>{loading ? 'מעדכן...' : 'רענן נתונים'}</span>
          </button>
        </div>
      </div>

      {/* Live Real-Time Speed Graph + Visual Signal Quality Gauge */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16, marginBottom: 18 }}>
        {/* Speed Graph Card */}
        <div className="md-card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div className="stat-icon" style={{ width: 40, height: 40, background: 'var(--md-primary-container)', color: 'var(--md-primary)' }}>
                <Activity size={20} />
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: 16 }}>מהירות גלישה בזמן אמת</div>
                <div style={{ fontSize: 12, color: 'var(--md-text-muted)' }}>
                  דגימה חיה ישירות ממונה הנתונים של הנטסטיק
                </div>
              </div>
            </div>
            {liveMonitor && <span className="chip success">● חי</span>}
          </div>

          <div style={{ display: 'flex', gap: 14, marginBottom: 12 }}>
            <div style={{ flex: 1, padding: '10px 14px', borderRadius: 16, background: 'var(--md-surface-tonal)' }}>
              <div style={{ fontSize: 12, color: 'var(--md-text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                <ArrowDown size={13} color="#1a73e8" />
                <span>הורדה כעת</span>
              </div>
              <div className="ltr" style={{ fontSize: 20, fontWeight: 800, color: '#1a73e8' }}>
                {formatSpeed(latest.downBps)}
              </div>
            </div>
            <div style={{ flex: 1, padding: '10px 14px', borderRadius: 16, background: 'var(--md-surface-tonal)' }}>
              <div style={{ fontSize: 12, color: 'var(--md-text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                <ArrowUp size={13} color="#0b8043" />
                <span>העלאה כעת</span>
              </div>
              <div className="ltr" style={{ fontSize: 20, fontWeight: 800, color: '#0b8043' }}>
                {formatSpeed(latest.upBps)}
              </div>
            </div>
          </div>

          <div style={{ background: 'var(--md-surface-tonal)', borderRadius: 18, padding: '10px 8px 4px', overflow: 'hidden' }}>
            <svg viewBox="0 0 520 115" style={{ width: '100%', height: 110, display: 'block' }}>
              <defs>
                <linearGradient id="downGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1a73e8" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#1a73e8" stopOpacity="0.02" />
                </linearGradient>
                <linearGradient id="upGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0b8043" stopOpacity="0.25" />
                  <stop offset="100%" stopColor="#0b8043" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              <polygon points={`0,110 ${downPoints} 520,110`} fill="url(#downGrad)" />
              <polyline fill="none" stroke="#1a73e8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={downPoints} />
              <polygon points={`0,110 ${upPoints} 520,110`} fill="url(#upGrad)" />
              <polyline fill="none" stroke="#0b8043" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={upPoints} />
            </svg>
          </div>
        </div>

        {/* Visual Signal Meter Card */}
        <div className="md-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div className="stat-icon" style={{ width: 40, height: 40, background: `${quality.color}20`, color: quality.color }}>
                <Signal size={20} />
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: 16 }}>מד קליטה חזותי חי</div>
                <div style={{ fontSize: 12.5, color: 'var(--md-text-muted)' }}>
                  {status?.operator || 'לא זוהה'} · <span className="ltr">{status?.networkType || 'LTE'}</span>
                </div>
              </div>
            </div>
            <span className="chip" style={{ background: `${quality.color}22`, color: quality.color }}>
              {quality.label}
            </span>
          </div>

          {/* 5 rounded signal bars + percentage */}
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 14, margin: '18px 0' }}>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 64 }}>
              {[1, 2, 3, 4, 5].map((bar) => (
                <div
                  key={bar}
                  style={{
                    width: 18,
                    height: 16 + bar * 9,
                    borderRadius: 999,
                    background: bar <= quality.bars ? quality.color : 'var(--md-surface-high)',
                    transition: 'background 0.25s ease',
                  }}
                />
              ))}
            </div>
            <div style={{ textAlign: 'left' }}>
              <div style={{ fontSize: 32, fontWeight: 800, color: quality.color, lineHeight: 1 }}>
                {quality.score}%
              </div>
              <div style={{ fontSize: 12, color: 'var(--md-text-muted)', marginTop: 4 }} className="ltr">
                RSRP {sig.rsrp ?? '—'} · RSSI {sig.rssi ?? '—'} · SNR {sig.snr ?? '—'}
              </div>
            </div>
          </div>

          <div style={{ padding: '10px 14px', borderRadius: 16, background: 'var(--md-surface-tonal)', fontSize: 13, color: 'var(--md-text-muted)' }}>
            {quality.tip}
          </div>
        </div>
      </div>

      {/* Hero Stats */}
      <div className="stats-grid">
        <div className="stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="stat-icon" style={{ background: 'var(--md-primary-container)', color: 'var(--md-primary)' }}>
              <ArrowDown size={24} />
            </div>
            <span className="chip primary">סה״כ הורדה</span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--md-text-muted)', fontWeight: 600 }}>נפח שהורד</div>
          <div className="ltr" style={{ fontSize: 24, fontWeight: 800 }}>{formatBytes(status?.rxBytes || 0)}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--md-text-muted)' }}>
            <ArrowUp size={14} />
            <span>סה״כ העלאה: <span className="ltr">{formatBytes(status?.txBytes || 0)}</span></span>
          </div>
        </div>

        <div className="stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="stat-icon" style={{ background: 'var(--md-tertiary-container)', color: 'var(--md-tertiary)' }}>
              <Wifi size={24} />
            </div>
            <span className="chip purple">{status?.wifiClients?.length || 0} מחוברים</span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--md-text-muted)', fontWeight: 600 }}>רשת אלחוטית Wi-Fi</div>
          <div className="ltr" style={{ fontSize: 19, fontWeight: 800 }}>{status?.wifiSsid || 'לא זמין'}</div>
          <div style={{ fontSize: 12.5, color: 'var(--md-text-muted)' }}>
            לקוחות DHCP פעילים: {status?.dhcpClients?.length || 0}
          </div>
        </div>

        <div className="stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="stat-icon" style={{ background: 'var(--md-warn-container)', color: '#9c5700' }}>
              <Clock size={24} />
            </div>
            <span className="chip warn">זמן פעילות</span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--md-text-muted)', fontWeight: 600 }}>זמן עבודה רצוף</div>
          <div style={{ fontSize: 20, fontWeight: 800 }}>{formatUptime(status?.uptimeSeconds)}</div>
          <div style={{ fontSize: 12.5, color: 'var(--md-text-muted)' }} className="ltr">
            {status?.webuiVersion || device.model}
          </div>
        </div>
      </div>

      {/* Detailed Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, marginTop: 18 }}>
        <div className="md-card" style={{ padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <Globe size={20} color="var(--md-primary)" />
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>כתובות וחיבור סלולרי</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 14 }}>
            <Row label="כתובת IP חיצונית" value={status?.wanIp || 'לא זמין'} ltr />
            <Row label="שער ברירת מחדל" value={status?.gateway || device.host} ltr />
            <Row label="שרת DNS ראשי" value={status?.dns1 || 'לא זמין'} ltr />
            <Row label="שרת DNS משני" value={status?.dns2 || 'לא זמין'} ltr />
            <Row label="עוצמת קליטה RSSI" value={sig.rssi !== undefined ? `${sig.rssi} dBm` : 'לא זמין'} ltr />
            <Row label="עוצמת אות RSRP" value={sig.rsrp !== undefined ? `${sig.rsrp} dBm` : 'לא זמין'} ltr />
            <Row label="איכות אות RSRQ" value={sig.rsrq !== undefined ? `${sig.rsrq} dB` : 'לא זמין'} ltr />
          </div>
        </div>

        <div className="md-card" style={{ padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <Cpu size={20} color="var(--md-tertiary)" />
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>חומרה וכרטיס SIM</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 14 }}>
            <Row label="מספר IMEI" value={status?.imei || 'לא זמין'} ltr />
            <Row label="מספר IMSI" value={status?.imsi || 'לא זמין'} ltr />
            <Row label="מספר כרטיס ICCID" value={status?.iccid || 'לא זמין'} ltr />
            <Row label="גרסת תוכנה" value={status?.swVersion || 'לא זמין'} ltr />
            <Row label="גרסת ליבה (Kernel)" value={status?.kernelVersion || 'לא זמין'} ltr />
            <Row label="זיכרון פנוי / כולל" value={status?.memFree ? `${status.memFree} / ${status.memTotal}` : 'לא זמין'} ltr />
            <Row label="כתובת Wi-Fi MAC" value={status?.wifiMac || 'לא זמין'} ltr />
          </div>
        </div>
      </div>

      {/* Connected Clients */}
      <div className="md-card" style={{ padding: 22, marginTop: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <Users size={20} color="var(--md-secondary)" />
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>מכשירים מחוברים לרשת</h3>
        </div>
        {status?.dhcpClients && status.dhcpClients.length > 0 ? (
          <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
            {status.dhcpClients.map((cl, i) => (
              <div
                key={`${cl.mac}-${i}`}
                style={{
                  padding: 14,
                  borderRadius: 18,
                  background: 'var(--md-surface-tonal)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <div className="icon-btn" style={{ background: 'var(--md-surface)' }}>
                  <Smartphone size={18} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {cl.name || 'מכשיר מחובר'}
                  </div>
                  <div className="ltr" style={{ fontSize: 12, color: 'var(--md-text-muted)' }}>
                    {cl.ip}
                  </div>
                  <div className="ltr" style={{ fontSize: 11, color: 'var(--md-text-muted)' }}>
                    {cl.mac}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ color: 'var(--md-text-muted)', fontSize: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Shield size={16} />
            <span>אין כרגע לקוחות DHCP נוספים ברשימה</span>
          </div>
        )}
      </div>
    </div>
  );
};

const Row: React.FC<{ label: string; value: string; ltr?: boolean }> = ({ label, value, ltr }) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '8px 12px',
      borderRadius: 14,
      background: 'var(--md-surface-tonal)',
      gap: 10,
    }}
  >
    <span style={{ color: 'var(--md-text-muted)', fontWeight: 500 }}>{label}</span>
    <span className={ltr ? 'ltr' : ''} style={{ fontWeight: 700 }}>{value}</span>
  </div>
);
